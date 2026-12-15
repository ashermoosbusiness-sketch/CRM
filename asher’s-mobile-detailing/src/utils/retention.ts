import type {
  Client,
  Job,
  Settings,
  Vehicle,
  WeatherForecast,
} from '../types/domain';
import { calculateVehicleDirtScore, type DirtForecast } from './dirt';
import {
  addDaysToISO,
  DAY_LABELS,
  getDayOfWeekFromISO,
} from './format';

export function daysBetweenISO(fromISO: string, toISO: string): number {
  const a = new Date(`${fromISO.slice(0, 10)}T12:00:00Z`).getTime();
  const b = new Date(`${toISO.slice(0, 10)}T12:00:00Z`).getTime();
  if (!Number.isFinite(a) || !Number.isFinite(b)) return 0;
  return Math.round((b - a) / 86400000);
}

export function getStandingSlotFrequencyDays(slot: Client['standing_slot']): number | null {
  if (slot === 'weekly') return 7;
  if (slot === 'fortnightly') return 14;
  if (slot === 'monthly') return 30;
  return null;
}

export function getEffectiveIntervalDays(client: Client, settings: Settings): number {
  const slotDays = getStandingSlotFrequencyDays(client.standing_slot);
  if (slotDays) {
    return client.average_interval_days && client.average_interval_days > 0
      ? client.average_interval_days
      : slotDays;
  }
  if (client.average_interval_days && client.average_interval_days > 0) {
    return client.average_interval_days;
  }
  return settings.once_off_due_days || 22;
}

export interface ClientDueInfo {
  nextDueDate: string;
  daysSinceLastWash: number | null;
  overdueDays: number;
  isDue: boolean;
  isDueThisWeek: boolean;
  isOnceOffNudge: boolean;
  hasUpcomingBooking: boolean;
  dirt: DirtForecast;
  rankScore: number;
}

export function computeClientDueStatus(
  client: Client,
  vehicle: Vehicle | null,
  weather: WeatherForecast | null,
  jobs: Job[],
  settings: Settings,
  todayISO: string,
): ClientDueInfo {
  const dirt = calculateVehicleDirtScore(vehicle, client, weather, todayISO);
  const hasUpcomingBooking = jobs.some(
    (j) =>
      j.client_id === client.id &&
      (j.status === 'scheduled' || j.status === 'in_progress') &&
      j.scheduled_start.slice(0, 10) >= todayISO,
  );

  const interval = getEffectiveIntervalDays(client, settings);
  const daysSinceLastWash = client.last_wash_date
    ? Math.max(0, daysBetweenISO(client.last_wash_date, todayISO))
    : null;

  let nextDueDate: string;
  if (client.last_wash_date) {
    nextDueDate = addDaysToISO(client.last_wash_date, interval);
  } else {
    // New client with no wash yet: standing slot starts today, once-off starts after once_off_due_days from join
    nextDueDate =
      client.standing_slot !== 'none'
        ? todayISO
        : addDaysToISO(client.joined_date || todayISO, settings.once_off_due_days || 22);
  }

  const overdueDays = daysBetweenISO(nextDueDate, todayISO);
  const isDue =
    !client.standing_slot_paused &&
    !hasUpcomingBooking &&
    client.status !== 'lead' &&
    overdueDays >= 0;

  const isDueThisWeek =
    !client.standing_slot_paused &&
    client.status !== 'lead' &&
    nextDueDate <= addDaysToISO(todayISO, 7);

  const isOnceOffNudge =
    client.standing_slot === 'none' &&
    client.status !== 'lead' &&
    daysSinceLastWash !== null &&
    daysSinceLastWash >= (settings.once_off_due_days || 22) &&
    !hasUpcomingBooking;

  const rankScore = Math.max(0, overdueDays) * 4 + dirt.score;

  return {
    nextDueDate,
    daysSinceLastWash,
    overdueDays,
    isDue,
    isDueThisWeek,
    isOnceOffNudge,
    hasUpcomingBooking,
    dirt,
    rankScore,
  };
}

