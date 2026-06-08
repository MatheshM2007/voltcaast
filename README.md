# ⚡ Voltcast – AI-Based Electricity Demand Forecasting & Smart Power Management

A complete full-stack project that analyses historical and real-time
electricity consumption, forecasts future demand using an **AI ensemble
model**, identifies peak periods, and helps utility providers make smarter
generation, dispatch and demand-response decisions.

> **Stack:** Node.js + Express (backend) · Vanilla HTML / CSS / JavaScript + Chart.js (frontend) · lightweight in-memory ML engine (no external ML libraries required).

---

## ✨ Features

### 1. Forecasting engine (`backend/ml/forecaster.js`)
Ensemble of four time-series models whose weights are **learned via least-squares** on a backtest window:

| Model | Signal it captures |
|-------|--------------------|
| Seasonal Naive | Yesterday-same-hour (24-hour seasonality) |
| Linear Trend Regression | Slow daily drift |
| Hourly Profile | Averaged 24-hour shape |
| EWMA | Reactive to recent shifts |

* 95 % confidence interval (residual standard deviation)
* Top-N peak detection
* Per-hour grid risk score (low / moderate / high / critical)
* Self-reported accuracy: MAPE, MAE, RMSE on the hold-out window

### 2. Smart Power Management (`backend/ml/recommendations.js`)
* Generation dispatch (baseload + peakers + renewables)
* Demand-response activation windows
* Industrial load-shifting opportunities
* Tariff-based cost analysis & savings estimate
* Renewable integration plan (solar / wind / storage / curtailment)

### 3. Frontend dashboard (`frontend/`)
Five fully interactive views with **Chart.js** visualisations:

* **Dashboard** – KPIs, live+forecast chart, hourly profile, top peaks, risk monitor
* **Forecast** – 95% CI line chart, model weights donut, accuracy tiles, table
* **Analytics** – hourly history, daily totals, weekday-vs-weekend, distribution
* **Smart Management** – dispatch stacked area, cost tiles, DR list, industrial windows, renewables
* **AI Insights** – auto-generated operational recommendations

---

## 🗂 Project structure

```
ai forecasting/
├── backend/
│   ├── server.js               # Express server
│   ├── package.json
│   ├── routes/
│   │   ├── forecast.js         # /api/forecast/*
│   │   ├── consumption.js      # /api/consumption/*
│   │   └── management.js       # /api/management/*
│   ├── ml/
│   │   ├── forecaster.js       # AI ensemble forecaster
│   │   └── recommendations.js  # Smart power-management logic
│   └── data/
│       └── historicalData.js   # Realistic synthetic history generator
├── frontend/
│   ├── index.html              # Single-page dashboard
│   ├── styles.css              # Modern dark dashboard theme
│   └── app.js                  # API client, charts, view router
└── README.md
```

---

## 🚀 Quick start

### Prerequisites
* Node.js 18+ (only standard library + `express` + `cors` are needed)

### Install & run

```bash
# 1) install backend dependencies
cd backend
npm install

# 2) start the server (serves API on :3001 and the dashboard on /)
npm start
```

Then open **http://localhost:3001** in your browser.

The server prints all available endpoints on startup.

### Custom port
```bash
PORT=8080 npm start
```

### Development mode (auto-reload)
```bash
npm run dev   # uses nodemon
```

---

## 🔌 API reference

### Health
| Method | Path | Description |
|--------|------|-------------|
| GET | `/api/health` | Service status & version |

### Forecast
| Method | Path | Query | Description |
|--------|------|-------|-------------|
| GET | `/api/forecast` | `hours=24` (1-168) | Forecast with 95% CI, model weights, residual std |
| GET | `/api/forecast/peaks` | `hours=24&top=5` | Top peak hours |
| GET | `/api/forecast/risk` | `hours=24` | Per-hour grid utilisation & risk level |
| GET | `/api/forecast/accuracy` | – | Backtest MAPE / MAE / RMSE |

### Consumption
| Method | Path | Query | Description |
|--------|------|-------|-------------|
| GET | `/api/consumption/history` | `days=7` (1-30) | Hourly historical demand |
| GET | `/api/consumption/live` | – | Today's actual demand up to current hour |
| GET | `/api/consumption/summary` | – | 7-day KPIs & hourly averages |

### Smart Management
| Method | Path | Query | Description |
|--------|------|-------|-------------|
| GET | `/api/management/plan` | `hours=24` | Full plan (dispatch + DR + cost + renewables) |
| GET | `/api/management/dispatch` | `hours=24` | Hourly generation dispatch |
| GET | `/api/management/demand-response` | `hours=24` | DR activation windows |
| GET | `/api/management/industrial` | `hours=24` | Industrial load-shifting opportunities |
| GET | `/api/management/cost` | `hours=24` | Tariff-aware cost & savings |
| GET | `/api/management/renewables` | `hours=24` | Solar / wind / storage plan |

---

## 🧠 How the AI works

1. **Generate / ingest** 30 days of hourly history (realistic synthetic data with daily / weekly / seasonal cycles + noise).
2. **Backtest** on the last 168 hours: produce four base predictions and learn optimal combination weights by solving a 4×4 normal-equation system (closed-form least squares).
3. **Forecast** the next N hours by re-applying the learned weights on:
   * yesterday-same-hour (seasonal)
   * linear-regression line (trend)
   * averaged hourly profile
   * exponentially-weighted moving average
4. **Confidence interval** = forecast ± 1.96 × residual standard deviation.
5. **Smart management** consumes the forecast to produce dispatch, DR, cost and renewable plans.

---

## 📊 Sample API responses

```jsonc
// GET /api/forecast?hours=6
{
  "forecast": [
    { "timestamp": "2026-06-08T10:30:00.000Z", "hour": 16,
      "forecast": 1203.49, "lower": 922.63, "upper": 1484.35,
      "confidence": 0.88, "isWeekend": false }
  ],
  "weights": { "seasonal": 0.16, "trend": 0.0,
               "hourlyProfile": 0.49, "ewma": 0.35 },
  "residualStd": 143.3
}
```

```jsonc
// GET /api/forecast/accuracy
{ "mape": 12.17, "mae": 125.38, "rmse": 145.45,
  "backtestHours": 168 }
```

---

## 🛠 Customisation

* **Grid capacity / tariffs** – edit the constants in `backend/ml/recommendations.js` (`GRID_CAPACITY`, `TARIFF_PEAK`, `TARIFF_OFFPEAK`, etc.)
* **Forecast horizon** – default 24h, selectable in UI (24/48/72/168)
* **Real data** – replace `generateHistorical()` in `backend/data/historicalData.js` with a database query; keep the same `{timestamp, hour, day, demand}` shape.
* **Theme** – edit the CSS variables in `frontend/styles.css` (`:root`).

---

## 📝 License
MIT
