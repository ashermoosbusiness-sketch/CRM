import type {
  DailyWeatherPoint,
  HourlyWeatherPoint,
  WeatherForecast,
  WeatherPreviewMode,
  WeatherSnapshot,
} from '../types/domain';
import { addDaysToISO, getSAHourMinute, getTodayISO } from './format';

const WEATHER_CACHE_KEY = 'asher_weather_cache_v1';

// Default Ailanto Estate / Pretoria East coordinates when user hasn't set custom coords yet
export const DEFAULT_ESTATE_COORDS = {
  latitude: -25.833,
  longitude: 28.331,
};

export function describeWeatherCode(code: number): {
  label: string;
  kind: 'clear' | 'partly_cloudy' | 'overcast' | 'fog' | 'drizzle' | 'rain' | 'thunderstorm';
} {
  if (code === 0) return { label: 'Clear', kind: 'clear' };
  if (code === 1 || code === 2) return { label: 'Partly cloudy', kind: 'partly_cloudy' };
  if (code === 3) return { label: 'Overcast', kind: 'overcast' };
  if (code === 45 || code === 48) return { label: 'Foggy', kind: 'fog' };
  if (code >= 51 && code <= 57) return { label: 'Drizzle', kind: 'drizzle' };
  if ((code >= 61 && code <= 67) || (code >= 80 && code <= 82)) {
    return { label: code === 65 || code === 82 ? 'Heavy rain' : 'Rain', kind: 'rain' };
  }
  if (code >= 95) return { label: 'Thunderstorm', kind: 'thunderstorm' };
  return { label: 'Partly cloudy', kind: 'partly_cloudy' };
}

export function getUVWord(uv: number): string {
  if (uv < 3) return 'Low';
  if (uv < 6) return 'Moderate';
  if (uv < 8) return 'High';
  if (uv < 11) return 'Very high';
  return 'Extreme';
}

export function getWindCompass(deg: number): string {
  const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  const idx = Math.round(((deg % 360) + 360) % 360 / 45) % 8;
  return dirs[idx];
}

/**
 * Computes moon illumination fraction (0..1) and phase angle (0..1, 0=new, 0.5=full)
 */
export function getMoonPhaseForDate(date = new Date()): {
  phase: number; // 0..1
  illumination: number; // 0..1
  name: string;
} {
  const synodicMonth = 29.53058867;
  // Known new moon: 2000-01-06 18:14 UTC
  const knownNew = Date.UTC(2000, 0, 6, 18, 14, 0);
  const diffDays = (date.getTime() - knownNew) / 86400000;
  const cycles = diffDays / synodicMonth;
  const phase = ((cycles % 1) + 1) % 1;
  const illumination = 0.5 * (1 - Math.cos(2 * Math.PI * phase));

  let name = 'Crescent';
  if (phase < 0.06 || phase > 0.94) name = 'New moon';
  else if (phase < 0.22) name = 'Waxing crescent';
  else if (phase < 0.28) name = 'First quarter';
  else if (phase < 0.44) name = 'Waxing gibbous';
  else if (phase < 0.56) name = 'Full moon';
  else if (phase < 0.72) name = 'Waning gibbous';
  else if (phase < 0.78) name = 'Last quarter';
  else name = 'Waning crescent';

  return { phase, illumination, name };
}

export function isGoodWashingHour(h: HourlyWeatherPoint): boolean {
  const { kind } = describeWeatherCode(h.weather_code);
  if (kind === 'rain' || kind === 'drizzle' || kind === 'thunderstorm' || kind === 'fog') {
    return false;
  }
  if (h.precipitation_probability >= 30) return false;
  if (h.apparent_temperature >= 30 || h.apparent_temperature < 11) return false;
  if (h.wind_gusts >= 40) return false;
  return true;
}