export interface ChurnRiskResult {
  atRisk: boolean;
  isLapsed: boolean;
  reasons: string[];
  primaryReason: string | null;
}

export function evaluateChurnRisk(
  client: Client,
  jobs: Job[],
  settings: Settings,
  todayISO: string,
): ChurnRiskResult {
  const completedJobs = jobs
    .filter((j) => j.client_id === client.id && j.status === 'done')
    .sort((a, b) => a.scheduled_start.localeCompare(b.scheduled_start));

  const lastJob = completedJobs[completedJobs.length - 1] ?? null;
  const daysSinceLastWash = client.last_wash_date
    ? Math.max(0, daysBetweenISO(client.last_wash_date, todayISO))
    : null;

  const isLapsed =
    client.status === 'lapsed' ||
    (daysSinceLastWash !== null && daysSinceLastWash >= 60);

  const isRegular = client.standing_slot !== 'none' || client.total_washes >= 2 || client.status === 'regular';
  const reasons: string[] = [];

  if (isRegular && daysSinceLastWash !== null) {
    const slotDays = getStandingSlotFrequencyDays(client.standing_slot);
    const effective = slotDays ?? client.average_interval_days ?? settings.once_off_due_days ?? 22;
    if (daysSinceLastWash > effective * 1.5) {
      reasons.push(`${daysSinceLastWash} d since wash (> 1.5× ${effective} d interval)`);
    }
  }

  if (lastJob && lastJob.rating !== null && lastJob.rating <= 3) {
    reasons.push(`Last wash rated ${lastJob.rating}/5`);
  }

  if (completedJobs.length >= 2) {
    const lastTwo = completedJobs.slice(-2);
    const bothLate = lastTwo.every((j) => {
      const washDay = j.scheduled_start.slice(0, 10);
      if (j.payment_status === 'unpaid') {
        return daysBetweenISO(washDay, todayISO) > 2;
      }
      if (j.paid_date) {
        return daysBetweenISO(washDay, j.paid_date) > 2;
      }
      return false;
    });
    if (bothLate) {
      reasons.push('Paid late on last 2 washes');
    }
  }

  const atRisk = reasons.length > 0 || client.status === 'at_risk';

  return {
    atRisk,
    isLapsed,
    reasons,
    primaryReason: reasons[0] ?? (client.status === 'at_risk' ? 'Flagged at risk' : null),
  };
}

export interface RelationshipHealth {
  tone: 'green' | 'orange' | 'red';
  label: 'Healthy' | 'Needs attention' | 'At risk';
  reason: string;
  factors: {
    recency: 'good' | 'warn' | 'bad';
    frequency: 'good' | 'warn' | 'bad';
    payment: 'good' | 'warn' | 'bad';
    rating: 'good' | 'warn' | 'bad';
  };
}

