import type {
  AppDataState,
  Client,
  DailyHabitState,
  GoalLadderItem,
  HourlyWeatherPoint,
  Job,
  Vehicle,
  VehicleCategory,
  WeeklyReview,
} from '../types/domain';
import { addDaysToISO, formatZAR, getSAHourMinute, getTodayISO } from './format';
import { CATEGORY_LABELS, calculateHourlyRate } from './pricing';
import type { DayVerdictSummary } from './weatherAdvice';

export function getJobVehicleSummary(
  job: Pick<Job, 'vehicle_id' | 'category' | 'vehicles_in_booking'>,
  vehicles: Pick<Vehicle, 'id' | 'make' | 'model'>[],
): string {
  if (job.vehicles_in_booking && job.vehicles_in_booking.length > 1) {
    const names = job.vehicles_in_booking.map((v) => v.label || CATEGORY_LABELS[v.category]);
    const preview =
      names.length <= 2 ? names.join(', ') : `${names.slice(0, 2).join(', ')} +${names.length - 2}`;
    return `${job.vehicles_in_booking.length} cars (${preview})`;
  }
  const singleEntry = job.vehicles_in_booking?.[0];
  if (singleEntry?.label) return singleEntry.label;
  const veh = vehicles.find((v) => v.id === job.vehicle_id);
  if (veh) return `${veh.make} ${veh.model}`.trim();
  return CATEGORY_LABELS[job.category];
}

export function getMondayOfWeekISO(dateISO: string): string {
  const [y, m, d] = dateISO.split('-').map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, d || 1));
  const day = dt.getUTCDay(); // 0=Sun..6=Sat
  const diffToMon = day === 0 ? -6 : 1 - day;
  dt.setUTCDate(dt.getUTCDate() + diffToMon);
  return dt.toISOString().slice(0, 10);
}

export function getQuarterLabel(dateISO: string): string {
  const [y, m] = dateISO.split('-').map(Number);
  const q = Math.floor(((m || 1) - 1) / 3) + 1;
  return `Q${q} ${y}`;
}

export interface GoalWizardMetrics {
  takeHomeTarget: number;
  avgMonthlyExpenses: number;
  requiredRevenue: number;
  avgJobPrice: number;
  jobsNeededPerMonth: number;
  jobsNeededPerWeek: number;
  weeklyRevenueTarget: number;
  regularsNeeded: number;
  monthRevenue: number;
  monthDoneCount: number;
  expectedRevenueToDate: number;
  paceDelta: number; // + ahead, - behind
  paceStatus: 'on_pace' | 'ahead' | 'behind';
  todayLine: string;
}

export function calculateGoalWizard(state: AppDataState, todayISO = getTodayISO()): GoalWizardMetrics {
  const takeHomeTarget = Math.max(0, state.settings.monthly_take_home_target || 8000);
  const monthYM = todayISO.slice(0, 7);

  // Trailing average monthly expenses across months with recorded expenses
  const expByMonth = new Map<string, number>();
  for (const exp of state.expenses) {
    const ym = exp.date.slice(0, 7);
    expByMonth.set(ym, (expByMonth.get(ym) ?? 0) + (exp.amount || 0));
  }
  const expenseMonths = Array.from(expByMonth.values()).filter((v) => v > 0);
  const avgMonthlyExpenses =
    expenseMonths.length > 0
      ? Math.round(expenseMonths.reduce((a, b) => a + b, 0) / expenseMonths.length)
      : 0;

  const requiredRevenue = takeHomeTarget + avgMonthlyExpenses;

  const doneJobs = state.jobs.filter((j) => j.status === 'done');
  const recentDone = [...doneJobs]
    .sort((a, b) => b.scheduled_start.localeCompare(a.scheduled_start))
    .slice(0, 30);

  const avgJobPrice =
    recentDone.length > 0
      ? Math.round(
          recentDone.reduce((s, j) => s + (j.final_price || 0) + (j.tip || 0), 0) / recentDone.length,
        )
      : 240;

  const safeAvgPrice = Math.max(100, avgJobPrice);
  const jobsNeededPerMonth = Math.max(1, Math.ceil(requiredRevenue / safeAvgPrice));
  const jobsNeededPerWeek = Math.max(1, Math.ceil(jobsNeededPerMonth / 4.33));
  const weeklyRevenueTarget = Math.round(requiredRevenue / 4.33);
  // Assuming an average regular does ~3 washes per month (mix of weekly & fortnightly)
  const regularsNeeded = Math.max(1, Math.ceil(jobsNeededPerMonth / 3));

  const monthJobs = doneJobs.filter((j) => j.scheduled_start.startsWith(monthYM));
  const monthRevenue = monthJobs.reduce((s, j) => s + (j.final_price || 0) + (j.tip || 0), 0);

  const [y, m, d] = todayISO.split('-').map(Number);
  const daysInMonth = new Date(Date.UTC(y, m || 1, 0)).getUTCDate();
  const dayOfMonth = Math.max(1, d || 1);
  const expectedRevenueToDate = Math.round((requiredRevenue * dayOfMonth) / Math.max(28, daysInMonth));
  const paceDelta = monthRevenue - expectedRevenueToDate;
  const onPaceBand = Math.max(120, Math.round(requiredRevenue * 0.04));

  const paceStatus: GoalWizardMetrics['paceStatus'] =
    Math.abs(paceDelta) <= onPaceBand ? 'on_pace' : paceDelta > 0 ? 'ahead' : 'behind';

  const pacePhrase =
    paceStatus === 'on_pace'
      ? 'on pace'
      : paceStatus === 'ahead'
      ? `ahead by ${formatZAR(paceDelta)}`
      : `behind by ${formatZAR(Math.abs(paceDelta))}`;

  const todayLine = `${formatZAR(monthRevenue)} of ${formatZAR(requiredRevenue)} this month · ${pacePhrase}`;

  return {
    takeHomeTarget,
    avgMonthlyExpenses,
    requiredRevenue,
    avgJobPrice: safeAvgPrice,
    jobsNeededPerMonth,
    jobsNeededPerWeek,
    weeklyRevenueTarget,
    regularsNeeded,
    monthRevenue,
    monthDoneCount: monthJobs.length,
    expectedRevenueToDate,
    paceDelta,
    paceStatus,
    todayLine,
  };
}

export interface EvaluatedGoalItem {
  item: GoalLadderItem;
  currentValue: number;
  progress: number; // 0..1
  currentLabel: string;
  achieved: boolean;
}

