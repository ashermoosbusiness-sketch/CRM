import type {
  DailyWeatherPoint,
  HourlyWeatherPoint,
  Job,
  Settings,
  VehicleCategory,
} from '../types/domain';

export type HourVerdict = 'good' | 'careful' | 'avoid';

export type HeatBand =
  | 'cold'
  | 'cool'
  | 'comfortable'
  | 'warm'
  | 'hot'
  | 'very_hot'
  | 'extreme';

export type GearItem =
  | 'Hat or cap'
  | 'Sunglasses'
  | 'Long-sleeve UPF shirt'
  | 'Closed shoes with grip'
  | 'Rain jacket'
  | 'Beanie'
  | 'Spare dry shirt'
  | 'Neck towel'
  | 'Sunscreen SPF 50'
  | 'Lip balm';

export interface HourEvaluation {
  time: string;
  hour: number;
  verdict: HourVerdict;
  reason: string;
  heatBand: HeatBand;
  feelsLike: number;
  temp: number;
  rainProb: number;
  precipMm: number;
  uv: number;
  windSpeed: number;
  windGusts: number;
  humidity: number;
  isThunderstorm: boolean;
  avoidCaravansAndBuses: boolean;
  frostRisk: boolean;
  hydrationMlPerHour: number;
  electrolytesSuggested: boolean;
  waterBreakMinutes: number | null;
  gear: GearItem[];
  extraNotes: string[];
}

export interface DayVerdictSummary {
  headline: 'Good working day' | 'Work early today' | 'Rest day suggested';
  tone: 'green' | 'orange' | 'red';
  summaryReason: string;
  bestWindow: string | null;
  worstWindow: string | null;
  dayCapacity: number;
  capacityReason: string | null;
  hydrationBottles: number;
  hydrationMlPerHour: number;
  electrolytesSuggested: boolean;
  waterBreakMinutes: number | null;
  gearList: GearItem[];
  peakHeatBand: HeatBand;
  isHeatAdvisory: boolean;
  guidanceFootnote: string;
}

export const GUIDANCE_FOOTNOTE =
  'Guidance only. Stop and rest if you feel dizzy, nauseous or stop sweating.';

export function getHeatBand(feelsLike: number, t: Settings['weather_thresholds']): HeatBand {
  if (feelsLike < t.cold_below_c) return 'cold';
  if (feelsLike <= t.cool_max_c) return 'cool';
  if (feelsLike <= t.comfortable_max_c) return 'comfortable';
  if (feelsLike <= t.warm_max_c) return 'warm';
  if (feelsLike <= t.hot_max_c) return 'hot';
  if (feelsLike <= t.very_hot_max_c) return 'very_hot';
  return 'extreme';
}