export function evaluateRelationshipHealth(
  client: Client,
  jobs: Job[],
  settings: Settings,
  todayISO: string,
): RelationshipHealth {
  const churn = evaluateChurnRisk(client, jobs, settings, todayISO);
  const completedJobs = jobs
    .filter((j) => j.client_id === client.id && j.status === 'done')
    .sort((a, b) => a.scheduled_start.localeCompare(b.scheduled_start));

  const lastJob = completedJobs[completedJobs.length - 1] ?? null;
  const daysSince = client.last_wash_date ? daysBetweenISO(client.last_wash_date, todayISO) : null;
  const interval = getEffectiveIntervalDays(client, settings);

  const recency: 'good' | 'warn' | 'bad' =
    daysSince === null
      ? 'warn'
      : daysSince >= 60 || daysSince > interval * 1.5
      ? 'bad'
      : daysSince > interval
      ? 'warn'
      : 'good';

  const frequency: 'good' | 'warn' | 'bad' =
    client.standing_slot !== 'none' || client.total_washes >= 3
      ? 'good'
      : client.total_washes >= 1
      ? 'warn'
      : 'bad';

  const unpaidOld = completedJobs.some(
    (j) => j.payment_status === 'unpaid' && daysBetweenISO(j.scheduled_start.slice(0, 10), todayISO) > 2,
  );
  const payment: 'good' | 'warn' | 'bad' = unpaidOld
    ? 'bad'
    : churn.reasons.some((r) => r.includes('Paid late'))
    ? 'warn'
    : 'good';

  const rating: 'good' | 'warn' | 'bad' =
    lastJob?.rating !== null && lastJob?.rating !== undefined
      ? lastJob.rating <= 3
        ? 'bad'
        : lastJob.rating === 4
        ? 'warn'
        : 'good'
      : 'good';

  if (churn.isLapsed || rating === 'bad' || (recency === 'bad' && payment === 'bad')) {
    return {
      tone: 'red',
      label: 'At risk',
      reason: churn.isLapsed
        ? `${daysSince ?? 60}+ days without a wash`
        : churn.primaryReason ?? 'Needs quick personal check-in',
      factors: { recency, frequency, payment, rating },
    };
  }

  if (churn.atRisk || recency === 'warn' || payment === 'warn') {
    return {
      tone: 'orange',
      label: 'Needs attention',
      reason:
        churn.primaryReason ??
        (recency === 'warn' ? 'Overdue for their next wash' : 'Keep slot consistent'),
      factors: { recency, frequency, payment, rating },
    };
  }

  return {
    tone: 'green',
    label: 'Healthy',
    reason:
      client.standing_slot !== 'none'
        ? `On track (${client.standing_slot} slot, pays on time)`
        : 'Recent wash, good standing',
    factors: { recency, frequency, payment, rating },
  };
}

export function isHolidayOrAwayDate(
  dateISO: string,
  settings: Settings,
  client?: Client | null,
): { blocked: boolean; reason: string | null } {
  const day = dateISO.slice(0, 10);
  if (settings.public_holidays.includes(day)) {
    return { blocked: true, reason: 'Public holiday' };
  }
  const school = settings.school_holidays.find((sh) => day >= sh.start && day <= sh.end);
  if (school) {
    return { blocked: true, reason: school.label || 'School holiday' };
  }
  if (settings.owner_away_dates.includes(day)) {
    return { blocked: true, reason: 'Owner away' };
  }
  if (client?.standing_slot_skip_dates?.includes(day)) {
    return { blocked: true, reason: 'Client skipped date' };
  }
  return { blocked: false, reason: null };
}

export interface GeneratedSlotDate {
  dateISO: string;
  time: string;
  status: 'ready' | 'booked' | 'skipped';
  skipReason?: string;
}

export function generateStandingSlotDates(
  client: Client,
  settings: Settings,
  jobs: Job[],
  todayISO: string,
  weeksAhead = 8,
): GeneratedSlotDate[] {
  if (client.standing_slot === 'none') return [];

  const targetDay = client.preferred_day ?? 'sat';
  const time = client.preferred_time_window || settings.day_start || '08:00';
  const stepDays =
    client.standing_slot === 'weekly'
      ? 7
      : client.standing_slot === 'fortnightly'
      ? 14
      : 28;

  // Find first occurrence of targetDay >= todayISO
  let cursor = todayISO;
  for (let i = 0; i < 7; i++) {
    const candidate = addDaysToISO(todayISO, i);
    if (getDayOfWeekFromISO(candidate) === targetDay) {
      cursor = candidate;
      break;
    }
  }

  // If fortnightly & client had a wash within last 7 days, align 14 days from last wash's weekday
  if (stepDays === 14 && client.last_wash_date) {
    const since = daysBetweenISO(client.last_wash_date, cursor);
    if (since > 0 && since < 11) {
      cursor = addDaysToISO(cursor, 7);
    }
  }

  const endISO = addDaysToISO(todayISO, weeksAhead * 7);
  const results: GeneratedSlotDate[] = [];

  while (cursor <= endISO) {
    const holidayCheck = isHolidayOrAwayDate(cursor, settings, client);
    const alreadyBooked = jobs.some(
      (j) =>
        j.client_id === client.id &&
        j.scheduled_start.startsWith(cursor) &&
        j.status !== 'cancelled' &&
        j.status !== 'rained_off' &&
        j.status !== 'no_show',
    );

    if (alreadyBooked) {
      results.push({ dateISO: cursor, time, status: 'booked' });
    } else if (holidayCheck.blocked) {
      results.push({
        dateISO: cursor,
        time,
        status: 'skipped',
        skipReason: holidayCheck.reason ?? 'Holiday',
      });
    } else {
      results.push({ dateISO: cursor, time, status: 'ready' });
    }

    cursor = addDaysToISO(cursor, stepDays);
  }

  return results;
}