export function getWeatherAdvice(
  current: HourlyWeatherPoint | null,
  next3Hours: HourlyWeatherPoint[],
): {
  sentence: string | null;
  tone: 'blue' | 'orange' | 'red';
  gearNeeded: ('Hat' | 'Water bottle' | 'Sunscreen' | 'Rain jacket')[];
} {
  if (!current) return { sentence: null, tone: 'blue', gearNeeded: [] };

  const hasStorm = next3Hours.some((h) => describeWeatherCode(h.weather_code).kind === 'thunderstorm');
  const maxRainProb = Math.max(
    current.precipitation_probability,
    ...next3Hours.map((h) => h.precipitation_probability),
  );
  const maxFeels = Math.max(
    current.apparent_temperature,
    ...next3Hours.map((h) => h.apparent_temperature),
  );
  const minFeels = Math.min(
    current.apparent_temperature,
    ...next3Hours.map((h) => h.apparent_temperature),
  );

  const gear = new Set<'Hat' | 'Water bottle' | 'Sunscreen' | 'Rain jacket'>();
  if (maxFeels >= 28 || current.uv_index >= 6) {
    gear.add('Hat');
    gear.add('Water bottle');
    gear.add('Sunscreen');
  }
  if (maxRainProb >= 40 || hasStorm) {
    gear.add('Rain jacket');
  }

  if (hasStorm) {
    return {
      sentence: 'Thunderstorm in the forecast. Do not work outside during it.',
      tone: 'red',
      gearNeeded: Array.from(gear),
    };
  }

  if (maxRainProb >= 60) {
    return {
      sentence: 'Rain likely in the next 3 hours. Pack a rain jacket and consider rescheduling.',
      tone: 'orange',
      gearNeeded: Array.from(gear),
    };
  }

  if (maxFeels >= 36) {
    return {
      sentence: 'Extreme heat today. Avoid working between 10:00 and 16:00.',
      tone: 'red',
      gearNeeded: Array.from(gear),
    };
  }

  if (maxFeels >= 33) {
    return {
      sentence: 'Very hot from 10:00 to 16:00. Start early or work late.',
      tone: 'orange',
      gearNeeded: Array.from(gear),
    };
  }

  if (maxFeels >= 28) {
    return {
      sentence: 'Warm conditions ahead. Pack a hat, water and sunscreen.',
      tone: 'orange',
      gearNeeded: Array.from(gear),
    };
  }

  if (minFeels < 12) {
    return {
      sentence: 'Chilly start today. Wear warm layers.',
      tone: 'blue',
      gearNeeded: Array.from(gear),
    };
  }

  return {
    sentence: null,
    tone: 'blue',
    gearNeeded: Array.from(gear),
  };
}

export function loadCachedWeather(): WeatherForecast | null {
  try {
    const raw = localStorage.getItem(WEATHER_CACHE_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as WeatherForecast;
  } catch {
    return null;
  }
}

export function saveCachedWeather(forecast: WeatherForecast): void {
  try {
    localStorage.setItem(WEATHER_CACHE_KEY, JSON.stringify(forecast));
  } catch {
    // Ignore storage quota errors
  }
}

export async function fetchOpenMeteoForecast(
  lat: number,
  lng: number,
): Promise<WeatherForecast> {
  const url =
    `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lng}` +
    `&hourly=temperature_2m,apparent_temperature,relative_humidity_2m,precipitation_probability,precipitation,weather_code,cloud_cover,wind_speed_10m,wind_direction_10m,wind_gusts_10m,uv_index` +
    `&daily=sunrise,sunset,uv_index_max,temperature_2m_max,temperature_2m_min,precipitation_probability_max,weather_code` +
    `&timezone=Africa%2FJohannesburg&forecast_days=7`;

  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`Open-Meteo HTTP ${res.status}`);
  }
  const data = (await res.json()) as {
    hourly: {
      time: string[];
      temperature_2m: number[];
      apparent_temperature: number[];
      relative_humidity_2m: number[];
      precipitation_probability: number[];
      precipitation: number[];
      weather_code: number[];
      cloud_cover: number[];
      wind_speed_10m: number[];
      wind_direction_10m?: number[];
      wind_gusts_10m: number[];
      uv_index: number[];
    };
    daily: {
      time: string[];
      sunrise: string[];
      sunset: string[];
      uv_index_max: number[];
      temperature_2m_max: number[];
      temperature_2m_min: number[];
      precipitation_probability_max: number[];
      weather_code: number[];
    };
  };

  const hourly: HourlyWeatherPoint[] = (data.hourly.time ?? []).map((t, i) => ({
    time: t,
    temperature: Math.round(data.hourly.temperature_2m[i] ?? 20),
    apparent_temperature: Math.round(data.hourly.apparent_temperature[i] ?? 20),
    humidity: Math.round(data.hourly.relative_humidity_2m[i] ?? 50),
    precipitation_probability: Math.round(data.hourly.precipitation_probability[i] ?? 0),
    precipitation: Number(data.hourly.precipitation[i] ?? 0),
    weather_code: data.hourly.weather_code[i] ?? 0,
    cloud_cover: Math.round(data.hourly.cloud_cover[i] ?? 0),
    wind_speed: Math.round(data.hourly.wind_speed_10m[i] ?? 0),
    wind_direction: Math.round(data.hourly.wind_direction_10m?.[i] ?? 90),
    wind_gusts: Math.round(data.hourly.wind_gusts_10m[i] ?? 0),
    uv_index: Number((data.hourly.uv_index[i] ?? 0).toFixed(1)),
  }));

  const daily: DailyWeatherPoint[] = (data.daily.time ?? []).map((d, i) => ({
    date: d,
    sunrise: data.daily.sunrise[i] ?? `${d}T05:18`,
    sunset: data.daily.sunset[i] ?? `${d}T18:55`,
    uv_index_max: Math.round(data.daily.uv_index_max[i] ?? 6),
    temp_max: Math.round(data.daily.temperature_2m_max[i] ?? 26),
    temp_min: Math.round(data.daily.temperature_2m_min[i] ?? 14),
    precipitation_probability_max: Math.round(data.daily.precipitation_probability_max[i] ?? 0),
    weather_code: data.daily.weather_code[i] ?? 0,
  }));

  const forecast: WeatherForecast = {
    fetched_at: new Date().toISOString(),
    latitude: lat,
    longitude: lng,
    hourly,
    daily,
    is_stale: false,
  };
  saveCachedWeather(forecast);
  return forecast;
}