export function evaluateGoalLadder(
  state: AppDataState,
  goalStats: GoalWizardMetrics,
): EvaluatedGoalItem[] {
  const standingRegulars = state.clients.filter(
    (c) => c.status !== 'lead' && (c.standing_slot !== 'none' || c.status === 'regular'),
  ).length;

  const doneJobs = state.jobs.filter((j) => j.status === 'done');
  const revByClient = new Map<string, number>();
  let totalRev = 0;
  for (const j of doneJobs) {
    const val = (j.final_price || 0) + (j.tip || 0);
    totalRev += val;
    revByClient.set(j.client_id, (revByClient.get(j.client_id) ?? 0) + val);
  }
  const sortedShares = Array.from(revByClient.values()).sort((a, b) => b - a);
  const top3Rev = sortedShares.slice(0, 3).reduce((s, v) => s + v, 0);
  const top3ConcentrationPct = totalRev > 0 ? Math.round((top3Rev / totalRev) * 100) : 0;

  const activeClients = state.clients.filter((c) => c.status !== 'lead');
  const referralClients = activeClients.filter(
    (c) => c.source === 'referral' || Boolean(c.referred_by),
  ).length;
  const referralSharePct =
    activeClients.length > 0 ? Math.round((referralClients / activeClients.length) * 100) : 0;

  const paidOnDay = doneJobs.filter(
    (j) => j.payment_status === 'paid' && j.paid_date === j.scheduled_start.slice(0, 10),
  ).length;
  const paidOnCompletionPct =
    doneJobs.length > 0 ? Math.round((paidOnDay / doneJobs.length) * 100) : 100;

  const soloMonthRevenue = doneJobs
    .filter((j) => !j.helper_present && j.scheduled_start.startsWith(getTodayISO().slice(0, 7)))
    .reduce((s, j) => s + (j.final_price || 0) + (j.tip || 0), 0);
  const soloNetMonth = Math.max(0, soloMonthRevenue - goalStats.avgMonthlyExpenses);

  return state.settings.goal_ladder.map((item) => {
    let currentValue = item.current_override ?? 0;
    let progress = 0;
    let currentLabel = '';
    let achieved = false;

    switch (item.metric_key) {
      case 'standing_regulars':
        currentValue = standingRegulars;
        progress = Math.min(1, currentValue / Math.max(1, item.target_value));
        currentLabel = `${currentValue} of ${item.target_value}`;
        achieved = currentValue >= item.target_value;
        break;
      case 'top3_concentration_max':
        currentValue = top3ConcentrationPct;
        achieved = totalRev === 0 || currentValue <= item.target_value;
        progress =
          totalRev === 0
            ? 0
            : currentValue <= item.target_value
            ? 1
            : Math.max(0.1, Math.min(0.95, item.target_value / Math.max(1, currentValue)));
        currentLabel = totalRev > 0 ? `${currentValue}% (goal ≤ ${item.target_value}%)` : 'No washes yet';
        break;
      case 'referral_share_pct':
        currentValue = referralSharePct;
        progress = Math.min(1, currentValue / Math.max(1, item.target_value));
        currentLabel = `${currentValue}% of ${item.target_value}%`;
        achieved = currentValue >= item.target_value;
        break;
      case 'paid_on_completion_pct':
        currentValue = paidOnCompletionPct;
        progress = Math.min(1, currentValue / Math.max(1, item.target_value));
        currentLabel = `${currentValue}% of ${item.target_value}%`;
        achieved = doneJobs.length > 0 && currentValue >= item.target_value;
        break;
      case 'solo_take_home_target': {
        const tgt = item.target_value || goalStats.takeHomeTarget;
        currentValue = soloNetMonth;
        progress = Math.min(1, currentValue / Math.max(1, tgt));
        currentLabel = `${formatZAR(currentValue)} of ${formatZAR(tgt)}`;
        achieved = currentValue >= tgt;
        break;
      }
      default:
        currentValue = item.current_override ?? 0;
        progress = Math.min(1, currentValue / Math.max(1, item.target_value));
        currentLabel = `${currentValue} / ${item.target_value} ${item.unit}`.trim();
        achieved = currentValue >= item.target_value;
    }

    return { item, currentValue, progress, currentLabel, achieved };
  });
}

export const RAIN_ADMIN_TASKS = [
  { id: 'rain_overdue', label: 'Review and send polite payment reminders' },
  { id: 'rain_outreach', label: 'Send 3 warm outreach or week-4 follow-up texts' },
  { id: 'rain_gear', label: 'Restock soap, dry cloths & prep tomorrow’s kit' },
];

export interface DailyRingsSummary {
  date: string;
  habit: DailyHabitState;
  isHotDay: boolean;
  isRainDay: boolean;
  rainModeActive: boolean;
  mvdActive: boolean;
  work: {
    progress: number;
    closed: boolean;
    summary: string;
    remaining: string[];
  };
  growth: {
    progress: number;
    closed: boolean;
    summary: string;
    outreachDone: boolean;
    followupDone: boolean;
    photoOrPostDone: boolean;
    remaining: string[];
  };
  care: {
    progress: number;
    closed: boolean;
    autoClosedCool: boolean;
    summary: string;
    remaining: string[];
  };
}

export function getDefaultDailyHabit(dateISO: string): DailyHabitState {
  return {
    date: dateISO,
    care_water_plan: false,
    care_hat_sunscreen: false,
    care_break_taken: false,
    growth_photo_or_post: false,
    growth_outreach_done: false,
    growth_followup_done: false,
    mvd_active: false,
    rain_mode_active: false,
    rain_admin_done: [],
  };
}