export function canAskReferral(
  client: Client,
  todayISO: string,
): { allowed: boolean; daysAgo: number | null; daysLeft: number; explanation: string } {
  const asks = client.referral_asks ?? [];
  if (asks.length === 0) {
    return { allowed: true, daysAgo: null, daysLeft: 0, explanation: '' };
  }
  const latest = [...asks].sort((a, b) => b.date.localeCompare(a.date))[0];
  const daysAgo = Math.max(0, daysBetweenISO(latest.date, todayISO));
  if (daysAgo < 30) {
    const daysLeft = 30 - daysAgo;
    return {
      allowed: false,
      daysAgo,
      daysLeft,
      explanation: `Already asked ${daysAgo} ${daysAgo === 1 ? 'day' : 'days'} ago — wait ${daysLeft} more ${daysLeft === 1 ? 'day' : 'days'} before asking again.`,
    };
  }
  return { allowed: true, daysAgo, daysLeft: 0, explanation: '' };
}

export interface ClientMilestone {
  tag: string;
  title: string;
  subtitle: string;
  suggestedTemplateKey: 'review_request' | 'thank_you';
}

export function getClientMilestones(
  client: Client,
  jobs: Job[],
  settings: Settings,
  todayISO: string,
): ClientMilestone[] {
  const sent = new Set(client.milestone_sent_tags ?? []);
  const results: ClientMilestone[] = [];
  const completed = jobs.filter((j) => j.client_id === client.id && j.status === 'done');
  const latestRated = [...completed].reverse().find((j) => j.rating !== null);

  if (client.total_washes >= 3 && !sent.has('wash_3')) {
    if (!latestRated || (latestRated.rating ?? 5) >= 4) {
      results.push({
        tag: 'wash_3',
        title: '3rd wash reached',
        subtitle: 'Great moment to ask for a short quote or review.',
        suggestedTemplateKey: 'review_request',
      });
    }
  }

  if (client.total_washes >= 5 && !sent.has('wash_5')) {
    results.push({
      tag: 'wash_5',
      title: '5th wash milestone',
      subtitle: 'Send a warm thank-you note.',
      suggestedTemplateKey: 'thank_you',
    });
  }

  if (client.total_washes > 0 && client.total_washes % 10 === 0 && !sent.has(`wash_${client.total_washes}`)) {
    results.push({
      tag: `wash_${client.total_washes}`,
      title: `${client.total_washes}th wash — Stamp card full`,
      subtitle: `Surprise with: ${settings.stamp_10_reward}.`,
      suggestedTemplateKey: 'thank_you',
    });
  }

  if (client.joined_date) {
    const joinedDays = daysBetweenISO(client.joined_date, todayISO);
    if (joinedDays >= 175 && !sent.has('anniv_6m')) {
      results.push({
        tag: 'anniv_6m',
        title: '6-month anniversary',
        subtitle: 'Joined 6 months ago — send a thank-you.',
        suggestedTemplateKey: 'thank_you',
      });
    }
  }

  if (client.birthday) {
    const bMonthDay = client.birthday.length >= 10 ? client.birthday.slice(5, 10) : client.birthday.slice(0, 5);
    const year = todayISO.slice(0, 4);
    const bThisYear = `${year}-${bMonthDay}`;
    const diff = daysBetweenISO(todayISO, bThisYear);
    if (diff >= -1 && diff <= 5 && !sent.has(`bday_${year}`)) {
      results.push({
        tag: `bday_${year}`,
        title: 'Birthday this week',
        subtitle: `Birthday on ${bMonthDay} — send a warm note.`,
        suggestedTemplateKey: 'thank_you',
      });
    }
  }

  return results;
}

