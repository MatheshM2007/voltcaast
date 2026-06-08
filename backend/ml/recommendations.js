/**
 * Smart Power Management - Decision Support & Recommendations Engine
 *
 * Converts the forecast into concrete operational guidance for utility
 * operators, including:
 *   - Generation dispatch suggestions (baseload, peakers, reserves)
 *   - Demand-response activation windows
 *   - Industrial load-shedding schedules
 *   - Renewable integration advice
 *   - Cost estimates and savings opportunities
 */

const BASELOAD_CAPACITY = 1400;   // MW from nuclear / coal / hydro
const PEAKER_CAPACITY = 600;      // MW from gas peakers
const RESERVE_CAPACITY = 200;     // MW spinning reserve
const GRID_CAPACITY = 2200;       // MW total firm capacity
const RENEWABLE_MAX = 400;        // MW max renewable contribution

const TARIFF_PEAK = 12.5;         // ₹/kWh at peak
const TARIFF_OFFPEAK = 4.8;       // ₹/kWh off-peak

function classifyPeriods(forecast) {
  return forecast.map(f => {
    let period;
    if (f.hour >= 18 && f.hour <= 22) period = 'peak';
    else if ((f.hour >= 6 && f.hour <= 10) || (f.hour >= 17 && f.hour <= 18)) period = 'shoulder';
    else if (f.hour >= 23 || f.hour <= 5) period = 'offpeak';
    else period = 'standard';
    return { ...f, period };
  });
}

/**
 * Build the dispatch strategy for the next 24 hours.
 */
function buildDispatch(forecast) {
  return forecast.map(f => {
    const demand = f.forecast;
    const renewable = Math.min(RENEWABLE_MAX, demand * (0.18 + 0.12 * Math.sin(f.hour / 24 * Math.PI * 2)));
    const remaining = Math.max(0, demand - renewable);
    const baseload = Math.min(BASELOAD_CAPACITY, remaining);
    const peaker = Math.max(0, Math.min(PEAKER_CAPACITY, remaining - baseload));
    const reserve = RESERVE_CAPACITY;
    const headroom = GRID_CAPACITY - demand;
    return {
      timestamp: f.timestamp,
      hour: f.hour,
      date: f.date,
      period: f.period,
      forecast: demand,
      renewable: Math.round(renewable * 10) / 10,
      baseload: Math.round(baseload * 10) / 10,
      peaker: Math.round(peaker * 10) / 10,
      reserve,
      headroom: Math.round(headroom * 10) / 10
    };
  });
}

/**
 * Identify demand-response activation windows (periods where demand
 * approaches the peaker cap and we have shoulder/peak period).
 */
function demandResponseWindows(forecast) {
  const critical = forecast.filter(f =>
    (f.forecast > BASELOAD_CAPACITY * 0.95) &&
    (f.hour >= 17 && f.hour <= 22)
  );
  return critical.map(f => ({
    timestamp: f.timestamp,
    hour: f.hour,
    demand: f.forecast,
    recommendedReductionMW: Math.round((f.forecast - BASELOAD_CAPACITY * 0.9) * 10) / 10,
    targets: [
      'HVAC cycling in commercial buildings',
      'Industrial non-critical load deferral',
      'EV charging station throttling',
      'Smart thermostat pre-cooling'
    ]
  }));
}

/**
 * Industrial load shifting opportunities - heavy users should run during
 * off-peak windows (23:00 - 06:00) to flatten the curve.
 */
function industrialShifting(forecast) {
  const opportunities = [];
  const peakDemand = Math.max(...forecast.map(f => f.forecast));
  const offpeakDemand = Math.min(...forecast.map(f => f.forecast));

  for (const f of forecast) {
    if (f.hour >= 23 || f.hour <= 5) {
      opportunities.push({
        timestamp: f.timestamp,
        hour: f.hour,
        offpeakDemand: f.forecast,
        gridHeadroom: GRID_CAPACITY - f.forecast,
        incentive: 'Tariff reduced 62% during this window',
        potentialSavingsINR: Math.round((TARIFF_PEAK - TARIFF_OFFPEAK) * 1000 * (f.forecast - offpeakDemand) * 0.05) // per industrial unit
      });
    }
  }
  return {
    opportunities: opportunities.slice(0, 6),
    peakDemand: Math.round(peakDemand * 10) / 10,
    offpeakDemand: Math.round(offpeakDemand * 10) / 10,
    flatteningPotential: Math.round((peakDemand - offpeakDemand) * 10) / 10
  };
}

/**
 * Cost & savings estimate for the forecast window.
 */
function costAnalysis(forecast) {
  let totalCost = 0, totalEnergy = 0, peakEnergy = 0, offpeakEnergy = 0;
  for (const f of forecast) {
    const energy = f.forecast; // MWh
    totalEnergy += energy;
    const period = f.period || (f.hour >= 18 && f.hour <= 22 ? 'peak' : (f.hour >= 23 || f.hour <= 5 ? 'offpeak' : 'standard'));
    const tariff = period === 'peak' ? TARIFF_PEAK : (period === 'offpeak' ? TARIFF_OFFPEAK : 7.5);
    totalCost += energy * 1000 * tariff; // INR (MW * 1000 kW * ₹/kWh)
    if (period === 'peak') peakEnergy += energy;
    if (period === 'offpeak') offpeakEnergy += energy;
  }
  return {
    totalEnergyMWh: Math.round(totalEnergy * 10) / 10,
    totalCostINR: Math.round(totalCost),
    totalCostLakhs: Math.round(totalCost / 100000 * 100) / 100,
    peakEnergyMWh: Math.round(peakEnergy * 10) / 10,
    offpeakEnergyMWh: Math.round(offpeakEnergy * 10) / 10,
    averageTariff: Math.round((totalCost / (totalEnergy * 1000)) * 100) / 100,
    potentialSavingsINR: Math.round(totalCost * 0.08), // 8% savings estimate
    potentialSavingsLakhs: Math.round(totalCost * 0.08 / 100000 * 100) / 100
  };
}

/**
 * Renewable integration plan based on forecast shape.
 */
function renewablePlan(forecast) {
  const plan = {
    solarContribution: 'High',
    windContribution: 'Moderate',
    storageAction: 'Discharge during 18-22',
    curtailmentRisk: 'Low'
  };
  const peak = Math.max(...forecast.map(f => f.forecast));
  const baseAvg = forecast.reduce((a, b) => a + b.forecast, 0) / forecast.length;
  if (peak / baseAvg > 1.35) plan.storageAction = 'Pre-charge 10-14, discharge 18-22';
  if (peak > GRID_CAPACITY * 0.92) plan.curtailmentRisk = 'Moderate';
  return plan;
}

/**
 * High-level smart-management summary.
 */
function buildManagementPlan(forecast) {
  const withPeriods = classifyPeriods(forecast);
  const dispatch = buildDispatch(withPeriods);
  const drWindows = demandResponseWindows(withPeriods);
  const industrial = industrialShifting(withPeriods);
  const cost = costAnalysis(withPeriods);
  const renewables = renewablePlan(withPeriods);
  return {
    dispatch,
    demandResponse: drWindows,
    industrialShifting: industrial,
    costAnalysis: cost,
    renewables,
    generatedAt: new Date().toISOString()
  };
}

module.exports = {
  buildManagementPlan,
  classifyPeriods,
  buildDispatch,
  demandResponseWindows,
  industrialShifting,
  costAnalysis,
  renewablePlan,
  GRID_CAPACITY
};