export function computeDailyRings(
  state: AppDataState,
  dayVerdict: DayVerdictSummary | null,
  currentHour: HourlyWeatherPoint | null,
  todayISO = getTodayISO(),
): DailyRingsSummary {
  const stored = state.settings.daily_habits?.[todayISO];
  const habit: DailyHabitState = {
    ...getDefaultDailyHabit(todayISO),
    ...(stored ?? {}),
  };

  const todayAllJobs = state.jobs.filter((j) => j.scheduled_start.startsWith(todayISO));
  const activeTodayJobs = todayAllJobs.filter(
    (j) => j.status !== 'cancelled' && j.status !== 'rained_off' && j.status !== 'no_show',
  );
  const hasRainedOffToday = todayAllJobs.some((j) => j.status === 'rained_off');
  const isRainDay =
    hasRainedOffToday ||
    dayVerdict?.tone === 'red' && (dayVerdict.headline.toLowerCase().includes('rain') || dayVerdict.headline.toLowerCase().includes('storm')) ||
    (currentHour?.precipitation_probability ?? 0) >= state.settings.weather_thresholds.rain_likely_pct;

  const rainModeActive = habit.rain_mode_active;

  // WORK RING (blue): jobs logged and invoiced same day (or Rain-day admin tasks)
  let workProgress = 0;
  let workSummary = '';
  const workRemaining: string[] = [];
  if (rainModeActive) {
    const doneTasks = habit.rain_admin_done.length;
    workProgress = Math.min(1, doneTasks / RAIN_ADMIN_TASKS.length);
    workSummary = `${doneTasks} of ${RAIN_ADMIN_TASKS.length} rain-day admin tasks`;
    for (const t of RAIN_ADMIN_TASKS) {
      if (!habit.rain_admin_done.includes(t.id)) workRemaining.push(t.label);
    }
  } else if (activeTodayJobs.length === 0) {
    workProgress = 0;
    workSummary = 'No washes logged today';
    workRemaining.push('Book or log a wash, or switch on Rain-day mode / Rest day');
  } else {
    let points = 0;
    const totalPoints = activeTodayJobs.length * 2;
    for (const j of activeTodayJobs) {
      if (j.status === 'done') {
        points += 1;
        if (j.receipt_number || j.payment_status === 'paid') {
          points += 1;
        } else {
          workRemaining.push('Invoice / log payment on completed wash');
        }
      } else {
        workRemaining.push(`Complete ${j.scheduled_start.slice(11, 16)} wash & invoice same day`);
      }
    }
    workProgress = Math.min(1, points / totalPoints);
    const doneCount = activeTodayJobs.filter((j) => j.status === 'done').length;
    workSummary = `${doneCount} of ${activeTodayJobs.length} washes logged & invoiced`;
  }

  // GROWTH RING (green): 1 outreach text + 1 follow-up + 1 photo or post (or MVD with 1 text)
  const outreachLogsToday = state.leads.reduce(
    (sum, l) => sum + l.sends.filter((s) => s.date === todayISO && !s.is_followup).length,
    0,
  );
  const followupLogsToday =
    state.leads.reduce(
      (sum, l) => sum + l.sends.filter((s) => s.date === todayISO && s.is_followup).length,
      0,
    ) + state.message_logs.filter((m) => m.date.startsWith(todayISO)).length;

  const photosToday =
    activeTodayJobs.reduce((s, j) => s + (j.photos_after?.length ?? 0), 0) +
    state.before_after_pairs.filter((p) => p.created_date === todayISO).length;

  const outreachDone = Boolean(habit.growth_outreach_done || outreachLogsToday > 0);
  const followupDone = Boolean(habit.growth_followup_done || followupLogsToday > 0);
  const photoOrPostDone = Boolean(habit.growth_photo_or_post || photosToday > 0);

  let growthProgress = 0;
  let growthSummary = '';
  const growthRemaining: string[] = [];

  if (habit.mvd_active) {
    growthProgress = outreachDone || followupDone ? 1 : 0;
    growthSummary =
      growthProgress === 1
        ? 'Minimum viable day closed with 1 text'
        : 'Send 1 outreach text to close Minimum viable day';
    if (growthProgress < 1) growthRemaining.push('Send 1 outreach text');
  } else {
    const doneCount = [outreachDone, followupDone, photoOrPostDone].filter(Boolean).length;
    growthProgress = doneCount / 3;
    growthSummary = `${doneCount} of 3 growth habits`;
    if (!outreachDone) growthRemaining.push('1 outreach text');
    if (!followupDone) growthRemaining.push('1 follow-up message');
    if (!photoOrPostDone) growthRemaining.push('1 after-photo or status post');
  }

  // CARE RING (orange): closes automatically on cool days; needs hydration plan on hot days
  const hotThreshold = state.settings.weather_thresholds.warm_max_c || 31;
  const isHotDay = Boolean(
    dayVerdict?.isHeatAdvisory ||
      (currentHour && currentHour.apparent_temperature >= hotThreshold),
  );

  let careProgress = 1;
  let careSummary = 'Cool day · closed automatically';
  const careRemaining: string[] = [];
  let autoClosedCool = !isHotDay;

  if (isHotDay) {
    autoClosedCool = false;
    const checks = [
      { ok: habit.care_water_plan, label: 'Hydration / water plan followed' },
      { ok: habit.care_hat_sunscreen, label: 'Hat & SPF sunscreen ticked' },
      { ok: habit.care_break_taken, label: 'Shade/cool break taken' },
    ];
    const doneCare = checks.filter((c) => c.ok).length;
    careProgress = doneCare / 3;
    careSummary = `${doneCare} of 3 heat-care checks`;
    for (const c of checks) {
      if (!c.ok) careRemaining.push(c.label);
    }
  }

  return {
    date: todayISO,
    habit,
    isHotDay,
    isRainDay,
    rainModeActive,
    mvdActive: habit.mvd_active,
    work: {
      progress: workProgress,
      closed: workProgress >= 1,
      summary: workSummary,
      remaining: workRemaining,
    },
    growth: {
      progress: growthProgress,
      closed: growthProgress >= 1,
      summary: growthSummary,
      outreachDone,
      followupDone,
      photoOrPostDone,
      remaining: growthRemaining,
    },
    care: {
      progress: careProgress,
      closed: careProgress >= 1,
      autoClosedCool,
      summary: careSummary,
      remaining: careRemaining,
    },
  };
}

export interface StreakMetric {
  key: 'jobs_logged' | 'same_day_invoice' | 'outreach' | 'weeks_on_target';
  label: string;
  current: number;
  longest: number;
  unit: string;
}

export interface StreaksSummary {
  items: StreakMetric[];
  restDaysThisWeek: string[];
  restTokensUsed: number;
  restTokensRemaining: number;
  todayIsRestDay: boolean;
  todayIsRainedOff: boolean;
}

/**
 * Rain cancellations and up to 2 declared rest days per Mon-Sun week NEVER break a streak.
 */
export function getValidRestDatesSet(restDayDates: string[]): Set<string> {
  const byWeek = new Map<string, string[]>();
  for (const d of Array.from(new Set(restDayDates)).sort()) {
    const wk = getMondayOfWeekISO(d);
    const list = byWeek.get(wk) ?? [];
    if (list.length < 2) {
      list.push(d);
      byWeek.set(wk, list);
    }
  }
  const set = new Set<string>();
  for (const list of byWeek.values()) {
    for (const d of list) set.add(d);
  }
  return set;
}

function computeRunLengths(
  daysAsc: string[],
  evaluateDay: (dateISO: string) => 'pass' | 'protected' | 'break',
): { current: number; longest: number } {
  let current = 0;
  let longest = 0;
  for (const d of daysAsc) {
    const res = evaluateDay(d);
    if (res === 'pass') {
      current += 1;
      if (current > longest) longest = current;
    } else if (res === 'protected') {
      // Skipped cleanly without incrementing or breaking
      continue;
    } else {
      current = 0;
    }
  }
  return { current, longest };
}

