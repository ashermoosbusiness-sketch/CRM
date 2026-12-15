import type { Client, Vehicle, WeatherForecast } from '../types/domain';
import { addDaysToISO } from './format';
import { describeWeatherCode } from './weather';

export interface DirtForecast {
  score: number; // 0..100
  label: 'Fairly clean' | 'Dusty' | 'Dirty' | 'Very dirty';
  presetHeavySoil: boolean;
  durationBonusPct: number; // 15 if >= 70
  reason: string;
}

export function calculateVehicleDirtScore(
  vehicle: Vehicle | null,
  client: Client | null,
  weather: WeatherForecast | null,
  todayISO: string,
): DirtForecast {
  // 1. Days since last wash (up to 40 points)
  let daysSince = 14;
  if (client?.last_wash_date) {
    daysSince = Math.max(
      0,
      Math.round(
        (new Date(todayISO).getTime() - new Date(client.last_wash_date).getTime()) / 86400000,
      ),
    );
  } else if (client?.joined_date) {
    daysSince = Math.max(
      7,
      Math.round(
        (new Date(todayISO).getTime() - new Date(client.joined_date).getTime()) / 86400000,
      ),
    );
  }
  const daysPts = Math.min(40, Math.round((daysSince / 28) * 40));

  // 2. Rain in last 3 days / forecast splash (up to 20 points) & 3. Dry windy dust days (up to 20 points)
  let rainPts = 0;
  let dustPts = 0;
  if (weather && weather.hourly.length > 0) {
    const rainHours = weather.hourly.filter(
      (h) =>
        h.precipitation > 0.3 ||
        ['rain', 'drizzle', 'thunderstorm'].includes(describeWeatherCode(h.weather_code).kind),
    );
    const windyDryHours = weather.hourly.filter(
      (h) => h.wind_speed >= 20 && h.precipitation < 0.2,
    );
    if (rainHours.length >= 4) rainPts = 20;
    else if (rainHours.length >= 1) rainPts = 12;

    if (rainPts === 0 && windyDryHours.length >= 6) dustPts = 20;
    else if (windyDryHours.length >= 3) dustPts = 10;
  } else {
    // Mild baseline dust in estate when offline
    dustPts = 8;
  }

  // 4. Vehicle typical dirt 1..5 (up to 20 points)
  const typical = vehicle?.typical_dirt ?? 2;
  const typicalPts = Math.min(20, Math.max(4, typical * 4));

  const score = Math.min(100, daysPts + rainPts + dustPts + typicalPts);

  let label: DirtForecast['label'] = 'Fairly clean';
  if (score >= 70) label = 'Very dirty';
  else if (score >= 55) label = 'Dirty';
  else if (score >= 30) label = 'Dusty';

  const parts: string[] = [];
  if (daysSince >= 14) parts.push(`${daysSince} days since last wash`);
  if (rainPts >= 12) parts.push('recent rain splash');
  if (dustPts >= 10) parts.push('dry windy dust');
  if (typical >= 4) parts.push('high-dirt vehicle');

  const presetHeavySoil = score >= 70;
  const durationBonusPct = presetHeavySoil ? 15 : 0;
  const reason = `Dirt score ${score} (${label})${
    parts.length > 0 ? `: ${parts.join(', ')}` : ''
  }`;

  return {
    score,
    label,
    presetHeavySoil,
    durationBonusPct,
    reason,
  };
}

export function isDueForWash(
  client: Client,
  vehicle: Vehicle | null,
  weather: WeatherForecast | null,
  todayISO: string,
): { due: boolean; dirt: DirtForecast } {
  const dirt = calculateVehicleDirtScore(vehicle, client, weather, todayISO);
  if (client.standing_slot === 'none') {
    return { due: false, dirt };
  }
  const interval =
    client.standing_slot === 'weekly'
      ? 7
      : client.standing_slot === 'fortnightly'
      ? 14
      : 30;
  if (!client.last_wash_date) {
    return { due: true, dirt };
  }
  const nextDue = addDaysToISO(client.last_wash_date, interval);
  return { due: todayISO >= nextDue, dirt };
}
