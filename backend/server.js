/**
 * AI-Based Electricity Demand Forecasting and Smart Power Management System
 * Express Backend Server
 *
 * Endpoints:
 *   GET /api/health
 *   GET /api/forecast...
 *   GET /api/consumption...
 *   GET /api/management...
 */

const express = require('express');
const cors = require('cors');
const path = require('path');

const forecastRoutes = require('./routes/forecast');
const consumptionRoutes = require('./routes/consumption');
const managementRoutes = require('./routes/management');

const app = express();
const PORT = process.env.PORT || 3001;

// Middleware
app.use(cors());
app.use(express.json());

// Logging
app.use((req, _res, next) => {
  console.log(`[${new Date().toISOString()}] ${req.method} ${req.url}`);
  next();
});

// API health check
app.get('/api/health', (_req, res) => {
  res.json({
    status: 'ok',
    service: 'AI-Based Electricity Demand Forecasting API',
    version: '1.0.0',
    time: new Date().toISOString()
  });
});

// Mount API routes
app.use('/api/forecast', forecastRoutes);
app.use('/api/consumption', consumptionRoutes);
app.use('/api/management', managementRoutes);

// Serve frontend statically (optional - useful for single-server deploys)
const FRONTEND_DIR = path.join(__dirname, '..', 'frontend');
app.use(express.static(FRONTEND_DIR));
app.get('/', (_req, res) => {
  res.sendFile(path.join(FRONTEND_DIR, 'index.html'));
});

// 404 handler for unknown API routes
app.use((req, res, _next) => {
  if (req.path.startsWith('/api/')) {
    res.status(404).json({ error: 'Not found', path: req.path });
  } else {
    res.status(404).send('Not found');
  }
});

// Error handler
app.use((err, _req, res, _next) => {
  console.error('Server error:', err);
  res.status(500).json({ error: err.message || 'Internal server error' });
});

app.listen(PORT, () => {
  console.log('=====================================================');
  console.log(' AI Electricity Demand Forecasting API');
  console.log(` Server running on http://localhost:${PORT}`);
  console.log(` Frontend served from /`);
  console.log(' Endpoints:');
  console.log('   GET /api/health');
  console.log('   GET /api/forecast?hours=24');
  console.log('   GET /api/forecast/peaks?hours=24&top=5');
  console.log('   GET /api/forecast/risk?hours=24');
  console.log('   GET /api/forecast/accuracy');
  console.log('   GET /api/consumption/history?days=7');
  console.log('   GET /api/consumption/live');
  console.log('   GET /api/consumption/summary');
  console.log('   GET /api/management/plan?hours=24');
  console.log('   GET /api/management/dispatch');
  console.log('   GET /api/management/demand-response');
  console.log('   GET /api/management/industrial');
  console.log('   GET /api/management/cost');
  console.log('   GET /api/management/renewables');
  console.log('=====================================================');
});