export function computeStreaksWithRestTokens(
  state: AppDataState,
  goalStats: GoalWizardMetrics,
  todayISO = getTodayISO(),
): StreaksSummary {
  const validRestSet = getValidRestDatesSet(state.settings.rest_day_dates ?? []);
  const thisMonday = getMondayOfWeekISO(todayISO);
  const restDaysThisWeek = Array.from(validRestSet)
    .filter((d) => getMondayOfWeekISO(d) === thisMonday)
    .sort();

  const windowDays = 60;
  const daysAsc: string[] = [];
  for (let i = windowDays - 1; i >= 0; i--) {
    daysAsc.push(addDaysToISO(todayISO, -i));
  }

  const jobsByDay = new Map<string, Job[]>();
  for (const j of state.jobs) {
    const d = j.scheduled_start.slice(0, 10);
    const arr = jobsByDay.get(d) ?? [];
    arr.push(j);
    jobsByDay.set(d, arr);
  }

  const outreachDays = new Set<string>();
  for (const lead of state.leads) {
    for (const s of lead.sends) outreachDays.add(s.date);
  }
  for (const msg of state.message_logs) {
    outreachDays.add(msg.date.slice(0, 10));
  }
  for (const [d, h] of Object.entries(state.settings.daily_habits ?? {})) {
    if (h.growth_outreach_done || h.growth_followup_done) outreachDays.add(d);
  }

  const isDayProtected = (d: string): boolean => {
    if (validRestSet.has(d)) return true;
    const dayJobs = jobsByDay.get(d) ?? [];
    const active = dayJobs.filter(
      (j) => j.status !== 'cancelled' && j.status !== 'no_show' && j.status !== 'rained_off',
    );
    const rained = dayJobs.some((j) => j.status === 'rained_off');
    if (rained && active.length === 0) return true;
    if (state.settings.daily_habits?.[d]?.rain_mode_active && active.length === 0) return true;
    return false;
  };

  // 1. All jobs logged
  const loggedStreak = computeRunLengths(daysAsc, (d) => {
    if (isDayProtected(d)) return 'protected';
    const dayJobs = (jobsByDay.get(d) ?? []).filter(
      (j) => j.status !== 'cancelled' && j.status !== 'no_show' && j.status !== 'rained_off',
    );
    if (dayJobs.length === 0) {
      // No jobs scheduled that day: don't punish non-working days
      return 'protected';
    }
    // Today's scheduled future jobs shouldn't break streak mid-day
    if (d === todayISO) {
      return dayJobs.some((j) => j.status === 'done') ? 'pass' : 'protected';
    }
    const allDone = dayJobs.every((j) => j.status === 'done');
    return allDone ? 'pass' : 'break';
  });

  // 2. Same-day invoicing
  const invoiceStreak = computeRunLengths(daysAsc, (d) => {
    if (isDayProtected(d)) return 'protected';
    const doneDay = (jobsByDay.get(d) ?? []).filter((j) => j.status === 'done');
    if (doneDay.length === 0) return 'protected';
    const allInvoiced = doneDay.every(
      (j) => Boolean(j.receipt_number) || j.paid_date === d || j.payment_status === 'paid',
    );
    return allInvoiced ? 'pass' : 'break';
  });

  // 3. Outreach
  const outreachStreak = computeRunLengths(daysAsc, (d) => {
    if (outreachDays.has(d)) return 'pass';
    if (isDayProtected(d)) return 'protected';
    if (d === todayISO) return 'protected';
    // Only break if there was prior outreach activity inside the window
    const anyPriorOutreach = daysAsc.some((x) => x < d && outreachDays.has(x));
    return anyPriorOutreach ? 'break' : 'protected';
  });

  // 4. Weeks on target (last 12 Mon-Sun weeks)
  let weeksCurrent = 0;
  let weeksLongest = 0;
  const weekStarts: string[] = [];
  for (let w = 11; w >= 0; w--) {
    weekStarts.push(addDaysToISO(thisMonday, -w * 7));
  }
  for (const ws of weekStarts) {
    const we = addDaysToISO(ws, 6);
    const weekJobs = state.jobs.filter(
      (j) => j.status === 'done' && j.scheduled_start.slice(0, 10) >= ws && j.scheduled_start.slice(0, 10) <= we,
    );
    const rev = weekJobs.reduce((s, j) => s + (j.final_price || 0) + (j.tip || 0), 0);
    // Reduce effective target proportionally for rest/rain days in that week
    let protectedDays = 0;
    for (let i = 0; i < 7; i++) {
      if (isDayProtected(addDaysToISO(ws, i))) protectedDays += 1;
    }
    const factor = Math.max(0.5, (6 - Math.min(2, protectedDays)) / 6);
    const adjTarget = Math.round(goalStats.weeklyRevenueTarget * factor);
    if (rev >= adjTarget && adjTarget > 0) {
      weeksCurrent += 1;
      if (weeksCurrent > weeksLongest) weeksLongest = weeksCurrent;
    } else if (ws === thisMonday) {
      // Current week still in progress
      continue;
    } else {
      weeksCurrent = 0;
    }
  }

  const todayRained = (jobsByDay.get(todayISO) ?? []).some((j) => j.status === 'rained_off');

  return {
    items: [
      {
        key: 'jobs_logged',
        label: 'All jobs logged',
        current: loggedStreak.current,
        longest: loggedStreak.longest,
        unit: 'd',
      },
      {
        key: 'same_day_invoice',
        label: 'Same-day invoicing',
        current: invoiceStreak.current,
        longest: invoiceStreak.longest,
        unit: 'd',
      },
      {
        key: 'outreach',
        label: 'Outreach',
        current: outreachStreak.current,
        longest: outreachStreak.longest,
        unit: 'd',
      },
      {
        key: 'weeks_on_target',
        label: 'Weeks on target',
        current: weeksCurrent,
        longest: weeksLongest,
        unit: 'wk',
      },
    ],
    restDaysThisWeek,
    restTokensUsed: restDaysThisWeek.length,
    restTokensRemaining: Math.max(0, 2 - restDaysThisWeek.length),
    todayIsRestDay: validRestSet.has(todayISO),
    todayIsRainedOff: todayRained,
  };
}

export interface BadgeDef {
  id: string;
  title: string;
  subtitle: string;
  iconKey:
    | 'jobs'
    | 'day_1k'
    | 'month_10k'
    | 'regulars'
    | 'street'
    | 'overdue'
    | 'early'
    | 'heat'
    | 'referral'
    | 'photo';
  unlocked: boolean;
  progressText: string;
}

export interface XPSummary {
  totalXP: number;
  levelName: string;
  levelIndex: number;
  nextLevelName: string | null;
  xpToNextLevel: number;
  levelProgress: number;
  badges: BadgeDef[];
}

const LEVELS = [
  { name: 'Rookie', minXP: 0 },
  { name: 'Sudsmaster', minXP: 250 },
  { name: 'Driveway Pro', minXP: 700 },
  { name: 'Estate Favourite', minXP: 1500 },
  { name: 'Local Legend', minXP: 3000 },
];