export function evaluateHourWeather(
  point: HourlyWeatherPoint,
  settings: Settings,
  adjacentPoints: HourlyWeatherPoint[] = [],
  category?: VehicleCategory,
): HourEvaluation {
  const t = settings.weather_thresholds;
  const hour = parseInt(point.time.slice(11, 13), 10) || 0;
  const feelsLike = point.apparent_temperature;
  const band = getHeatBand(feelsLike, t);
  const frostRisk = hour < 8 && point.temperature <= t.frost_temp_c;
  const isThunderstorm =
    (point.weather_code >= 95 && point.weather_code <= 99) ||
    adjacentPoints.some((p) => p.weather_code >= 95 && p.weather_code <= 99);

  const extraNotes: string[] = [];
  const gear = new Set<GearItem>(['Closed shoes with grip']);

  // Band gear & hydration
  let hydrationMlPerHour = 250;
  let electrolytesSuggested = false;
  let waterBreakMinutes: number | null = null;

  if (band === 'cold') {
    gear.add('Beanie');
    gear.add('Spare dry shirt');
    gear.add('Lip balm');
    extraNotes.push('Cold. Layers and a beanie. Soap dries slowly, allow extra time.');
    if (frostRisk) extraNotes.push('Frost risk before 08:00.');
  } else if (band === 'cool') {
    gear.add('Long-sleeve UPF shirt');
    extraNotes.push('Cool. A light jacket for the first hour.');
  } else if (band === 'warm') {
    gear.add('Hat or cap');
    gear.add('Sunscreen SPF 50');
    gear.add('Sunglasses');
    hydrationMlPerHour = 500;
    extraNotes.push('Warm. Hat, sunscreen and water. Prefer shade.');
  } else if (band === 'hot') {
    gear.add('Hat or cap');
    gear.add('Sunscreen SPF 50');
    gear.add('Sunglasses');
    gear.add('Neck towel');
    gear.add('Spare dry shirt');
    hydrationMlPerHour = 750;
    waterBreakMinutes = 30;
    extraNotes.push('Hot. Work before 10:00 or after 15:30. Water break every 30 minutes.');
  } else if (band === 'very_hot') {
    gear.add('Hat or cap');
    gear.add('Sunscreen SPF 50');
    gear.add('Long-sleeve UPF shirt');
    gear.add('Sunglasses');
    gear.add('Neck towel');
    gear.add('Spare dry shirt');
    hydrationMlPerHour = 1000;
    electrolytesSuggested = true;
    waterBreakMinutes = 30;
    extraNotes.push(
      'Very hot. Heat advisory. Only before 09:00 or after 16:00. Electrolytes with water.',
    );
  } else if (band === 'extreme') {
    gear.add('Hat or cap');
    gear.add('Sunscreen SPF 50');
    gear.add('Long-sleeve UPF shirt');
    gear.add('Sunglasses');
    gear.add('Neck towel');
    hydrationMlPerHour = 1000;
    electrolytesSuggested = true;
    waterBreakMinutes = 20;
    extraNotes.push('Extreme heat. Do not work outdoors between 10:00 and 16:00.');
  }

  // UV rules
  if (point.uv_index >= t.uv_avoid_midday) {
    gear.add('Sunscreen SPF 50');
    gear.add('Hat or cap');
    gear.add('Long-sleeve UPF shirt');
    if (hour >= 10 && hour < 15) {
      extraNotes.push('Extreme UV. Avoid 10:00 to 15:00 and reapply sunscreen every 2 hours.');
    }
  } else if (point.uv_index >= t.uv_long_sleeves) {
    gear.add('Sunscreen SPF 50');
    gear.add('Hat or cap');
    gear.add('Long-sleeve UPF shirt');
  } else if (point.uv_index >= t.uv_hat) {
    gear.add('Sunscreen SPF 50');
    gear.add('Hat or cap');
  } else if (point.uv_index >= t.uv_sunscreen) {
    gear.add('Sunscreen SPF 50');
  }

  // Humidity + warm/hot check
  if (point.humidity >= t.humidity_alert_pct && feelsLike >= t.humidity_feels_c) {
    extraNotes.push('Drying will be slow and sweat will not cool you well. Take extra breaks.');
  }

  // Wind check
  const avoidCaravansAndBuses =
    point.wind_speed >= t.wind_dust_kmh || point.wind_gusts >= t.wind_gust_kmh;
  if (avoidCaravansAndBuses) {
    extraNotes.push('Dust and drifting spray. Avoid caravans and micro-buses.');
  }

  // Rain check
  if (point.precipitation_probability >= t.rain_likely_pct || point.precipitation > t.rain_heavy_mm) {
    gear.add('Rain jacket');
    gear.add('Spare dry shirt');
  }

  // Determine verdict & primary one-sentence reason
  let verdict: HourVerdict = 'good';
  let reason = 'Good working conditions.';

  if (isThunderstorm) {
    verdict = 'avoid';
    reason = 'Thunderstorm in the area (30 min buffer either side). Do not work outdoors.';
  } else if (point.wind_speed >= t.wind_stop_kmh) {
    verdict = 'avoid';
    reason = `High wind (${point.wind_speed} km/h). Do not work outdoors.`;
  } else if (
    point.precipitation_probability >= t.rain_reschedule_pct ||
    point.precipitation > t.rain_heavy_mm
  ) {
    verdict = 'avoid';
    reason = `Heavy rain risk (${point.precipitation_probability}%). Suggest rescheduling.`;
  } else if (band === 'extreme' && hour >= 10 && hour < 16) {
    verdict = 'avoid';
    reason = `Extreme heat (${feelsLike}° feels like). Do not work outdoors 10:00 to 16:00.`;
  } else if (band === 'very_hot' && hour >= 9 && hour < 16) {
    verdict = 'avoid';
    reason = `Very hot (${feelsLike}° feels like). Only work before 09:00 or after 16:00.`;
  } else if (point.uv_index >= t.uv_avoid_midday && hour >= 10 && hour < 15) {
    verdict = 'avoid';
    reason = `Extreme UV (${point.uv_index}). Avoid working 10:00 to 15:00.`;
  } else if (band === 'hot' && hour >= 10 && hour < 16) {
    verdict = 'careful';
    reason = `Hot (${feelsLike}° feels like). Prefer before 10:00 or after 15:30.`;
  } else if (point.precipitation_probability >= t.rain_likely_pct) {
    verdict = 'careful';
    reason = `Likely rain (${point.precipitation_probability}%). Take a rain jacket and offer a move.`;
  } else if (point.precipitation_probability >= t.rain_watch_pct) {
    verdict = 'careful';
    reason = `Watch the sky (${point.precipitation_probability}% rain chance).`;
  } else if (avoidCaravansAndBuses && (category === 'caravan' || category === 'micro_bus')) {
    verdict = 'careful';
    reason = `Gusty wind (${point.wind_gusts} km/h). Avoid high-sided caravans and micro-buses.`;
  } else if (avoidCaravansAndBuses) {
    verdict = 'careful';
    reason = `Dust and spray from ${point.wind_speed} km/h wind.`;
  } else if (band === 'warm') {
    verdict = 'careful';
    reason = `Warm (${feelsLike}° feels like). Prefer shade, hat and water.`;
  } else if (band === 'cold') {
    verdict = 'careful';
    reason = frostRisk
      ? `Frost risk (${point.temperature}°). Layers, beanie and extra drying time.`
      : `Cold (${feelsLike}° feels like). Soap dries slowly, allow extra time.`;
  } else if (band === 'cool') {
    verdict = 'good';
    reason = 'Cool, good working weather. Light jacket for the first hour.';
  }

  return {
    time: point.time,
    hour,
    verdict,
    reason,
    heatBand: band,
    feelsLike,
    temp: point.temperature,
    rainProb: point.precipitation_probability,
    precipMm: point.precipitation,
    uv: point.uv_index,
    windSpeed: point.wind_speed,
    windGusts: point.wind_gusts,
    humidity: point.humidity,
    isThunderstorm,
    avoidCaravansAndBuses,
    frostRisk,
    hydrationMlPerHour,
    electrolytesSuggested,
    waterBreakMinutes,
    gear: Array.from(gear),
    extraNotes,
  };
}

