/**
 * AI-Based Demand Forecaster
 *
 * A lightweight but effective time-series forecasting engine that combines:
 *   1. Seasonal naive baseline  (same hour from previous days, averaged)
 *   2. Linear regression trend  (captures daily/weekly drift)
 *   3. Hourly profile index     (the 24-hour shape of a typical day)
 *   4. Exponentially weighted moving average (reactive to recent shifts)
 *
 * Forecast = w1 * seasonal_naive
 *          + w2 * trend_regression
 *          + w3 * hourly_profile
 *          + w4 * ewma
 * Weights are learned via least-squares on a hold-out portion of history.
 *
 * The engine also computes:
 *   - 95% confidence interval (residual std)
 *   - peak hours for the forecast window
 *   - per-hour "risk" score (likelihood of overloading the grid)
 */

const { generateHistorical, generateLiveData } = require('../data/historicalData');

// ---------- helpers ----------

function mean(arr) { return arr.reduce((a, b) => a + b, 0) / arr.length; }
function variance(arr) {
  const m = mean(arr);
  return mean(arr.map(v => (v - m) ** 2));
}
function stddev(arr) { return Math.sqrt(variance(arr)); }

/**
 * Solve ordinary least squares y = b0 + b1 * x.
 */
function linearRegression(xs, ys) {
  const n = xs.length;
  const mx = mean(xs);
  const my = mean(ys);
  let num = 0, den = 0;
  for (let i = 0; i < n; i++) {
    num += (xs[i] - mx) * (ys[i] - my);
    den += (xs[i] - mx) ** 2;
  }
  const slope = den === 0 ? 0 : num / den;
  const intercept = my - slope * mx;
  return { slope, intercept };
}

/**
 * Exponential moving average.
 */
function ewma(series, alpha = 0.3) {
  const out = [];
  let prev = series[0];
  for (const v of series) {
    prev = alpha * v + (1 - alpha) * prev;
    out.push(prev);
  }
  return out;
}

/**
 * Learn optimal weights by minimising MSE on the last `tail` points.
 * Closed-form least squares for combining the 4 base forecasts.
 */
function learnWeights(predictions, actuals) {
  // predictions: { seasonal:[], trend:[], hourlyProfile:[], ewma:[] }
  const n = actuals.length;
  if (n < 4) return { seasonal: 0.4, trend: 0.3, hourlyProfile: 0.2, ewma: 0.1 };

  // Solve A * w = y  where columns of A are the 4 prediction series
  // Using normal equations: (A^T A) w = A^T y
  const A = [];
  for (let i = 0; i < n; i++) {
    A.push([
      predictions.seasonal[i],
      predictions.trend[i],
      predictions.hourlyProfile[i],
      predictions.ewma[i]
    ]);
  }
  // A^T A  (4x4)
  const ATA = [[0,0,0,0],[0,0,0,0],[0,0,0,0],[0,0,0,0]];
  for (let r = 0; r < 4; r++) {
    for (let c = 0; c < 4; c++) {
      let s = 0;
      for (let i = 0; i < n; i++) s += A[i][r] * A[i][c];
      ATA[r][c] = s;
    }
  }
  // A^T y
  const ATy = [0,0,0,0];
  for (let r = 0; r < 4; r++) {
    let s = 0;
    for (let i = 0; i < n; i++) s += A[i][r] * actuals[i];
    ATy[r] = s;
  }
  // Solve 4x4 linear system via Gaussian elimination
  const M = ATA.map((row, i) => [...row, ATy[i]]);
  for (let i = 0; i < 4; i++) {
    // pivot
    let maxRow = i;
    for (let k = i + 1; k < 4; k++) {
      if (Math.abs(M[k][i]) > Math.abs(M[maxRow][i])) maxRow = k;
    }
    [M[i], M[maxRow]] = [M[maxRow], M[i]];
    if (Math.abs(M[i][i]) < 1e-9) continue;
    for (let k = i + 1; k < 4; k++) {
      const factor = M[k][i] / M[i][i];
      for (let j = i; j < 5; j++) M[k][j] -= factor * M[i][j];
    }
  }
  const w = [0,0,0,0];
  for (let i = 3; i >= 0; i--) {
    let s = M[i][4];
    for (let j = i + 1; j < 4; j++) s -= M[i][j] * w[j];
    w[i] = s / M[i][i];
  }

  // Force non-negative and renormalise
  const wAdj = w.map(v => Math.max(0, v));
  const sumW = wAdj.reduce((a, b) => a + b, 0) || 1;
  return {
    seasonal: wAdj[0] / sumW,
    trend: wAdj[1] / sumW,
    hourlyProfile: wAdj[2] / sumW,
    ewma: wAdj[3] / sumW
  };
}

// ---------- forecaster ----------

class DemandForecaster {
  constructor(history) {
    this.history = history; // [{timestamp, hour, day, demand, temperature, isWeekend}, ...]
  }