export function computeXPAndBadges(state: AppDataState, todayISO = getTodayISO()): XPSummary {
  const doneJobs = state.jobs.filter((j) => j.status === 'done');
  const invoicedSameDay = doneJobs.filter(
    (j) => Boolean(j.receipt_number) || j.paid_date === j.scheduled_start.slice(0, 10),
  ).length;
  const paidOnCompletion = doneJobs.filter(
    (j) => j.payment_status === 'paid' && j.paid_date === j.scheduled_start.slice(0, 10),
  ).length;
  const outreachTexts =
    state.leads.reduce((s, l) => s + l.sends.length, 0) + state.message_logs.length;
  const reviewsCount = state.weekly_reviews.length;
  const regularsCount = state.clients.filter(
    (c) => c.status !== 'lead' && (c.status === 'regular' || c.standing_slot !== 'none'),
  ).length;
  const referralsConverted = state.referrals.filter(
    (r) => r.status === 'credited' || r.status === 'capped' || r.status === 'booked',
  ).length;
  const fiveStarsCount = doneJobs.filter((j) => j.rating === 5).length;
  const hotPlansCount = Object.values(state.settings.daily_habits ?? {}).filter(
    (h) => h.care_water_plan && h.care_hat_sunscreen && h.care_break_taken,
  ).length;

  const totalXP =
    doneJobs.length * 10 +
    invoicedSameDay * 5 +
    paidOnCompletion * 5 +
    outreachTexts * 2 +
    reviewsCount * 25 +
    regularsCount * 50 +
    referralsConverted * 40 +
    fiveStarsCount * 10 +
    hotPlansCount * 5;

  let levelIdx = 0;
  for (let i = 0; i < LEVELS.length; i++) {
    if (totalXP >= LEVELS[i].minXP) levelIdx = i;
  }
  const currentLvl = LEVELS[levelIdx];
  const nextLvl = LEVELS[levelIdx + 1] ?? null;
  const levelProgress = nextLvl
    ? Math.min(1, (totalXP - currentLvl.minXP) / Math.max(1, nextLvl.minXP - currentLvl.minXP))
    : 1;
  const xpToNextLevel = nextLvl ? Math.max(0, nextLvl.minXP - totalXP) : 0;

  // Badge calculations
  const revByDay = new Map<string, number>();
  const revByMonth = new Map<string, number>();
  for (const j of doneJobs) {
    const d = j.scheduled_start.slice(0, 10);
    const m = j.scheduled_start.slice(0, 7);
    const val = (j.final_price || 0) + (j.tip || 0);
    revByDay.set(d, (revByDay.get(d) ?? 0) + val);
    revByMonth.set(m, (revByMonth.get(m) ?? 0) + val);
  }
  const maxDayRev = Math.max(0, ...revByDay.values());
  const maxMonthRev = Math.max(0, ...revByMonth.values());

  const streetClientCounts = new Map<string, number>();
  for (const c of state.clients) {
    if (c.status === 'lead') continue;
    const key = c.street_id || c.street;
    if (key) streetClientCounts.set(key, (streetClientCounts.get(key) ?? 0) + 1);
  }
  const maxStreetClients = Math.max(0, ...streetClientCounts.values());

  const earlyJobs = doneJobs.filter((j) => {
    const hhmm = j.scheduled_start.slice(11, 16);
    return hhmm > '' && hhmm < '08:00';
  }).length;

  const afterPhotosTotal =
    doneJobs.reduce((s, j) => s + (j.photos_after?.length ?? 0), 0) +
    state.before_after_pairs.length;

  const recent30Cutoff = addDaysToISO(todayISO, -30);
  const hasJobsLast30 = doneJobs.some((j) => j.scheduled_start.slice(0, 10) >= recent30Cutoff);
  const anyOverdueOlderThan1d = state.jobs.some(
    (j) =>
      j.status === 'done' &&
      j.payment_status !== 'paid' &&
      j.payment_status !== 'waived' &&
      j.scheduled_start.slice(0, 10) < todayISO,
  );
  const oldestDoneDate =
    doneJobs.length > 0
      ? [...doneJobs].sort((a, b) => a.scheduled_start.localeCompare(b.scheduled_start))[0]
          .scheduled_start.slice(0, 10)
      : todayISO;
  const zeroOverdue30 =
    hasJobsLast30 && !anyOverdueOlderThan1d && oldestDoneDate <= recent30Cutoff;

  const badges: BadgeDef[] = [
    {
      id: 'badge_first_10',
      title: 'First 10 jobs',
      subtitle: 'Complete 10 washes',
      iconKey: 'jobs',
      unlocked: doneJobs.length >= 10,
      progressText: `${Math.min(10, doneJobs.length)}/10`,
    },
    {
      id: 'badge_r1000_day',
      title: 'R1,000 day',
      subtitle: 'Earn R1,000 in one day',
      iconKey: 'day_1k',
      unlocked: maxDayRev >= 1000,
      progressText: `${formatZAR(Math.min(1000, maxDayRev))}`,
    },
    {
      id: 'badge_r10k_month',
      title: 'R10k month',
      subtitle: 'Reach R10,000 in a month',
      iconKey: 'month_10k',
      unlocked: maxMonthRev >= 10000,
      progressText: `${formatZAR(Math.min(10000, maxMonthRev))}`,
    },
    {
      id: 'badge_5_regulars',
      title: '5 regulars',
      subtitle: 'Hold 5 standing regulars',
      iconKey: 'regulars',
      unlocked: regularsCount >= 5,
      progressText: `${Math.min(5, regularsCount)}/5`,
    },
    {
      id: 'badge_street_takeover',
      title: 'Street Takeover',
      subtitle: '3 clients on one street',
      iconKey: 'street',
      unlocked: maxStreetClients >= 3,
      progressText: `${Math.min(3, maxStreetClients)}/3`,
    },
    {
      id: 'badge_zero_overdue_30',
      title: 'Zero overdue 30d',
      subtitle: '30 days with no overdue balances',
      iconKey: 'overdue',
      unlocked: zeroOverdue30,
      progressText: zeroOverdue30 ? 'Done' : anyOverdueOlderThan1d ? 'Overdue' : 'In progress',
    },
    {
      id: 'badge_early_bird_10',
      title: 'Early Bird x10',
      subtitle: '10 washes started before 08:00',
      iconKey: 'early',
      unlocked: earlyJobs >= 10,
      progressText: `${Math.min(10, earlyJobs)}/10`,
    },
    {
      id: 'badge_heatproof',
      title: 'Heatproof',
      subtitle: '10 hot-day care plans followed',
      iconKey: 'heat',
      unlocked: hotPlansCount >= 10,
      progressText: `${Math.min(10, hotPlansCount)}/10`,
    },
    {
      id: 'badge_referral_magnet',
      title: 'Referral Magnet',
      subtitle: '3 referrals converted',
      iconKey: 'referral',
      unlocked: referralsConverted >= 3,
      progressText: `${Math.min(3, referralsConverted)}/3`,
    },
    {
      id: 'badge_photo_pro',
      title: 'Photo Pro',
      subtitle: '20 after-photos saved',
      iconKey: 'photo',
      unlocked: afterPhotosTotal >= 20,
      progressText: `${Math.min(20, afterPhotosTotal)}/20`,
    },
  ];

  return {
    totalXP,
    levelName: currentLvl.name,
    levelIndex: levelIdx + 1,
    nextLevelName: nextLvl?.name ?? null,
    xpToNextLevel,
    levelProgress,
    badges,
  };
}

export interface TriggeredRuleBanner {
  id: string;
  key: string;
  title: string;
  detail: string;
  actionLabel: string;
  tone: 'blue' | 'orange' | 'green';
}