export interface HouseholdGroup {
  key: string;
  label: string;
  clients: Client[];
  vehicles: Vehicle[];
  needsSecondCarNudge: boolean;
}

export function findHouseholds(
  clients: Client[],
  vehicles: Vehicle[],
): HouseholdGroup[] {
  const buckets = new Map<string, Client[]>();

  for (const c of clients) {
    const key = c.household_id
      ? `hh_${c.household_id}`
      : c.street_id && c.stand_number.trim()
      ? `stand_${c.street_id}_${c.stand_number.trim().toLowerCase()}`
      : `solo_${c.id}`;
    const arr = buckets.get(key) ?? [];
    arr.push(c);
    buckets.set(key, arr);
  }

  const groups: HouseholdGroup[] = [];
  for (const [key, members] of buckets.entries()) {
    const memberIds = new Set(members.map((m) => m.id));
    const hhVehicles = vehicles.filter((v) => memberIds.has(v.client_id));
    if (members.length < 2 && hhVehicles.length < 2) continue;

    const activeCount = members.filter((m) => m.standing_slot !== 'none' || m.total_washes >= 2).length;
    const needsSecondCarNudge = hhVehicles.length >= 2 && activeCount <= 1;
    const first = members[0];
    groups.push({
      key,
      label: `${first.street}${first.stand_number ? ` #${first.stand_number}` : ''}`,
      clients: members,
      vehicles: hhVehicles,
      needsSecondCarNudge,
    });
  }

  return groups;
}

export interface DuplicatePair {
  primary: Client;
  duplicate: Client;
  reason: string;
}

export function detectDuplicateClients(clients: Client[]): DuplicatePair[] {
  const pairs: DuplicatePair[] = [];
  const seen = new Set<string>();

  const normPhone = (p: string) => p.replace(/[^0-9]/g, '').slice(-9);
  const normName = (n: string) => n.trim().toLowerCase().replace(/\s+/g, ' ');

  for (let i = 0; i < clients.length; i++) {
    for (let j = i + 1; j < clients.length; j++) {
      const a = clients[i];
      const b = clients[j];
      const pairKey = `${a.id}:${b.id}`;
      if (seen.has(pairKey)) continue;

      const pa = normPhone(a.phone);
      const pb = normPhone(b.phone);
      const na = normName(a.full_name);
      const nb = normName(b.full_name);

      if (pa.length >= 7 && pa === pb) {
        seen.add(pairKey);
        pairs.push({ primary: a, duplicate: b, reason: 'Same phone number' });
      } else if (na.length >= 4 && na === nb) {
        seen.add(pairKey);
        pairs.push({ primary: a, duplicate: b, reason: 'Same name' });
      }
    }
  }

  return pairs;
}

export function fillMessageTemplate(
  template: string,
  vars: {
    first_name?: string;
    vehicle?: string;
    day?: string;
    time?: string;
    price?: string;
    amount?: string;
    date?: string;
    link?: string;
    eta?: string;
    delay?: string;
    old_time?: string;
    suggested_time?: string;
  },
): string {
  const first = vars.first_name ?? 'there';
  const map: Record<string, string> = {
    first_name: first,
    name: first,
    vehicle: vars.vehicle ?? 'your car',
    day: vars.day ?? DAY_LABELS.sat.full,
    time: vars.time ?? '08:00',
    price: vars.price ?? 'R200',
    amount: vars.amount ?? vars.price ?? 'R200',
    date: vars.date ?? 'your recent wash',
    link: vars.link ?? '',
    eta: vars.eta ?? 'soon',
    delay: vars.delay ?? '15',
    old_time: vars.old_time ?? '',
    suggested_time: vars.suggested_time ?? 'an earlier slot',
  };

  return Object.entries(map).reduce(
    (acc, [k, v]) => acc.replaceAll(`{${k}}`, v),
    template,
  );
}
