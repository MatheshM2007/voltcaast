/**
 * Consumption Routes
 *  GET /api/consumption/history  -> historical hourly demand
 *  GET /api/consumption/live     -> today's actual demand up to current hour
 *  GET /api/consumption/summary  -> aggregate KPIs for dashboard
 */

const express = require('express');
const router = express.Router();
const { generateHistorical, generateLiveData } = require('../data/historicalData');
const { buildForecaster } = require('../ml/forecaster');

router.get('/history', (req, res) => {
  try {
    const days = Math.min(Math.max(parseInt(req.query.days) || 7, 1), 30);
    const data = generateHistorical(days, 42);
    res.json({
      days,
      records: data,
      count: data.length
    });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.get('/live', (req, res) => {
  try {
    const live = generateLiveData(99);
    const current = live[live.length - 1] || null;
    res.json({
      today: live,
      current,
      currentHour: new Date().getHours()
    });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.get('/summary', (req, res) => {
  try {
    const { history } = buildForecaster(7);
    const series = history.map(r => r.demand);
    const total = series.reduce((a, b) => a + b, 0);
    const avg = total / series.length;
    const peak = Math.max(...series);
    const trough = Math.min(...series);

    // Hourly averages
    const hourlyAvg = new Array(24).fill(0);
    const hourlyCount = new Array(24).fill(0);
    for (const r of history) {
      hourlyAvg[r.hour] += r.demand;
      hourlyCount[r.hour] += 1;
    }
    for (let h = 0; h < 24; h++) {
      hourlyAvg[h] = hourlyCount[h] ? hourlyAvg[h] / hourlyCount[h] : 0;
    }

    // Daily totals
    const dailyTotals = {};
    for (const r of history) {
      dailyTotals[r.date] = (dailyTotals[r.date] || 0) + r.demand;
    }
    const daily = Object.entries(dailyTotals).map(([date, mwh]) => ({ date, mwh: Math.round(mwh * 10) / 10 }));

    res.json({
      avg: Math.round(avg * 10) / 10,
      peak: Math.round(peak * 10) / 10,
      trough: Math.round(trough * 10) / 10,
      totalMWh: Math.round(total * 10) / 10,
      hourlyAvg: hourlyAvg.map(v => Math.round(v * 10) / 10),
      daily
    });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

module.exports = router;