export function evaluateIfThenRules(
  state: AppDataState,
  goalStats: GoalWizardMetrics,
  dayVerdict: DayVerdictSummary | null,
  currentHour: HourlyWeatherPoint | null,
  todayISO = getTodayISO(),
  saHour = getSAHourMinute().hour,
): TriggeredRuleBanner[] {
  const banners: TriggeredRuleBanner[] = [];
  const rules = state.settings.if_then_rules ?? [];
  const rings = computeDailyRings(state, dayVerdict, currentHour, todayISO);
  const doneJobs = state.jobs.filter((j) => j.status === 'done');

  const isRuleOn = (key: string) => rules.find((r) => r.key === key && r.enabled);

  // 1. Rain day → admin tasks
  const rainRule = isRuleOn('rain_day_admin');
  if (rainRule && rings.isRainDay) {
    banners.push({
      id: rainRule.id,
      key: rainRule.key,
      title: 'Rain-day plan',
      detail: rainRule.action_label,
      actionLabel: rings.rainModeActive ? 'Open admin tasks' : 'Switch to Rain-day mode',
      tone: 'blue',
    });
  }

  // 2. Thursday & revenue < 60% of weekly target
  const thuRule = isRuleOn('thursday_under_60');
  if (thuRule) {
    const dow = new Date(`${todayISO}T12:00:00Z`).getUTCDay(); // 4=Thu, 5=Fri, 6=Sat
    if (dow >= 4 && dow <= 6) {
      const monday = getMondayOfWeekISO(todayISO);
      const weekRev = doneJobs
        .filter((j) => j.scheduled_start.slice(0, 10) >= monday && j.scheduled_start.slice(0, 10) <= todayISO)
        .reduce((s, j) => s + (j.final_price || 0) + (j.tip || 0), 0);
      if (goalStats.weeklyRevenueTarget > 0 && weekRev < goalStats.weeklyRevenueTarget * 0.6) {
        banners.push({
          id: thuRule.id,
          key: thuRule.key,
          title: 'Double outreach',
          detail: `${formatZAR(weekRev)} of ${formatZAR(goalStats.weeklyRevenueTarget)} weekly target so far — double today’s outreach texts.`,
          actionLabel: 'Open outreach queue',
          tone: 'orange',
        });
      }
    }
  }

  // 3. Overdue payments exceed threshold
  const overdueRule = isRuleOn('overdue_ladder');
  if (overdueRule) {
    const threshold = overdueRule.threshold_amount ?? 400;
    const overdueTotal = doneJobs
      .filter((j) => j.payment_status === 'unpaid' && j.scheduled_start.slice(0, 10) < todayISO)
      .reduce((s, j) => s + Math.max(0, j.final_price - (j.paid_amount ?? 0)), 0);
    if (overdueTotal > threshold) {
      banners.push({
        id: overdueRule.id,
        key: overdueRule.key,
        title: 'Queue reminder ladder',
        detail: `${formatZAR(overdueTotal)} overdue (threshold ${formatZAR(threshold)}) — send gentle reminders.`,
        actionLabel: 'Open overdue',
        tone: 'orange',
      });
    }
  }

  // 4. One client > 40% of revenue
  const concRule = isRuleOn('single_client_40');
  if (concRule && doneJobs.length >= 3) {
    const byClient = new Map<string, number>();
    let sum = 0;
    for (const j of doneJobs) {
      const val = (j.final_price || 0) + (j.tip || 0);
      sum += val;
      byClient.set(j.client_id, (byClient.get(j.client_id) ?? 0) + val);
    }
    const maxShare = sum > 0 ? Math.max(...byClient.values()) / sum : 0;
    if (maxShare > 0.4) {
      banners.push({
        id: concRule.id,
        key: concRule.key,
        title: 'Acquisition priority',
        detail: `One client is ${Math.round(maxShare * 100)}% of revenue — prioritise adding 2 new stands this week.`,
        actionLabel: 'Open Growth',
        tone: 'green',
      });
    }
  }

  // 5. No outreach text in 3 days
  const outreachRule = isRuleOn('no_outreach_3d');
  if (outreachRule) {
    const dMinus1 = addDaysToISO(todayISO, -1);
    const dMinus2 = addDaysToISO(todayISO, -2);
    const hasRecentLeadSend = state.leads.some((l) =>
      l.sends.some((s) => s.date === todayISO || s.date === dMinus1 || s.date === dMinus2),
    );
    const hasRecentMsgLog = state.message_logs.some(
      (m) => m.date.slice(0, 10) >= dMinus2,
    );
    if (!hasRecentLeadSend && !hasRecentMsgLog && !rings.growth.outreachDone) {
      banners.push({
        id: outreachRule.id,
        key: outreachRule.key,
        title: 'Quick outreach nudge',
        detail: 'No outreach text sent in the last 3 days — one short text keeps the pipeline warm.',
        actionLabel: 'Open Growth queue',
        tone: 'green',
      });
    }
  }

  // 6. Heat advisory active at/after 09:00
  const heatRule = isRuleOn('heat_hydration_9am');
  if (heatRule && rings.isHotDay && saHour >= 9 && !rings.care.closed) {
    banners.push({
      id: heatRule.id,
      key: heatRule.key,
      title: '09:00 Hydration check',
      detail: `${dayVerdict?.hydrationBottles ?? 3} water bottles, hat, sunscreen & shade breaks.`,
      actionLabel: 'Check Care ring',
      tone: 'orange',
    });
  }

  return banners;
}

export interface WeeklyComparisonData {
  weekStart: string;
  weekEnd: string;
  prevWeekStart: string;
  prevWeekEnd: string;
  revenue: number;
  prevRevenue: number;
  jobsCount: number;
  prevJobsCount: number;
  rPerHour: number;
  prevRPerHour: number;
  newClients: number;
  prevNewClients: number;
  paidPct: number;
  prevPaidPct: number;
  streaksSnapshot: {
    jobs_logged: number;
    same_day_invoice: number;
    outreach: number;
    weeks_on_target: number;
  };
}

export function computeWeeklyComparison(
  state: AppDataState,
  streaks: StreaksSummary,
  todayISO = getTodayISO(),
): WeeklyComparisonData {
  const weekStart = getMondayOfWeekISO(todayISO);
  const weekEnd = addDaysToISO(weekStart, 6);
  const prevWeekStart = addDaysToISO(weekStart, -7);
  const prevWeekEnd = addDaysToISO(weekStart, -1);

  const summarizeRange = (start: string, end: string) => {
    const jobs = state.jobs.filter((j) => {
      const d = j.scheduled_start.slice(0, 10);
      return j.status === 'done' && d >= start && d <= end;
    });
    const revenue = jobs.reduce((s, j) => s + (j.final_price || 0) + (j.tip || 0), 0);
    const mins = jobs.reduce((s, j) => s + Math.max(15, j.duration_minutes || 60), 0);
    const rPerHour = mins > 0 ? calculateHourlyRate(revenue, mins) : 0;
    const paidCount = jobs.filter(
      (j) => j.payment_status === 'paid' && j.paid_date === j.scheduled_start.slice(0, 10),
    ).length;
    const paidPct = jobs.length > 0 ? Math.round((paidCount / jobs.length) * 100) : 100;
    const newClients = state.clients.filter(
      (c) => c.status !== 'lead' && c.joined_date >= start && c.joined_date <= end,
    ).length;

    return { revenue, jobsCount: jobs.length, rPerHour, newClients, paidPct };
  };

  const curr = summarizeRange(weekStart, weekEnd);
  const prev = summarizeRange(prevWeekStart, prevWeekEnd);

  const getStreak = (key: string) => streaks.items.find((s) => s.key === key)?.current ?? 0;

  return {
    weekStart,
    weekEnd,
    prevWeekStart,
    prevWeekEnd,
    revenue: curr.revenue,
    prevRevenue: prev.revenue,
    jobsCount: curr.jobsCount,
    prevJobsCount: prev.jobsCount,
    rPerHour: curr.rPerHour,
    prevRPerHour: prev.rPerHour,
    newClients: curr.newClients,
    prevNewClients: prev.newClients,
    paidPct: curr.paidPct,
    prevPaidPct: prev.paidPct,
    streaksSnapshot: {
      jobs_logged: getStreak('jobs_logged'),
      same_day_invoice: getStreak('same_day_invoice'),
      outreach: getStreak('outreach'),
      weeks_on_target: getStreak('weeks_on_target'),
    },
  };
}

