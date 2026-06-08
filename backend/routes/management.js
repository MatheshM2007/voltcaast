/**
 * Management Routes
 *  GET /api/management/plan        -> full smart-power-management plan
 *  GET /api/management/dispatch   -> generation dispatch only
 *  GET /api/management/demand-response -> DR windows
 *  GET /api/management/industrial -> industrial load shifting
 *  GET /api/management/cost       -> cost & savings
 *  GET /api/management/renewables -> renewable integration
 */

const express = require('express');
const router = express.Router();
const { buildForecaster } = require('../ml/forecaster');
const {
  buildManagementPlan,
  buildDispatch,
  demandResponseWindows,
  industrialShifting,
  costAnalysis,
  renewablePlan,
  classifyPeriods
} = require('../ml/recommendations');

let cache = { ts: 0, plan: null };
function getPlan(hours = 24) {
  const now = Date.now();
  if (!cache.plan || now - cache.ts > 5 * 60 * 1000) {
    const { forecaster } = buildForecaster(30);
    const { forecast } = forecaster.forecast(hours);
    cache = { ts: now, plan: buildManagementPlan(forecast) };
  }
  return cache.plan;
}

router.get('/plan', (req, res) => {
  try {
    const hours = Math.min(Math.max(parseInt(req.query.hours) || 24, 1), 168);
    const plan = getPlan(hours);
    res.json(plan);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.get('/dispatch', (req, res) => {
  try {
    const hours = Math.min(Math.max(parseInt(req.query.hours) || 24, 1), 168);
    const { forecaster } = buildForecaster(30);
    const { forecast } = forecaster.forecast(hours);
    res.json({ dispatch: buildDispatch(classifyPeriods(forecast)) });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.get('/demand-response', (req, res) => {
  try {
    const hours = Math.min(Math.max(parseInt(req.query.hours) || 24, 1), 168);
    const { forecaster } = buildForecaster(30);
    const { forecast } = forecaster.forecast(hours);
    res.json({ windows: demandResponseWindows(classifyPeriods(forecast)) });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.get('/industrial', (req, res) => {
  try {
    const hours = Math.min(Math.max(parseInt(req.query.hours) || 24, 1), 168);
    const { forecaster } = buildForecaster(30);
    const { forecast } = forecaster.forecast(hours);
    res.json(industrialShifting(classifyPeriods(forecast)));
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.get('/cost', (req, res) => {
  try {
    const hours = Math.min(Math.max(parseInt(req.query.hours) || 24, 1), 168);
    const { forecaster } = buildForecaster(30);
    const { forecast } = forecaster.forecast(hours);
    res.json(costAnalysis(classifyPeriods(forecast)));
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

router.get('/renewables', (req, res) => {
  try {
    const hours = Math.min(Math.max(parseInt(req.query.hours) || 24, 1), 168);
    const { forecaster } = buildForecaster(30);
    const { forecast } = forecaster.forecast(hours);
    res.json(renewablePlan(classifyPeriods(forecast)));
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

module.exports = router;