/**
 * Builds deterministic cached weather data when previewing Clear day / Overcast / Rain / Night
 * or if the user starts completely offline with no prior cache.
 */
export function buildSyntheticForecast(mode: Exclude<WeatherPreviewMode, 'live'>): WeatherForecast {
  const today = getTodayISO();
  const { hour } = getSAHourMinute();

  const configs: Record<
    Exclude<WeatherPreviewMode, 'live'>,
    {
      code: number;
      temp: number;
      feels: number;
      cloud: number;
      rainProb: number;
      precip: number;
      wind: number;
      uv: number;
      humidity: number;
    }
  > = {
    clear_day: {
      code: 0,
      temp: 26,
      feels: 27,
      cloud: 12,
      rainProb: 5,
      precip: 0,
      wind: 11,
      uv: 7,
      humidity: 38,
    },
    overcast: {
      code: 3,
      temp: 21,
      feels: 21,
      cloud: 92,
      rainProb: 25,
      precip: 0,
      wind: 16,
      uv: 3,
      humidity: 66,
    },
    rain: {
      code: 63,
      temp: 18,
      feels: 17,
      cloud: 96,
      rainProb: 85,
      precip: 3.4,
      wind: 22,
      uv: 1,
      humidity: 88,
    },
    night: {
      code: 0,
      temp: 17,
      feels: 17,
      cloud: 15,
      rainProb: 5,
      precip: 0,
      wind: 8,
      uv: 0,
      humidity: 58,
    },
    hot_36: {
      code: 0,
      temp: 33,
      feels: 36,
      cloud: 8,
      rainProb: 5,
      precip: 0,
      wind: 14,
      uv: 10,
      humidity: 32,
    },
    thunderstorm: {
      code: 95,
      temp: 23,
      feels: 24,
      cloud: 95,
      rainProb: 90,
      precip: 4.5,
      wind: 36,
      uv: 2,
      humidity: 82,
    },
  };

  const c = configs[mode];
  const hourly: HourlyWeatherPoint[] = [];
  const daily: DailyWeatherPoint[] = [];

  for (let dOffset = 0; dOffset < 7; dOffset++) {
    const dISO = addDaysToISO(today, dOffset);
    daily.push({
      date: dISO,
      sunrise: `${dISO}T05:18`,
      sunset: `${dISO}T18:54`,
      uv_index_max: dOffset === 0 ? c.uv : 7,
      temp_max: dOffset === 0 ? Math.max(c.temp + 2, 24) : 28,
      temp_min: 14,
      precipitation_probability_max: dOffset === 0 ? c.rainProb : 15,
      weather_code: dOffset === 0 ? c.code : 1,
    });

    for (let h = 0; h < 24; h++) {
      const hh = String(h).padStart(2, '0');
      const isNightHour = h < 6 || h >= 19;
      // For hot_36, simulate realistic diurnal curve: cooler morning (23° at 07:00), 36° feels-like 10:00..16:00
      let temp = mode === 'night' && h === hour ? c.temp : isNightHour ? 16 : c.temp;
      let feels = c.feels;
      let uv = isNightHour ? 0 : c.uv;
      if (mode === 'hot_36') {
        if (h < 6 || h >= 20) {
          temp = 19;
          feels = 19;
          uv = 0;
        } else if (h < 9) {
          temp = 23 + (h - 6) * 2;
          feels = 24 + (h - 6) * 2;
          uv = h - 4;
        } else if (h === 9) {
          temp = 29;
          feels = 31;
          uv = 6;
        } else if (h >= 10 && h <= 16) {
          temp = 33;
          feels = 36;
          uv = 10;
        } else {
          temp = 27;
          feels = 28;
          uv = 2;
        }
      }

      hourly.push({
        time: `${dISO}T${hh}:00`,
        temperature: temp,
        apparent_temperature: feels,
        humidity: c.humidity,
        precipitation_probability: dOffset === 0 ? c.rainProb : 15,
        precipitation: dOffset === 0 ? c.precip : 0,
        weather_code: dOffset === 0 ? c.code : 1,
        cloud_cover: dOffset === 0 ? c.cloud : 20,
        wind_speed: c.wind,
        wind_direction: 120,
        wind_gusts: c.wind + 10,
        uv_index: uv,
      });
    }
  }

  return {
    fetched_at: new Date().toISOString(),
    latitude: DEFAULT_ESTATE_COORDS.latitude,
    longitude: DEFAULT_ESTATE_COORDS.longitude,
    hourly,
    daily,
    is_stale: false,
  };
}

export function buildWeatherSnapshot(current: HourlyWeatherPoint | null): WeatherSnapshot | null {
  if (!current) return null;
  return {
    temperature: current.temperature,
    feels_like: current.apparent_temperature,
    condition: describeWeatherCode(current.weather_code).label,
    uv: current.uv_index,
    rain_probability: current.precipitation_probability,
  };
}