/**
 * Scrubs any accidental client names or phone numbers so Partner Summaries stay strictly totals-only.
 */
export function scrubPrivacyText(text: string, clients: Pick<Client, 'full_name' | 'preferred_name' | 'phone'>[]): string {
  let clean = text;
  // Mask SA phone numbers (+27... or 07x/08x...)
  clean = clean.replace(/(?:\+?27|0)[\s-]?\d{2}[\s-]?\d{3}[\s-]?\d{4}/g, '[redacted]');
  for (const c of clients) {
    const names = [c.full_name, c.preferred_name].filter((n) => n && n.trim().length >= 3);
    for (const n of names) {
      const escaped = n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      clean = clean.replace(new RegExp(`\\b${escaped}\\b`, 'gi'), 'a client');
    }
  }
  return clean.trim();
}

export interface PartnerSummaryPayload {
  businessName: string;
  weekLabel: string;
  revenue: number;
  weeklyTarget: number;
  jobsCount: number;
  streaks: {
    jobs_logged: number;
    same_day_invoice: number;
    outreach: number;
    weeks_on_target: number;
  };
  commitments: string[];
  lastWeekScore: number | null;
  generatedDate: string;
}

export function buildPartnerSummaryPayload(
  state: AppDataState,
  goalStats: GoalWizardMetrics,
  streaks: StreaksSummary,
  weeklyComp: WeeklyComparisonData,
): PartnerSummaryPayload {
  const latestReview: WeeklyReview | null =
    [...state.weekly_reviews].sort((a, b) => b.week_start.localeCompare(a.week_start))[0] ?? null;

  const rawCommitments =
    state.settings.weekly_commitments?.items?.filter((x) => x.trim().length > 0).slice(0, 3) ?? [];

  const scrubbedCommitments = rawCommitments.map((c) => scrubPrivacyText(c, state.clients));

  return {
    businessName: state.settings.business_name,
    weekLabel: `${weeklyComp.weekStart} to ${weeklyComp.weekEnd}`,
    revenue: weeklyComp.revenue,
    weeklyTarget: goalStats.weeklyRevenueTarget,
    jobsCount: weeklyComp.jobsCount,
    streaks: weeklyComp.streaksSnapshot,
    commitments: scrubbedCommitments,
    lastWeekScore: latestReview?.energy_score ?? null,
    generatedDate: getTodayISO(),
  };
}

