/**
 * Forecast Routes
 *  GET /api/forecast           -> { forecast, weights, residualStd, meta }
 *  GET /api/forecast/peaks     -> top peak hours
 *  GET /api/forecast/risk      -> per-hour grid risk
 *  GET /api/forecast/accuracy  -> backtest accuracy stats
 */

const express = require('express');
const router = express.Router();
const { buildForecaster } = require('../ml/forecaster');
const { GRID_CAPACITY } = require('../ml/recommendations');

// Cache to avoid recomputing on every request
let cache = { ts: 0, forecaster: null, history: null };
function getForecaster() {
  const now = Date.now();
  // refresh every 5 minutes
  if (!cache.forecaster || now - cache.ts > 5 * 60 * 1000) {
    const built = buildForecaster(30);
    cache = { ts: now, forecaster: built.forecaster, history: built.history };
  }
  return cache;
}

router.get('/', (req, res) => {
  try {
    const hours = Math.min(Math.max(parseInt(req.query.hours) || 24, 1), 168);
    const { forecaster, history } = getForecaster();
    const result = forecaster.forecast(hours);
    res.json({
      forecast: result.forecast,
      weights: result.weights,
      residualStd: result.residualStd,
      meta: {
        hours,
        generatedAt: new Date().toISOString(),
        historyPoints: history.length,
        gridCapacity: GRID_CAPACITY
      }
    });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.get('/peaks', (req, res) => {
  try {
    const hours = Math.min(Math.max(parseInt(req.query.hours) || 24, 1), 168);
    const topN = Math.min(Math.max(parseInt(req.query.top) || 5, 1), 20);
    const { forecaster } = getForecaster();
    const { forecast } = forecaster.forecast(hours);
    const peaks = forecaster.findPeaks(forecast, topN);
    res.json({ peaks });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.get('/risk', (req, res) => {
  try {
    const hours = Math.min(Math.max(parseInt(req.query.hours) || 24, 1), 168);
    const { forecaster } = getForecaster();
    const { forecast } = forecaster.forecast(hours);
    const risk = forecaster.gridRisk(forecast, GRID_CAPACITY);
    res.json({ risk, capacity: GRID_CAPACITY });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.get('/accuracy', (req, res) => {
  try {
    const { forecaster, history } = getForecaster();
    const { weights, residualStd } = forecaster._buildBaseForecasts(168);
    // Compute MAE / MAPE on backtest window
    const series = history.map(r => r.demand);
    const split = series.length - 168;
    const test = series.slice(split);
    const preds = forecaster._buildBaseForecasts(168).predictions;
    const ensemble = test.map((_, i) =>
      weights.seasonal * preds.seasonal[i] +
      weights.trend * preds.trend[i] +
      weights.hourlyProfile * preds.hourlyProfile[i] +
      weights.ewma * preds.ewma[i]
    );
    let mae = 0, mape = 0;
    for (let i = 0; i < test.length; i++) {
      mae += Math.abs(test[i] - ensemble[i]);
      mape += Math.abs((test[i] - ensemble[i]) / test[i]);
    }
    mae /= test.length;
    mape = (mape / test.length) * 100;
    const rmse = Math.sqrt(test.reduce((s, a, i) => s + (a - ensemble[i]) ** 2, 0) / test.length);
    res.json({
      mae: Math.round(mae * 100) / 100,
      mape: Math.round(mape * 100) / 100,
      rmse: Math.round(rmse * 100) / 100,
      residualStd: Math.round(residualStd * 100) / 100,
      backtestHours: test.length,
      weights
    });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

module.exports = router;
