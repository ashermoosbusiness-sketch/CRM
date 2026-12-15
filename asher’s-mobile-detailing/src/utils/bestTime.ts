import type {
  Client,
  EstateMapConfig,
  Job,
  Settings,
  Street,
  VehicleCategory,
  WeatherForecast,
} from '../types/domain';
import {
  addDaysToISO,
  addMinutesToHHMM,
  DAY_LABELS,
  formatFriendlyDate,
  getDayOfWeekFromISO,
  getTodayISO,
} from './format';
import { isClientNearby } from './location';
import { evaluateHourWeather } from './weatherAdvice';

export interface SmartTimeSlot {
  dateISO: string;
  time: string;
  label: string;
  reason: string;
  score: number;
  feelsLike: number;
  verdict: 'good' | 'careful' | 'avoid';
}

export interface HeatSmartNudge {
  betterDate: string;
  betterTime: string;
  tempDiff: number;
  reason: string;
}

function toMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
}

function fromMinutes(mins: number): string {
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

/**
 * Scores every 30-minute slot for the next 7 days inside working hours,
 * factoring weather verdict, rain, UV, wind, daylight, heat break, client's usual window,
 * and back-to-back nearby bonus. Returns top 3 slots with plain-word reasons.
 */
export function findBestTimes(params: {
  client: Client | null;
  category: VehicleCategory;
  durationMinutes: number;
  weather: WeatherForecast | null;
  jobs: Job[];
  clients: Client[];
  estateMap: EstateMapConfig;
  streets: Street[];
  settings: Settings;
  daysAhead?: number;
}): SmartTimeSlot[] {
  const {
    client,
    category,
    durationMinutes,
    weather,
    jobs,
    clients,
    estateMap,
    streets,
    settings,
    daysAhead = 7,
  } = params;

  const todayISO = getTodayISO();
  const totalBlock =
    durationMinutes + settings.setup_minutes + settings.pack_down_minutes;
  const startMin = toMinutes(settings.day_start || '07:30');
  const endMin = toMinutes(settings.day_end || '17:00');
  const heatBreakStart = toMinutes(settings.heat_break_start || '11:00');
  const heatBreakEnd = toMinutes(settings.heat_break_end || '15:00');

  const candidates: SmartTimeSlot[] = [];

  for (let d = 0; d < daysAhead; d++) {
    const dateISO = addDaysToISO(todayISO, d);
    const dow = getDayOfWeekFromISO(dateISO);
    if (!settings.working_days.includes(dow)) continue;

    const daily = weather?.daily.find((x) => x.date === dateISO);
    const sunriseMin = daily ? toMinutes(daily.sunrise.slice(11, 16)) + 15 : 5 * 60 + 35;
    const sunsetMin = daily ? toMinutes(daily.sunset.slice(11, 16)) - 15 : 18 * 60 + 35;

    const dayJobs = jobs.filter(
      (j) =>
        j.scheduled_start.startsWith(dateISO) &&
        j.status !== 'cancelled' &&
        j.status !== 'rained_off' &&
        j.status !== 'no_show',
    );

    const earliest = Math.max(startMin, sunriseMin);
    const latest = Math.min(endMin, sunsetMin);

    for (let slotMin = earliest; slotMin + totalBlock <= latest; slotMin += 30) {
      const slotEnd = slotMin + totalBlock;
      const hhmm = fromMinutes(slotMin);

      // Avoid midday heat break window
      if (slotMin < heatBreakEnd && slotEnd > heatBreakStart) {
        continue;
      }

      // Avoid overlapping existing booked jobs
      const overlaps = dayJobs.some((j) => {
        const js = toMinutes(j.scheduled_start.slice(11, 16));
        const je =
          js + j.duration_minutes + settings.setup_minutes + settings.pack_down_minutes;
        return slotMin < je + settings.travel_buffer_minutes && slotEnd > js;
      });
      if (overlaps) continue;

      const hourStr = String(Math.floor(slotMin / 60)).padStart(2, '0');
      const hourPoint =
        weather?.hourly.find((h) => h.time === `${dateISO}T${hourStr}:00`) ??
        weather?.hourly[0] ??
        null;

      let score = 100;
      let verdict: 'good' | 'careful' | 'avoid' = 'good';
      let feelsLike = hourPoint?.apparent_temperature ?? 23;
      const reasons: string[] = [];

      if (hourPoint) {
        const evalH = evaluateHourWeather(hourPoint, settings, [], category);
        verdict = evalH.verdict;
        feelsLike = evalH.feelsLike;

        if (evalH.verdict === 'avoid') score -= 80;
        else if (evalH.verdict === 'careful') score -= 22;
        else score += 25;

        score -= Math.round(evalH.rainProb * 0.5);
        score -= Math.round(evalH.uv * 1.5);
        if (evalH.avoidCaravansAndBuses && (category === 'caravan' || category === 'micro_bus')) {
          score -= 35;
        }
        if (evalH.feelsLike <= 27 && evalH.verdict === 'good') {
          reasons.push(`Cooler (${evalH.feelsLike}°)`);
        }
      }

      // Usual client window bonus
      if (client?.preferred_day === dow) {
        score += 18;
        if (
          client.preferred_time_window &&
          Math.abs(toMinutes(client.preferred_time_window) - slotMin) <= 60
        ) {
          score += 18;
          reasons.unshift(`Usual ${DAY_LABELS[dow].full} slot`);
        }
      }

      // Back-to-back nearby bonus
      if (client) {
        for (const dj of dayJobs) {
          const otherClient = clients.find((c) => c.id === dj.client_id);
          if (!otherClient) continue;
          const { nearby, distance } = isClientNearby(
            client,
            otherClient,
            estateMap,
            streets,
            settings,
          );
          if (!nearby) continue;
          const js = toMinutes(dj.scheduled_start.slice(11, 16));
          const je =
            js +
            dj.duration_minutes +
            settings.setup_minutes +
            settings.pack_down_minutes +
            settings.travel_buffer_minutes;
          if (Math.abs(slotMin - je) <= 30 || Math.abs(slotEnd - js) <= 30) {
            score += 36;
            reasons.unshift(
              `Next to ${otherClient.preferred_name} at ${dj.scheduled_start.slice(11, 16)} · ${
                distance.walkMinutes
              } min walk`,
            );
            break;
          }
        }
      }

      // Slight preference for earlier days when scores are close
      score -= d * 2;

      const dayWord =
        d === 0 ? 'Today' : d === 1 ? 'Tomorrow' : DAY_LABELS[dow].short;
      const reason = reasons[0] ?? (slotMin < 10 * 60 ? 'Cooler morning slot' : 'Clear window');

      candidates.push({
        dateISO,
        time: hhmm,
        label: `${dayWord} ${hhmm}`,
        reason,
        score,
        feelsLike,
        verdict,
      });
    }
  }

  // Deduplicate to pick top 3 distinct days or standout slots
  const sorted = candidates.sort((a, b) => b.score - a.score);
  const picked: SmartTimeSlot[] = [];
  for (const c of sorted) {
    if (picked.length >= 3) break;
    const sameDayCount = picked.filter((p) => p.dateISO === c.dateISO).length;
    if (sameDayCount >= 1 && sorted.some((x) => !picked.some((p) => p.dateISO === x.dateISO))) {
      continue;
    }
    picked.push(c);
  }
  return picked.length > 0 ? picked : sorted.slice(0, 3);
}

/**
 * Heat-smart nudge: if chosen time is Careful or Avoid, suggests moving to cooler morning/evening slot.
 */
export function getHeatSmartNudge(params: {
  chosenDate: string;
  chosenTime: string;
  category: VehicleCategory;
  weather: WeatherForecast | null;
  settings: Settings;
}): HeatSmartNudge | null {
  const { chosenDate, chosenTime, category, weather, settings } = params;
  if (!weather || weather.hourly.length === 0) return null;

  const chosenHour = chosenTime.slice(0, 2);
  const chosenPt = weather.hourly.find((h) => h.time === `${chosenDate}T${chosenHour}:00`);
  if (!chosenPt) return null;

  const chosenEval = evaluateHourWeather(chosenPt, settings, [], category);
  if (chosenEval.verdict === 'good') return null;

  // Find cooler 'good' hour on the same day (or next morning)
  const sameDayHours = weather.hourly
    .filter((h) => h.time.startsWith(chosenDate))
    .map((h) => ({ point: h, eval: evaluateHourWeather(h, settings, [], category) }))
    .filter((x) => {
      const hr = x.eval.hour;
      const startH = parseInt(settings.day_start.slice(0, 2), 10) || 7;
      const endH = parseInt(settings.day_end.slice(0, 2), 10) || 17;
      return hr >= startH && hr <= endH && x.eval.verdict === 'good';
    })
    .sort((a, b) => a.eval.feelsLike - b.eval.feelsLike);

  const bestSameDay = sameDayHours[0];
  if (bestSameDay) {
    const tempDiff = Math.max(0, chosenEval.feelsLike - bestSameDay.eval.feelsLike);
    const betterTime =
      bestSameDay.eval.hour === 7 ? settings.day_start || '07:30' : `${String(bestSameDay.eval.hour).padStart(2, '0')}:00`;
    return {
      betterDate: chosenDate,
      betterTime,
      tempDiff,
      reason:
        tempDiff >= 2
          ? `Move to ${betterTime} and save ${tempDiff}°`
          : `Move to ${betterTime} for safer conditions`,
    };
  }

  // Try next morning
  const nextDate = addDaysToISO(chosenDate, 1);
  const nextMorning = weather.hourly.find((h) => h.time === `${nextDate}T07:00`);
  if (nextMorning) {
    const evalNext = evaluateHourWeather(nextMorning, settings, [], category);
    const tempDiff = Math.max(0, chosenEval.feelsLike - evalNext.feelsLike);
    if (evalNext.verdict === 'good') {
      const mTime = settings.day_start || '07:30';
      return {
        betterDate: nextDate,
        betterTime: mTime,
        tempDiff,
        reason:
          tempDiff >= 2
            ? `Move to ${formatFriendlyDate(nextDate)} ${mTime} and save ${tempDiff}°`
            : `Move to ${formatFriendlyDate(nextDate)} ${mTime}`,
      };
    }
  }

  return null;
}