export function encodePartnerSummaryToken(payload: PartnerSummaryPayload): string {
  const json = JSON.stringify(payload);
  const bytes = new TextEncoder().encode(json);
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function decodePartnerSummaryToken(token: string): PartnerSummaryPayload | null {
  try {
    const b64 = token.replace(/-/g, '+').replace(/_/g, '/');
    const pad = b64 + '==='.slice((b64.length + 3) % 4);
    const bin = atob(pad);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const json = new TextDecoder().decode(bytes);
    const parsed = JSON.parse(json) as PartnerSummaryPayload;
    if (!parsed || typeof parsed.revenue !== 'number') return null;
    return parsed;
  } catch {
    return null;
  }
}

export function formatPartnerSummaryEmailText(payload: PartnerSummaryPayload): string {
  const lines = [
    `${payload.businessName} — Weekly Accountability Summary`,
    `Week: ${payload.weekLabel} (totals only — no client names or phone numbers)`,
    '',
    `Revenue: ${formatZAR(payload.revenue)} (weekly target ${formatZAR(payload.weeklyTarget)})`,
    `Washes completed: ${payload.jobsCount}`,
    `Streaks: All jobs logged ${payload.streaks.jobs_logged}d · Same-day invoicing ${payload.streaks.same_day_invoice}d · Outreach ${payload.streaks.outreach}d · Weeks on target ${payload.streaks.weeks_on_target}wk`,
    `Last week’s energy score: ${payload.lastWeekScore !== null ? `${payload.lastWeekScore}/5` : 'Not logged yet'}`,
    '',
    'Three commitments for next week:',
    ...(payload.commitments.length > 0
      ? payload.commitments.map((c, idx) => `${idx + 1}. ${c}`)
      : ['1. (No commitments set yet)']),
  ];
  return lines.join('\n');
}

export interface StaffWeeklyScore {
  jobsCount: number;
  checklistPct: number;
  photosPct: number;
  onTimePct: number;
  overallPct: number;
}

export function computeStaffWeeklyScore(
  state: AppDataState,
  todayISO = getTodayISO(),
): StaffWeeklyScore {
  const weekStart = getMondayOfWeekISO(todayISO);
  const weekJobs = state.jobs.filter(
    (j) =>
      j.status === 'done' &&
      j.scheduled_start.slice(0, 10) >= weekStart &&
      j.scheduled_start.slice(0, 10) <= todayISO,
  );
  if (weekJobs.length === 0) {
    return { jobsCount: 0, checklistPct: 100, photosPct: 100, onTimePct: 100, overallPct: 100 };
  }

  let checklistItemsDone = 0;
  let photoCount = 0;
  let onTimeCount = 0;

  for (const j of weekJobs) {
    const c = j.checklist;
    const checksDone =
      (c?.before_photo ? 1 : 0) + (c?.tap_and_shade ? 1 : 0) + (c?.existing_marks ? 1 : 0);
    checklistItemsDone += checksDone / 3;

    if ((j.photos_before?.length ?? 0) > 0 || (j.photos_after?.length ?? 0) > 0 || c?.before_photo) {
      photoCount += 1;
    }

    if (j.actual_start) {
      const schedDt = new Date(j.scheduled_start);
      const actDt = new Date(j.actual_start);
      const diffMins = (actDt.getTime() - schedDt.getTime()) / 60000;
      if (!Number.isFinite(diffMins) || diffMins <= 15) onTimeCount += 1;
    } else {
      onTimeCount += 1;
    }
  }

  const checklistPct = Math.round((checklistItemsDone / weekJobs.length) * 100);
  const photosPct = Math.round((photoCount / weekJobs.length) * 100);
  const onTimePct = Math.round((onTimeCount / weekJobs.length) * 100);
  const overallPct = Math.round((checklistPct + photosPct + onTimePct) / 3);

  return {
    jobsCount: weekJobs.length,
    checklistPct,
    photosPct,
    onTimePct,
    overallPct,
  };
}

export interface WinFeedItem {
  id: string;
  date: string;
  kind: 'win' | 'rating' | 'testimonial' | 'badge';
  title: string;
  detail: string;
}

export function computeWinsFeed(state: AppDataState, xp: XPSummary): WinFeedItem[] {
  const items: WinFeedItem[] = [];

  for (const w of state.manual_wins) {
    items.push({
      id: `mw_${w.id}`,
      date: w.date,
      kind: 'win',
      title: 'Personal win',
      detail: w.text,
    });
  }

  for (const r of state.weekly_reviews) {
    for (const [idx, w] of r.wins.entries()) {
      if (w.trim()) {
        items.push({
          id: `wr_${r.id}_${idx}`,
          date: r.week_end,
          kind: 'win',
          title: `Week win (${r.week_start})`,
          detail: w.trim(),
        });
      }
    }
  }

  for (const j of state.jobs) {
    if (j.status === 'done' && j.rating === 5) {
      const cl = state.clients.find((c) => c.id === j.client_id);
      const tags = (j.feedback_tags ?? []).join(' · ');
      items.push({
        id: `rat_${j.id}`,
        date: j.scheduled_start.slice(0, 10),
        kind: 'rating',
        title: `5-star rating${cl ? ` from ${cl.preferred_name}` : ''}`,
        detail: tags || getJobVehicleSummary(j, state.vehicles),
      });
    }
  }

  for (const t of state.testimonials) {
    const cl = state.clients.find((c) => c.id === t.client_id);
    items.push({
      id: `test_${t.id}`,
      date: t.created_date,
      kind: 'testimonial',
      title: `Testimonial${cl ? ` · ${cl.preferred_name}` : ''}`,
      detail: `“${t.quote}”`,
    });
  }

  for (const b of xp.badges) {
    if (b.unlocked) {
      items.push({
        id: `bdg_${b.id}`,
        date: getTodayISO(),
        kind: 'badge',
        title: `Milestone: ${b.title}`,
        detail: b.subtitle,
      });
    }
  }

  return items.sort((a, b) => b.date.localeCompare(a.date)).slice(0, 40);
}

export interface YearInReviewSummary {
  year: string;
  totalWashes: number;
  totalHours: number;
  busiestDay: { date: string; count: number; revenue: number } | null;
  bestStreet: { name: string; count: number } | null;
  longestStreakDays: number;
  favouriteVehicle: { label: string; count: number } | null;
  bestDayRevenue: number;
  bestMonthRevenue: number;
}

export function computeYearInReview(
  state: AppDataState,
  streaks: StreaksSummary,
  todayISO = getTodayISO(),
): YearInReviewSummary {
  const year = todayISO.slice(0, 4);
  const yearJobs = state.jobs.filter(
    (j) => j.status === 'done' && j.scheduled_start.startsWith(year),
  );
  const pool = yearJobs.length > 0 ? yearJobs : state.jobs.filter((j) => j.status === 'done');

  const totalWashes = pool.length;
  const totalMinutes = pool.reduce((s, j) => s + (j.duration_minutes || 60), 0);
  const totalHours = Math.round((totalMinutes / 60) * 10) / 10;

  const byDay = new Map<string, { count: number; revenue: number }>();
  const byMonth = new Map<string, number>();
  const byStreet = new Map<string, number>();
  const byVehicle = new Map<string, number>();

  for (const j of pool) {
    const d = j.scheduled_start.slice(0, 10);
    const m = j.scheduled_start.slice(0, 7);
    const rev = (j.final_price || 0) + (j.tip || 0);
    const curD = byDay.get(d) ?? { count: 0, revenue: 0 };
    curD.count += 1;
    curD.revenue += rev;
    byDay.set(d, curD);
    byMonth.set(m, (byMonth.get(m) ?? 0) + rev);

    const cl = state.clients.find((c) => c.id === j.client_id);
    if (cl?.street) byStreet.set(cl.street, (byStreet.get(cl.street) ?? 0) + 1);

    const veh = state.vehicles.find((v) => v.id === j.vehicle_id);
    const vLabel = veh ? `${veh.make} ${veh.model}` : CATEGORY_LABELS[j.category];
    byVehicle.set(vLabel, (byVehicle.get(vLabel) ?? 0) + 1);
  }

  let busiestDay: YearInReviewSummary['busiestDay'] = null;
  let bestDayRevenue = 0;
  for (const [date, info] of byDay.entries()) {
    if (info.revenue > bestDayRevenue) bestDayRevenue = info.revenue;
    if (!busiestDay || info.count > busiestDay.count || (info.count === busiestDay.count && info.revenue > busiestDay.revenue)) {
      busiestDay = { date, count: info.count, revenue: info.revenue };
    }
  }

  let bestStreet: YearInReviewSummary['bestStreet'] = null;
  for (const [name, count] of byStreet.entries()) {
    if (!bestStreet || count > bestStreet.count) bestStreet = { name, count };
  }

  let favouriteVehicle: YearInReviewSummary['favouriteVehicle'] = null;
  for (const [label, count] of byVehicle.entries()) {
    if (!favouriteVehicle || count > favouriteVehicle.count) favouriteVehicle = { label, count };
  }

  const bestMonthRevenue = Math.max(0, ...byMonth.values());
  const longestStreakDays = Math.max(
    0,
    ...streaks.items.filter((i) => i.unit === 'd').map((i) => i.longest),
  );

  return {
    year: yearJobs.length > 0 ? year : 'All time',
    totalWashes,
    totalHours,
    busiestDay,
    bestStreet,
    longestStreakDays,
    favouriteVehicle,
    bestDayRevenue,
    bestMonthRevenue,
  };
}

export function computeQuarterlyPriceMetrics(state: AppDataState, todayISO = getTodayISO()): {
  rateByCategory: Partial<Record<VehicleCategory, number>>;
  churnPct: number;
  referralCount: number;
} {
  const doneJobs = state.jobs.filter((j) => j.status === 'done');
  const byCat: Partial<Record<VehicleCategory, { rev: number; mins: number }>> = {};
  for (const j of doneJobs) {
    const cur = byCat[j.category] ?? { rev: 0, mins: 0 };
    cur.rev += (j.final_price || 0) + (j.tip || 0);
    cur.mins += Math.max(15, j.duration_minutes || 60);
    byCat[j.category] = cur;
  }
  const rateByCategory: Partial<Record<VehicleCategory, number>> = {};
  for (const [cat, stats] of Object.entries(byCat) as [VehicleCategory, { rev: number; mins: number }][]) {
    if (stats.mins > 0) rateByCategory[cat] = calculateHourlyRate(stats.rev, stats.mins);
  }

  const clients = state.clients.filter((c) => c.status !== 'lead');
  const churned = clients.filter((c) => c.status === 'lapsed' || c.status === 'at_risk').length;
  const churnPct = clients.length > 0 ? Math.round((churned / clients.length) * 100) : 0;

  const quarterStartMonth = Math.floor((parseInt(todayISO.slice(5, 7), 10) - 1) / 3) * 3 + 1;
  const quarterStart = `${todayISO.slice(0, 4)}-${String(quarterStartMonth).padStart(2, '0')}-01`;
  const referralCount = state.referrals.filter(
    (r) => r.created_date >= quarterStart && (r.status === 'credited' || r.status === 'capped' || r.status === 'booked'),
  ).length;

  return { rateByCategory, churnPct, referralCount };
}