function formatHourSpan(hours: number[]): string | null {
  if (hours.length === 0) return null;
  const start = hours[0];
  const end = hours[hours.length - 1] + 1;
  return `${String(start).padStart(2, '0')}:00 to ${String(end).padStart(2, '0')}:00`;
}

export function evaluateDayWeather(
  dayHourly: HourlyWeatherPoint[],
  dayDaily: DailyWeatherPoint | null,
  settings: Settings,
): DayVerdictSummary {
  const t = settings.weather_thresholds;
  const startHr = parseInt(settings.day_start.split(':')[0], 10) || 7;
  const endHr = parseInt(settings.day_end.split(':')[0], 10) || 17;

  const workPoints = dayHourly.filter((h) => {
    const hr = parseInt(h.time.slice(11, 13), 10);
    return hr >= Math.min(6, startHr) && hr <= Math.max(17, endHr);
  });

  const evaluations = workPoints.map((pt, i) => {
    const adj = [workPoints[i - 1], workPoints[i + 1]].filter(Boolean);
    return evaluateHourWeather(pt, settings, adj);
  });

  const maxFeels = evaluations.length
    ? Math.max(...evaluations.map((e) => e.feelsLike))
    : 22;
  const peakBand = getHeatBand(maxFeels, t);
  const avoidHours = evaluations.filter((e) => e.verdict === 'avoid');
  const goodHours = evaluations.filter((e) => e.verdict === 'good');
  const carefulHours = evaluations.filter((e) => e.verdict === 'careful');
  const stormHours = evaluations.filter((e) => e.isThunderstorm);
  const highWindHours = evaluations.filter((e) => e.windSpeed >= t.wind_stop_kmh);
  const heavyRainHours = evaluations.filter(
    (e) => e.rainProb >= t.rain_reschedule_pct || e.precipMm > t.rain_heavy_mm,
  );

  // Best contiguous window (prefer Good, fallback Careful)
  const bestList = goodHours.length > 0 ? goodHours : carefulHours;
  let bestRun: number[] = [];
  let curRun: number[] = [];
  for (const e of bestList) {
    if (curRun.length === 0 || e.hour === curRun[curRun.length - 1] + 1) {
      curRun.push(e.hour);
    } else {
      if (curRun.length > bestRun.length) bestRun = curRun;
      curRun = [e.hour];
    }
  }
  if (curRun.length > bestRun.length) bestRun = curRun;

  // Worst contiguous window
  const worstList = avoidHours.length > 0 ? avoidHours : carefulHours;
  let worstRun: number[] = [];
  curRun = [];
  for (const e of worstList) {
    if (curRun.length === 0 || e.hour === curRun[curRun.length - 1] + 1) {
      curRun.push(e.hour);
    } else {
      if (curRun.length > worstRun.length) worstRun = curRun;
      curRun = [e.hour];
    }
  }
  if (curRun.length > worstRun.length) worstRun = curRun;

  // Day capacity calculation
  let dayCapacity = settings.max_jobs_per_day;
  let capacityReason: string | null = null;
  if (peakBand === 'extreme') {
    dayCapacity = Math.min(dayCapacity, t.extreme_max_jobs);
    capacityReason = `Capacity today: ${dayCapacity} ${dayCapacity === 1 ? 'job' : 'jobs'} because of extreme heat`;
  } else if (peakBand === 'very_hot') {
    dayCapacity = Math.min(dayCapacity, t.very_hot_max_jobs);
    capacityReason = `Capacity today: ${dayCapacity} jobs because of the heat`;
  } else if (peakBand === 'hot') {
    dayCapacity = Math.max(1, dayCapacity - t.hot_max_jobs_reduction);
    capacityReason = `Capacity today: ${dayCapacity} jobs because of the heat`;
  }

  // Headline & tone
  let headline: DayVerdictSummary['headline'] = 'Good working day';
  let tone: DayVerdictSummary['tone'] = 'green';
  let summaryReason = 'Comfortable conditions for outdoor washes.';

  if (
    peakBand === 'extreme' ||
    stormHours.length >= 4 ||
    heavyRainHours.length >= 5 ||
    highWindHours.length >= 4 ||
    goodHours.length + carefulHours.length <= 1
  ) {
    headline = 'Rest day suggested';
    tone = 'red';
    summaryReason =
      peakBand === 'extreme'
        ? `Feels like ${maxFeels}° at peak. Rest or do a single early shade job.`
        : stormHours.length > 0
        ? 'Storms across most of the day.'
        : 'Weather is unsafe across most working hours.';
  } else if (
    peakBand === 'very_hot' ||
    peakBand === 'hot' ||
    avoidHours.length >= 2 ||
    (dayDaily && dayDaily.precipitation_probability_max >= t.rain_likely_pct)
  ) {
    headline = 'Work early today';
    tone = 'orange';
    if (peakBand === 'very_hot') {
      summaryReason = `Heat advisory (${maxFeels}° feels like). Book before 09:00 or after 16:00 and consider bringing a helper.`;
    } else if (peakBand === 'hot') {
      summaryReason = `Hot afternoon (${maxFeels}° feels like). Aim to finish before 10:00 or work after 15:30.`;
    } else {
      summaryReason = 'Part of the day is risky for outdoor washing — stick to the best window.';
    }
  }

  // Hydration & gear aggregation
  const maxHydration = evaluations.length
    ? Math.max(...evaluations.map((e) => e.hydrationMlPerHour))
    : 500;
  const totalLitres = (maxHydration * Math.min(5, Math.max(2, dayCapacity * 1.3))) / 1000;
  const hydrationBottles = Math.max(2, Math.ceil(totalLitres / 0.5));
  const electrolytesSuggested = evaluations.some((e) => e.electrolytesSuggested);
  const waterBreakMinutes =
    evaluations.find((e) => e.waterBreakMinutes !== null)?.waterBreakMinutes ?? null;

  const gearSet = new Set<GearItem>();
  evaluations.forEach((e) => e.gear.forEach((g) => gearSet.add(g)));

  const isHeatAdvisory =
    peakBand === 'hot' || peakBand === 'very_hot' || peakBand === 'extreme';

  return {
    headline,
    tone,
    summaryReason,
    bestWindow: formatHourSpan(bestRun),
    worstWindow: avoidHours.length > 0 ? formatHourSpan(worstRun) : null,
    dayCapacity,
    capacityReason,
    hydrationBottles,
    hydrationMlPerHour: maxHydration,
    electrolytesSuggested,
    waterBreakMinutes,
    gearList: Array.from(gearSet),
    peakHeatBand: peakBand,
    isHeatAdvisory,
    guidanceFootnote: GUIDANCE_FOOTNOTE,
  };
}

