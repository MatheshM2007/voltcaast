# 🔌 Frontend ↔ Backend connection

This document explains exactly how the frontend and backend are wired together so you can verify the integration at a glance.

## Architecture (single-server mode – default)

```
┌──────────────────────────────────────────────────────────────────┐
│                    Browser  (frontend)                           │
│  ┌──────────────────────────────────────────────────────────┐    │
│  │  index.html  ─►  styles.css  ─►  app.js                  │    │
│  │       │                                          │       │    │
│  │       └── <link rel="stylesheet">   <script> ───┘       │    │
│  │                                       │                  │    │
│  │                                       ▼                  │    │
│  │                            fetch("/api/forecast?…")      │    │
│  │                            fetch("/api/management/plan") │    │
│  └──────────────────────────────────────────────────────────┘    │
└──────────────────────────┬───────────────────────────────────────┘
                           │  HTTP
                           ▼
┌──────────────────────────────────────────────────────────────────┐
│        Node.js + Express  (backend/server.js, port 3001)         │
│                                                                  │
│  /api/health                       ─►  health check              │
│  /api/forecast/*                   ─►  routes/forecast.js        │
│  /api/consumption/*                ─►  routes/consumption.js     │
│  /api/management/*                 ─►  routes/management.js      │
│  /*  (everything else)             ─►  express.static(frontend)  │
│                                                                  │
│  ML engines:                                                     │
│    ml/forecaster.js       (AI ensemble forecaster)               │
│    ml/recommendations.js  (smart power-management)               │
│    data/historicalData.js (synthetic history generator)          │
└──────────────────────────────────────────────────────────────────┘
```

A single Express process serves **both** the JSON API and the static dashboard
files, so the frontend can call `/api/…` with no CORS or cross-origin
configuration required.

## Where the URL is configured

| Where | What | File |
|-------|------|------|
| `app.js` | `const API_BASE = (() => { … return params.get('api') || ''; })();` | `frontend/app.js` (top of file) |
| `app.js` | every `fetch()` uses `\`${API_BASE}/api/${path}\`` | `frontend/app.js` |
| `server.js` | mounts API at `/api/*` and frontend at `/*` | `backend/server.js` |
| `server.js` | CORS enabled for split deployments | `backend/server.js` |

`API_BASE` defaults to an empty string so requests go to the **same origin** as
the page. To point at a remote backend, append `?api=https://your-host.com` to
the URL or edit the constant.

## Quick verify

```bash
# 1. Start everything
./start.sh

# 2. In another terminal, test the link
curl http://localhost:3001/api/health
curl http://localhost:3001/api/forecast?hours=6
curl -I http://localhost:3001/         # → 200 OK, text/html
curl -I http://localhost:3001/app.js   # → 200 OK, application/javascript
```

Then open <http://localhost:3001> in your browser – the dashboard loads
`index.html` → `app.js` → fetches `/api/*` and renders 14 charts across 5 views.

## Endpoint map (what the frontend calls)

| Frontend code | Endpoint |
|---------------|----------|
| `renderDashboard()` | `forecast`, `consumption/live`, `consumption/summary`, `forecast/accuracy`, `forecast/peaks`, `forecast/risk` |
| `renderForecastView()` | `forecast`, `forecast/accuracy` |
| `renderAnalyticsView()` | `consumption/history`, `consumption/summary` |
| `renderManagementView()` | `management/plan`, `management/demand-response`, `management/industrial`, `management/cost`, `management/renewables` |
| `renderInsightsView()` | `forecast`, `management/plan`, `forecast/peaks`, `forecast/accuracy`, `management/cost` |

## Optional: split-server mode (frontend on a different origin)

If you want to serve the frontend from a static host (Vercel, Netlify, S3…)
and only run the API:

```bash
PORT=8080 npm start          # backend on :8080
# then visit http://localhost:3000/?api=http://localhost:8080
```

CORS is already enabled in `server.js`, so the browser will allow the
cross-origin requests.
