/**
 * Historical Electricity Consumption Data Generator
 *
 * Generates realistic synthetic hourly electricity demand data for the past N days.
 * Patterns included:
 *  - Daily cycle (morning/evening peaks)
 *  - Weekly cycle (weekday vs weekend)
 *  - Seasonal trend (warmer/cooler months)
 *  - Random noise
 *  - Special event spikes (heatwaves, public events)
 */

// Seeded pseudo-random generator for reproducible data
function seededRandom(seed) {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return function () {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

const BASE_LOAD = 850; // MW baseline regional load
const PEAK_MORNING = 320; // MW added at morning peak (~7-9am)
const PEAK_EVENING = 480; // MW added at evening peak (~6-9pm)
const INDUSTRIAL_DAY = 260; // MW added during industrial working hours
const WEEKEND_REDUCTION = 0.82; // 18% lower on weekends
const SUMMER_AMP = 1.18; // 18% higher in summer months
const WINTER_AMP = 1.12; // 12% higher in winter months

/**
 * Generate hourly demand (MW) for a given Date object.
 */
function demandAt(date, rng) {
  const hour = date.getHours();
  const day = date.getDay(); // 0=Sun .. 6=Sat
  const month = date.getMonth(); // 0=Jan .. 11=Dec

  // Daily component - morning and evening peaks
  let load = BASE_LOAD;

  // Morning peak: 6-10am
  if (hour >= 6 && hour <= 10) {
    const t = 1 - Math.abs(hour - 8) / 2;
    load += PEAK_MORNING * Math.max(t, 0);
  }
  // Evening peak: 17-22
  if (hour >= 17 && hour <= 22) {
    const t = 1 - Math.abs(hour - 19.5) / 2.5;
    load += PEAK_EVENING * Math.max(t, 0);
  }
  // Industrial daytime: 9-17
  if (hour >= 9 && hour <= 17 && day >= 1 && day <= 5) {
    load += INDUSTRIAL_DAY;
  }
  // Night dip
  if (hour >= 1 && hour <= 5) {
    load -= 180;
  }

  // Weekly: lower on weekends
  if (day === 0 || day === 6) {
    load *= WEEKEND_REDUCTION;
  }

  // Seasonal
  if (month >= 4 && month <= 8) {
    load *= SUMMER_AMP;
  } else if (month === 11 || month <= 1) {
    load *= WINTER_AMP;
  }

  // Occasional random event spike (3% chance)
  if (rng() < 0.03) {
    load *= 1 + rng() * 0.18;
  }

  // Gaussian-ish noise
  const noise = (rng() + rng() + rng() - 1.5) * 60;
  load += noise;

  return Math.max(load, 250);
}

/**
 * Generate historical hourly data for the past `days` days (excluding today).
 */
function generateHistorical(days = 30, seed = 42) {
  const rng = seededRandom(seed);
  const now = new Date();
  const records = [];

  // Use the most recent completed hour as the end reference
  const end = new Date(now);
  end.setMinutes(0, 0, 0);

  const start = new Date(end.getTime() - days * 24 * 60 * 60 * 1000);

  for (let t = start.getTime(); t < end.getTime(); t += 60 * 60 * 1000) {
    const d = new Date(t);
    const demand = demandAt(d, rng);
    records.push({
      timestamp: d.toISOString(),
      hour: d.getHours(),
      day: d.getDay(),
      date: d.toISOString().slice(0, 10),
      demand: Math.round(demand * 100) / 100,
      temperature: Math.round((20 + 10 * Math.sin((d.getMonth() / 12) * 2 * Math.PI) +
        (rng() - 0.5) * 4) * 10) / 10,
      isWeekend: d.getDay() === 0 || d.getDay() === 6
    });
  }
  return records;
}

/**
 * Generate "current" partial day up to current hour (used for live dashboard).
 */
function generateLiveData(historicalSeed = 99) {
  const rng = seededRandom(historicalSeed);
  const today = new Date();
  today.setMinutes(0, 0, 0);
  const live = [];
  for (let h = 0; h <= today.getHours(); h++) {
    const d = new Date(today);
    d.setHours(h);
    live.push({
      timestamp: d.toISOString(),
      hour: h,
      demand: Math.round(demandAt(d, rng) * 100) / 100,
      isActual: true
    });
  }
  return live;
}

module.exports = { generateHistorical, generateLiveData, demandAt, seededRandom };