  /**
   * Build base forecasts on a backtest window of the history.
   * Returns {predictions, actuals, weights, residualStd, hourlyProfile, ewmaSeries}.
   */
  _buildBaseForecasts(backtestHours = 168) {
    const series = this.history.map(r => r.demand);
    if (series.length < 48) {
      throw new Error('Not enough history to forecast (need >= 48 hours).');
    }
    const split = series.length - backtestHours;
    const train = series.slice(0, split);
    const test = series.slice(split);

    // 1. Seasonal naive: predict each hour using the value from 24h earlier
    //    (true seasonal-naive — yesterday-same-hour). This gives a *different*
    //    signal than the averaged hourly profile.
    const seasonalPred = test.map((_, i) => {
      const idx = split + i - 24;
      return idx >= 0 ? train[idx] || series[split - 24] : (series[split - 24] || mean(train));
    });

    // 2. Linear trend regression on the full history index
    const xs = series.map((_, i) => i);
    const { slope, intercept } = linearRegression(xs, series);
    const trendPred = test.map((_, i) => intercept + slope * (split + i));

    // 3. Hourly profile: average demand at the same hour across last N days
    const N = Math.min(7, Math.floor(train.length / 24));
    const hourlyProfile = new Array(24).fill(0);
    for (let h = 0; h < 24; h++) {
      const vals = [];
      for (let d = 0; d < N; d++) {
        const idx = train.length - 1 - d * 24 - (23 - h);
        if (idx >= 0) vals.push(train[idx]);
      }
      hourlyProfile[h] = vals.length ? mean(vals) : mean(train);
    }
    const hourlyPred = test.map((_, i) => hourlyProfile[(split + i) % 24]);

    // 4. EWMA reactive to recent shifts
    const ewmaSeries = ewma(series, 0.3);
    const ewmaPred = test.map((_, i) => ewmaSeries[split + i - 1] || series[split - 1] || 0);

    const predictions = {
      seasonal: seasonalPred,
      trend: trendPred,
      hourlyProfile: hourlyPred,
      ewma: ewmaPred
    };

    const weights = learnWeights(predictions, test);
    const ensemble = test.map((_, i) =>
      weights.seasonal * seasonalPred[i] +
      weights.trend * trendPred[i] +
      weights.hourlyProfile * hourlyPred[i] +
      weights.ewma * ewmaPred[i]
    );

    // Residual std for confidence intervals
    const residuals = test.map((a, i) => a - ensemble[i]);
    const residualStd = stddev(residuals);

    return { predictions, actuals: test, weights, residualStd, hourlyProfile, ewmaSeries };
  }

  /**
   * Forecast the next `hours` hours starting from the end of history.
   */
  forecast(hoursAhead = 24) {
    const { weights, residualStd } = this._buildBaseForecasts();
    const series = this.history.map(r => r.demand);
    const lastDate = new Date(this.history[this.history.length - 1].timestamp);

    // Re-fit linear regression on full series for forward projection
    const xs = series.map((_, i) => i);
    const { slope, intercept } = linearRegression(xs, series);
    const ewmaSeries = ewma(series, 0.3);
    const lastEwma = ewmaSeries[ewmaSeries.length - 1];

    // Build a forward-projected series: start from history, then iteratively
    // append the ensemble forecast so the seasonal-naive has a previous value
    // to reference (yesterday-same-hour) without duplicating the hourly profile.
    const projected = [...series];
    const fullHourlyProfile = new Array(24).fill(0);
    for (let h = 0; h < 24; h++) {
      const vals = [];
      for (let i = h; i < series.length; i += 24) vals.push(series[i]);
      fullHourlyProfile[h] = vals.length ? mean(vals) : mean(series);
    }

    const out = [];
    for (let i = 1; i <= hoursAhead; i++) {
      const ts = new Date(lastDate.getTime() + i * 60 * 60 * 1000);
      const hour = ts.getHours();
      const idx = series.length - 1 + i;

      // Seasonal naive: value from 24h ago in the projected series
      const seasonalV = projected[projected.length - 24] || fullHourlyProfile[hour];
      // Trend: linear regression line
      const trendV = intercept + slope * idx;
      // Hourly profile: averaged shape at that hour
      const hourlyV = fullHourlyProfile[hour];
      // EWMA forward: decay back to trend line
      const ewmaV = lastEwma * Math.pow(0.85, i) + trendV * (1 - Math.pow(0.85, i));

      const value = Math.max(0,
        weights.seasonal * seasonalV +
        weights.trend * trendV +
        weights.hourlyProfile * hourlyV +
        weights.ewma * ewmaV
      );

      // Append to projected so subsequent hours can reference it for seasonal
      projected.push(value);

      const lower = value - 1.96 * residualStd;
      const upper = value + 1.96 * residualStd;
      out.push({
        timestamp: ts.toISOString(),
        hour,
        day: ts.getDay(),
        isWeekend: ts.getDay() === 0 || ts.getDay() === 6,
        date: ts.toISOString().slice(0, 10),
        forecast: Math.round(value * 100) / 100,
        lower: Math.round(Math.max(0, lower) * 100) / 100,
        upper: Math.round(upper * 100) / 100,
        confidence: value > 0 ? Math.max(0, Math.min(1, 1 - residualStd / value)) : 0
      });
    }
    return { forecast: out, weights, residualStd: Math.round(residualStd * 100) / 100 };
  }

  /**
   * Identify peak usage hours in a forecast.
   */
  findPeaks(forecastArr, topN = 5) {
    const sorted = [...forecastArr].sort((a, b) => b.forecast - a.forecast);
    return sorted.slice(0, topN);
  }

  /**
   * Compute grid risk score: hours where forecast exceeds a capacity threshold.
   */
  gridRisk(forecastArr, capacityMW = 2200) {
    return forecastArr.map(f => {
      const utilisation = f.forecast / capacityMW;
      let level = 'low';
      if (utilisation > 0.85) level = 'critical';
      else if (utilisation > 0.7) level = 'high';
      else if (utilisation > 0.55) level = 'moderate';
      return { timestamp: f.timestamp, hour: f.hour, utilisation: Math.round(utilisation * 1000) / 10, level };
    });
  }
}

/**
 * Public helper used by the routes.
 */
function buildForecaster(days = 30) {
  const history = generateHistorical(days, 42);
  return { forecaster: new DemandForecaster(history), history };
}

module.exports = { DemandForecaster, buildForecaster, generateHistorical, generateLiveData };