/**
 * Returns heat duration multiplier (e.g. 1.10 at >=32°C, 1.20 at >=36°C),
 * automatically learning from real completed jobs with weather snapshots once >= 10 exist.
 */
export function getHeatDurationMultiplier(
  feelsLike: number | null | undefined,
  settings: Settings,
  allJobs: Job[] = [],
): { multiplier: number; reason: string | null; learnedNote: string | null } {
  if (feelsLike === null || feelsLike === undefined) {
    return { multiplier: 1, reason: null, learnedNote: null };
  }
  const t = settings.weather_thresholds;
  if (feelsLike < 32) {
    return { multiplier: 1, reason: null, learnedNote: null };
  }

  const hotJobs = allJobs.filter(
    (j) =>
      j.status === 'done' &&
      j.weather_snapshot &&
      j.weather_snapshot.feels_like >= 32 &&
      j.duration_minutes > 0,
  );
  const normalJobs = allJobs.filter(
    (j) =>
      j.status === 'done' &&
      j.weather_snapshot &&
      j.weather_snapshot.feels_like < 32 &&
      j.duration_minutes > 0,
  );

  if (settings.learn_from_jobs && hotJobs.length >= 10 && normalJobs.length >= 5) {
    const avgHot = hotJobs.reduce((s, j) => s + j.duration_minutes, 0) / hotJobs.length;
    const avgNorm = normalJobs.reduce((s, j) => s + j.duration_minutes, 0) / normalJobs.length;
    const learnedMult = Math.min(1.4, Math.max(1.0, Number((avgHot / avgNorm).toFixed(2))));
    return {
      multiplier: learnedMult,
      reason: `+${Math.round((learnedMult - 1) * 100)}% heat allowance (${feelsLike}°)`,
      learnedNote: `Heat slowdown learned from ${hotJobs.length} hot-day jobs`,
    };
  }

  if (feelsLike >= 36) {
    const pct = t.heat_mult_36_pct ?? 20;
    return {
      multiplier: 1 + pct / 100,
      reason: `+${pct}% heat allowance (${feelsLike}°)`,
      learnedNote: null,
    };
  }

  const pct = t.heat_mult_32_pct ?? 10;
  return {
    multiplier: 1 + pct / 100,
    reason: `+${pct}% heat allowance (${feelsLike}°)`,
    learnedNote: null,
  };
}
