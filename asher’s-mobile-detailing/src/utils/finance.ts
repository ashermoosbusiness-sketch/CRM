import type {
  Client,
  EquipmentWishlistItem,
  Expense,
  ExpenseCategory,
  Helper,
  Job,
  MoneyBucketsConfig,
  Payment,
  PriceCard,
  PriceChangeLog,
  Settings,
  SupplyItem,
  VehicleCategory,
} from '../types/domain';
import { addDaysToISO, buildCSV, formatZAR } from './format';
import { CATEGORY_LABELS, CATEGORY_ORDER, getPriceForCategory } from './pricing';
import { daysBetweenISO, fillMessageTemplate } from './retention';

export const EXPENSE_CATEGORY_LABELS: Record<ExpenseCategory, string> = {
  soap_chemicals: 'Soap and chemicals',
  cloths_tools: 'Cloths and tools',
  equipment: 'Equipment',
  fuel_transport: 'Fuel and transport',
  marketing_printing: 'Marketing and printing',
  helper_pay: 'Helper pay',
  phone_data: 'Phone and data',
  other: 'Other',
};

export const EXPENSE_CATEGORIES: ExpenseCategory[] = [
  'soap_chemicals',
  'cloths_tools',
  'equipment',
  'fuel_transport',
  'marketing_printing',
  'helper_pay',
  'phone_data',
  'other',
];

export type AgeingBucketKey = '0_7' | '8_14' | '15_plus';

export function getCompletedRevenueJobs(jobs: Job[]): Job[] {
  return jobs.filter((j) => j.status === 'done');
}

export function getJobPaidAmount(job: Job, payments: Payment[]): number {
  if (job.payment_status === 'paid') {
    return job.final_price;
  }
  if (job.payment_status === 'waived') {
    return 0;
  }
  if (typeof job.paid_amount === 'number' && job.paid_amount > 0) {
    return Math.min(job.final_price, job.paid_amount);
  }
  const sum = payments
    .filter((p) => p.job_id === job.id)
    .reduce((s, p) => s + (p.amount || 0), 0);
  return Math.min(job.final_price, Math.max(0, sum));
}

export function getJobAmountOwed(job: Job, payments: Payment[]): number {
  if (job.status !== 'done' || job.payment_status === 'paid' || job.payment_status === 'waived') {
    return 0;
  }
  return Math.max(0, job.final_price - getJobPaidAmount(job, payments));
}

export function getJobDaysUnpaid(job: Job, todayISO: string): number {
  const jobDay = job.scheduled_start.slice(0, 10);
  return Math.max(0, daysBetweenISO(jobDay, todayISO));
}

export function getAgeingBucket(daysUnpaid: number): AgeingBucketKey {
  if (daysUnpaid <= 7) return '0_7';
  if (daysUnpaid <= 14) return '8_14';
  return '15_plus';
}

export interface ReminderStepInfo {
  step: 1 | 4 | 8 | 15;
  label: string;
  templateKey: 'reminder_day_1' | 'reminder_day_4' | 'reminder_day_8' | 'reminder_day_15';
  messageText: string;
  daysUnpaid: number;
  remindersSentCount: number;
  dueNowByCadence: boolean;
  shouldSuggestCutoff: boolean;
}

export function getReminderStepInfo(
  job: Job,
  client: Client | undefined,
  vehicleLabel: string,
  owedAmount: number,
  settings: Settings,
  todayISO: string,
): ReminderStepInfo {
  const daysUnpaid = getJobDaysUnpaid(job, todayISO);
  let step: 1 | 4 | 8 | 15 = 1;
  let templateKey: ReminderStepInfo['templateKey'] = 'reminder_day_1';
  let label = 'Day 1 gentle';

  if (daysUnpaid >= 15) {
    step = 15;
    templateKey = 'reminder_day_15';
    label = 'Day 15 final';
  } else if (daysUnpaid >= 8) {
    step = 8;
    templateKey = 'reminder_day_8';
    label = 'Day 8 firm';
  } else if (daysUnpaid >= 4) {
    step = 4;
    templateKey = 'reminder_day_4';
    label = 'Day 4 with amount';
  }

  const rawTpl = settings.message_templates[templateKey];
  const messageText = fillMessageTemplate(rawTpl, {
    first_name: client?.preferred_name ?? 'there',
    vehicle: vehicleLabel,
    amount: formatZAR(owedAmount),
    price: formatZAR(owedAmount),
    date: job.scheduled_start.slice(0, 10),
  });

  const sentHistory = job.payment_reminders_sent ?? [];
  const remindersSentCount = sentHistory.length;
  const lastSentDate = sentHistory[sentHistory.length - 1]?.date ?? null;
  const daysSinceLastReminder = lastSentDate ? daysBetweenISO(lastSentDate, todayISO) : daysUnpaid;

  // User rule: 1st after 24h (1 day), 2nd after 48h (+2 days), then daily after that
  const firstDays = Math.max(1, Math.round((settings.reminder_rules?.first_hours ?? 24) / 24));
  const secondWaitDays = Math.max(1, Math.round((settings.reminder_rules?.second_hours ?? 48) / 24));
  const dueNowByCadence =
    owedAmount > 0 &&
    ((remindersSentCount === 0 && daysUnpaid >= firstDays) ||
      (remindersSentCount === 1 && daysSinceLastReminder >= secondWaitDays) ||
      (remindersSentCount >= 2 &&
        (settings.reminder_rules?.repeat_daily_after ?? true) &&
        daysSinceLastReminder >= 1));

  const cutoffCount = settings.reminder_rules?.cutoff_after_count ?? 2;
  const shouldSuggestCutoff =
    owedAmount > 0 && remindersSentCount >= cutoffCount && !client?.cut_off;

  return {
    step,
    label,
    templateKey,
    messageText,
    daysUnpaid,
    remindersSentCount,
    dueNowByCadence,
    shouldSuggestCutoff,
  };
}

export function getCostPerWash(supplies: SupplyItem[]): number {
  return supplies
    .filter((s) => s.active && s.washes_per_unit > 0)
    .reduce((sum, s) => sum + s.unit_cost / s.washes_per_unit, 0);
}

export function getSupplyRemainingWashes(item: SupplyItem): number {
  return Math.max(0, Math.floor(item.quantity * item.washes_per_unit));
}

export interface ProfitAndLossSummary {
  washRevenue: number;
  tipsTotal: number;
  avgTipPerJob: number;
  jobCount: number;
  totalMinutesWorked: number;
  expensesByCategory: Record<ExpenseCategory, number>;
  accruedUnpaidHelperPay: number;
  totalExpenses: number;
  netProfit: number;
  marginPct: number;
  profitPerJob: number;
  profitPerHour: number;
  breakEvenWashes: number;
  paidOnCompletionPct: number;
  cashReceived: number;
  eftReceived: number;
  otherReceived: number;
}

export function calculateProfitAndLoss(params: {
  jobs: Job[];
  expenses: Expense[];
  payments: Payment[];
  supplies: SupplyItem[];
  startISO: string;
  endISO: string;
}): ProfitAndLossSummary {
  const { jobs, expenses, payments, supplies, startISO, endISO } = params;

  const doneInRange = getCompletedRevenueJobs(jobs).filter((j) => {
    const d = j.scheduled_start.slice(0, 10);
    return d >= startISO && d <= endISO;
  });

  const washRevenue = doneInRange.reduce((s, j) => s + (j.final_price || 0), 0);
  const tipsTotal = doneInRange.reduce((s, j) => s + (j.tip || 0), 0);
  const jobCount = doneInRange.length;
  const avgTipPerJob = jobCount > 0 ? Math.round(tipsTotal / jobCount) : 0;
  const totalMinutesWorked = doneInRange.reduce((s, j) => s + (j.duration_minutes || 0), 0);

  const expensesByCategory: Record<ExpenseCategory, number> = {
    soap_chemicals: 0,
    cloths_tools: 0,
    equipment: 0,
    fuel_transport: 0,
    marketing_printing: 0,
    helper_pay: 0,
    phone_data: 0,
    other: 0,
  };

  for (const exp of expenses) {
    if (exp.date >= startISO && exp.date <= endISO) {
      expensesByCategory[exp.category] = (expensesByCategory[exp.category] || 0) + (exp.amount || 0);
    }
  }

  // Accrued unpaid helper pay from completed jobs in range (not yet turned into helper_pay expense)
  const accruedUnpaidHelperPay = doneInRange
    .filter((j) => j.helper_present && !j.helper_paid && (j.helper_pay_amount ?? 0) > 0)
    .reduce((s, j) => s + (j.helper_pay_amount ?? 0), 0);

  const loggedExpensesTotal = Object.values(expensesByCategory).reduce((s, v) => s + v, 0);
  const totalExpenses = loggedExpensesTotal + accruedUnpaidHelperPay;
  const netProfit = washRevenue - totalExpenses;
  const marginPct = washRevenue > 0 ? Math.round((netProfit / washRevenue) * 100) : 0;
  const profitPerJob = jobCount > 0 ? Math.round(netProfit / jobCount) : 0;
  const profitPerHour =
    totalMinutesWorked > 0 ? Math.round((netProfit / totalMinutesWorked) * 60) : 0;

  const avgWashPrice = jobCount > 0 ? washRevenue / jobCount : 220;
  const supplyCostPerWash = getCostPerWash(supplies);
  const contributionPerWash = Math.max(20, avgWashPrice - supplyCostPerWash);
  const fixedExpenses = Math.max(0, totalExpenses - supplyCostPerWash * jobCount);
  const breakEvenWashes =
    fixedExpenses > 0 ? Math.ceil(fixedExpenses / contributionPerWash) : 0;

  const paidOnCompletionCount = doneInRange.filter(
    (j) =>
      j.payment_status === 'paid' &&
      (!j.paid_date || j.paid_date === j.scheduled_start.slice(0, 10)),
  ).length;
  const paidOnCompletionPct =
    jobCount > 0 ? Math.round((paidOnCompletionCount / jobCount) * 100) : 100;

  const paymentsInRange = payments.filter((p) => p.date >= startISO && p.date <= endISO);
  let cashReceived = 0;
  let eftReceived = 0;
  let otherReceived = 0;
  for (const p of paymentsInRange) {
    if (p.method === 'cash') cashReceived += p.amount;
    else if (p.method === 'eft') eftReceived += p.amount;
    else otherReceived += p.amount;
  }

  return {
    washRevenue,
    tipsTotal,
    avgTipPerJob,
    jobCount,
    totalMinutesWorked,
    expensesByCategory,
    accruedUnpaidHelperPay,
    totalExpenses,
    netProfit,
    marginPct,
    profitPerJob,
    profitPerHour,
    breakEvenWashes,
    paidOnCompletionPct,
    cashReceived,
    eftReceived,
    otherReceived,
  };
}

export interface BucketAllocationItem {
  key: keyof MoneyBucketsConfig;
  label: string;
  pct: number;
  amount: number;
  color: string;
}

export function calculateBucketsSplit(
  collectedAmount: number,
  config: MoneyBucketsConfig,
): { items: BucketAllocationItem[]; totalPct: number } {
  const defs: { key: keyof MoneyBucketsConfig; label: string; color: string }[] = [
    { key: 'expenses_pct', label: 'Business expenses', color: '#FF9500' },
    { key: 'savings_pct', label: 'Business savings', color: '#007AFF' },
    { key: 'owner_pay_pct', label: 'Owner pay', color: '#34C759' },
    { key: 'equipment_pct', label: 'Equipment fund', color: '#5856D6' },
    { key: 'tax_pct', label: 'Tax set-aside', color: '#FF3B30' },
    { key: 'buffer_pct', label: 'Buffer', color: '#30B0C7' },
  ];

  const totalPct = defs.reduce((s, d) => s + (config[d.key] || 0), 0);
  const items = defs
    .map((d) => {
      const pct = config[d.key] || 0;
      const amount = Math.round((collectedAmount * pct) / 100);
      return {
        key: d.key,
        label: d.label,
        pct,
        amount,
        color: d.color,
      };
    })
    .filter((item) => item.pct > 0 || item.key === 'expenses_pct' || item.key === 'savings_pct' || item.key === 'owner_pay_pct');

  return { items, totalPct };
}

export function calculateHelperStats(jobs: Job[], helpers: Helper[]) {
  const doneJobs = getCompletedRevenueJobs(jobs);
  const helperJobs = doneJobs.filter((j) => j.helper_present);
  const soloJobs = doneJobs.filter((j) => !j.helper_present);

  const helperDependencyPct =
    doneJobs.length > 0 ? Math.round((helperJobs.length / doneJobs.length) * 100) : 0;

  const avgHourly = (list: Job[], subtractHelperPay: boolean) => {
    const mins = list.reduce((s, j) => s + (j.duration_minutes || 0), 0);
    if (mins <= 0) return 0;
    const rev = list.reduce(
      (s, j) => s + (j.final_price || 0) - (subtractHelperPay ? j.helper_pay_amount ?? 0 : 0),
      0,
    );
    return Math.round((rev / mins) * 60);
  };

  const hourlyWithHelperNet = avgHourly(helperJobs, true);
  const hourlySolo = avgHourly(soloJobs, false);

  const primaryHelper = helpers.find((h) => h.active) ?? helpers[0] ?? null;
  const unpaidHelperJobs = helperJobs.filter((j) => !j.helper_paid);

  let amountOwed = 0;
  if (primaryHelper?.pay_type === 'per_day') {
    const unpaidDays = new Set(unpaidHelperJobs.map((j) => j.scheduled_start.slice(0, 10)));
    amountOwed = unpaidDays.size * Math.max(0, Math.round(primaryHelper.pay_value));
  } else {
    amountOwed = unpaidHelperJobs.reduce(
      (s, j) => s + (j.helper_pay_amount ?? computeHelperPayForJob(j.final_price, primaryHelper)),
      0,
    );
  }

  return {
    totalHelperJobs: helperJobs.length,
    totalSoloJobs: soloJobs.length,
    helperDependencyPct,
    hourlyWithHelperNet,
    hourlySolo,
    unpaidHelperJobs,
    amountOwed,
  };
}

export function computeHelperPayForJob(
  washPrice: number,
  helper: Helper | null | undefined,
  existingSameDayHelperJobsCount = 0,
): number {
  if (!helper) return 0;
  if (helper.pay_type === 'per_day') {
    return existingSameDayHelperJobsCount > 0 ? 0 : Math.max(0, Math.round(helper.pay_value));
  }
  if (helper.pay_type === 'flat') return Math.max(0, Math.round(helper.pay_value));
  return Math.max(0, Math.round((washPrice * helper.pay_value) / 100));
}

export function calculateEquipmentPayback(
  item: EquipmentWishlistItem,
  hourlyFloor: number,
  jobs: Job[],
): {
  paybackJobs: number | null;
  valuePerJob: number;
  taggedCount: number;
  beforeAvgMins: number | null;
  afterAvgMins: number | null;
  beforeHourly: number | null;
  afterHourly: number | null;
  verdict: string;
} {
  const timeValue = (item.minutes_saved_per_job / 60) * Math.max(60, hourlyFloor);
  const valuePerJob = Math.round(item.price_premium_unlocked + timeValue);
  const paybackJobs = valuePerJob > 0 ? Math.ceil(item.cost / valuePerJob) : null;

  const done = getCompletedRevenueJobs(jobs);
  const withGear = done.filter((j) => j.equipment_used_ids?.includes(item.id));
  const withoutGear = done.filter((j) => !j.equipment_used_ids?.includes(item.id));

  const avgStats = (list: Job[]) => {
    if (list.length === 0) return { mins: null, hourly: null };
    const totalMins = list.reduce((s, j) => s + (j.duration_minutes || 0), 0);
    const totalRev = list.reduce((s, j) => s + (j.final_price || 0), 0);
    return {
      mins: Math.round(totalMins / list.length),
      hourly: totalMins > 0 ? Math.round((totalRev / totalMins) * 60) : null,
    };
  };

  const before = avgStats(withoutGear);
  const after = avgStats(withGear);

  let verdict = paybackJobs
    ? `Pays back in ${paybackJobs} ${paybackJobs === 1 ? 'wash' : 'washes'}`
    : 'Add time saved or price uplift to calculate payback';

  if (item.status === 'bought') {
    if (withGear.length === 0) {
      verdict = 'Bought — tag it when finishing washes to measure before and after.';
    } else if (before.hourly !== null && after.hourly !== null) {
      const diff = after.hourly - before.hourly;
      verdict =
        diff >= 0
          ? `Paying off: +${formatZAR(diff)}/h across ${withGear.length} tagged washes.`
          : `${formatZAR(after.hourly)}/h across ${withGear.length} tagged washes (vs ${formatZAR(before.hourly)}/h before).`;
    } else if (after.hourly !== null) {
      verdict = `Tagged on ${withGear.length} washes at ${formatZAR(after.hourly)}/h.`;
    }
  }

  return {
    paybackJobs,
    valuePerJob,
    taggedCount: withGear.length,
    beforeAvgMins: before.mins,
    afterAvgMins: after.mins,
    beforeHourly: before.hourly,
    afterHourly: after.hourly,
    verdict,
  };
}

export interface PriceSimulationResult {
  currentMonthlyRevenue: number;
  projectedMonthlyRevenue: number;
  monthlyDelta: number;
  currentHourly: number;
  projectedHourly: number;
  baselineMonthlyWashes: number;
  projectedMonthlyWashes: number;
  lostRegularRevenueImpact: number;
}

export function simulatePricing(params: {
  jobs: Job[];
  clients: Client[];
  priceCards: PriceCard[];
  settings: Settings;
  todayISO: string;
  proposedStandard: Record<VehicleCategory, number>;
  proposedRegular: Record<VehicleCategory, number>;
  churnPctOnIncrease: number;
  loseRegularCount: number;
}): PriceSimulationResult {
  const {
    jobs,
    clients,
    priceCards,
    settings,
    todayISO,
    proposedStandard,
    proposedRegular,
    churnPctOnIncrease,
    loseRegularCount,
  } = params;

  const cutoff90 = addDaysToISO(todayISO, -90);
  const recentDone = getCompletedRevenueJobs(jobs).filter(
    (j) => j.scheduled_start.slice(0, 10) >= cutoff90,
  );

  // Build monthly volume per category & regular vs standard split
  const categoryVolume = new Map<
    VehicleCategory,
    { stdCount: number; regCount: number; totalMinutes: number }
  >();
  for (const cat of CATEGORY_ORDER) {
    categoryVolume.set(cat, { stdCount: 0, regCount: 0, totalMinutes: 0 });
  }

  if (recentDone.length >= 3) {
    for (const j of recentDone) {
      const bucket = categoryVolume.get(j.category)!;
      if (j.regular_rate_applied) bucket.regCount += 1 / 3;
      else bucket.stdCount += 1 / 3;
      bucket.totalMinutes += (j.duration_minutes || 60) / 3;
    }
  } else {
    // Fallback baseline from active standing slots + 2 once-off washes so simulator is useful early on
    const activeClients = clients.filter((c) => c.status !== 'lead' && !c.cut_off);
    for (const c of activeClients) {
      const washesPerMonth =
        c.standing_slot === 'weekly'
          ? 4.2
          : c.standing_slot === 'fortnightly'
          ? 2.1
          : c.standing_slot === 'monthly'
          ? 1
          : 0.5;
      const bucket = categoryVolume.get('small')!;
      if (c.standing_slot !== 'none') bucket.regCount += washesPerMonth;
      else bucket.stdCount += washesPerMonth;
      bucket.totalMinutes += washesPerMonth * (settings.solo_minutes.small || 75);
    }
    if (activeClients.length === 0) {
      categoryVolume.get('small')!.stdCount = 6;
      categoryVolume.get('small')!.totalMinutes = 6 * 75;
      categoryVolume.get('suv')!.regCount = 4;
      categoryVolume.get('suv')!.totalMinutes = 4 * 120;
    }
  }

  let currentMonthlyRevenue = 0;
  let projectedMonthlyRevenue = 0;
  let currentMinutes = 0;
  let projectedMinutes = 0;
  let baselineMonthlyWashes = 0;
  let projectedMonthlyWashes = 0;

  for (const cat of CATEGORY_ORDER) {
    const vol = categoryVolume.get(cat)!;
    const basePrices = getPriceForCategory(cat, priceCards, settings, '2027-01-01');
    const washes = vol.stdCount + vol.regCount;
    if (washes <= 0) continue;

    const avgMins = vol.totalMinutes / washes;
    currentMonthlyRevenue += vol.stdCount * basePrices.standard + vol.regCount * basePrices.regular;
    currentMinutes += vol.totalMinutes;
    baselineMonthlyWashes += washes;

    const stdIncreased = proposedStandard[cat] > basePrices.standard;
    const regIncreased = proposedRegular[cat] > basePrices.regular;
    const churnFactorStd = stdIncreased ? Math.max(0, 1 - churnPctOnIncrease / 100) : 1;
    const churnFactorReg = regIncreased ? Math.max(0, 1 - churnPctOnIncrease / 100) : 1;

    const projStd = vol.stdCount * churnFactorStd;
    const projReg = vol.regCount * churnFactorReg;
    projectedMonthlyRevenue += projStd * proposedStandard[cat] + projReg * proposedRegular[cat];
    projectedMonthlyWashes += projStd + projReg;
    projectedMinutes += (projStd + projReg) * avgMins;
  }

  // Average regular client contributes ~3 washes/month (mix of weekly 4.2 & fortnightly 2.1)
  const regulars = clients.filter((c) => c.standing_slot !== 'none' && !c.cut_off);
  const avgRegularMonthlyValue =
    regulars.length > 0
      ? regulars.reduce((s, c) => {
          const mult = c.standing_slot === 'weekly' ? 4.2 : c.standing_slot === 'fortnightly' ? 2.1 : 1;
          return s + 220 * mult;
        }, 0) / regulars.length
      : 540;

  const lostRegularRevenueImpact = Math.round(loseRegularCount * avgRegularMonthlyValue);
  projectedMonthlyRevenue = Math.max(0, projectedMonthlyRevenue - lostRegularRevenueImpact);
  if (loseRegularCount > 0) {
    const lostWashes = loseRegularCount * 2.5;
    const ratio = projectedMonthlyWashes > 0 ? Math.max(0, (projectedMonthlyWashes - lostWashes) / projectedMonthlyWashes) : 0;
    projectedMonthlyWashes = Math.max(0, projectedMonthlyWashes - lostWashes);
    projectedMinutes = projectedMinutes * ratio;
  }

  const currentHourly =
    currentMinutes > 0 ? Math.round((currentMonthlyRevenue / currentMinutes) * 60) : 0;
  const projectedHourly =
    projectedMinutes > 0 ? Math.round((projectedMonthlyRevenue / projectedMinutes) * 60) : 0;

  return {
    currentMonthlyRevenue: Math.round(currentMonthlyRevenue),
    projectedMonthlyRevenue: Math.round(projectedMonthlyRevenue),
    monthlyDelta: Math.round(projectedMonthlyRevenue - currentMonthlyRevenue),
    currentHourly,
    projectedHourly,
    baselineMonthlyWashes: Math.round(baselineMonthlyWashes),
    projectedMonthlyWashes: Math.round(projectedMonthlyWashes),
    lostRegularRevenueImpact,
  };
}

export interface CashCalendarDay {
  dateISO: string;
  expectedIn: number;
  expectedOut: number;
  inNotes: string[];
  outNotes: string[];
}

export function calculateForecastAnd14DayCash(params: {
  clients: Client[];
  jobs: Job[];
  expenses: Expense[];
  priceCards: PriceCard[];
  settings: Settings;
  todayISO: string;
}) {
  const { clients, jobs, expenses, priceCards, settings, todayISO } = params;

  // Standing slot monthly value
  let recurringBaseMonthly = 0;
  let revenueAtRisk = 0;

  for (const c of clients) {
    if (c.standing_slot === 'none' || c.standing_slot_paused || c.cut_off) continue;
    const mult = c.standing_slot === 'weekly' ? 4.2 : c.standing_slot === 'fortnightly' ? 2.1 : 1;
    const clientJobs = jobs.filter((j) => j.client_id === c.id && j.status === 'done');
    const avgVal =
      clientJobs.length > 0
        ? clientJobs[clientJobs.length - 1].final_price
        : getPriceForCategory('small', priceCards, settings, todayISO).regular;
    const monthlyVal = Math.round(avgVal * mult);
    recurringBaseMonthly += monthlyVal;
    if (c.status === 'at_risk' || c.status === 'lapsed') {
      revenueAtRisk += monthlyVal;
    }
  }

  // Average once-off volume over last 90 days
  const cutoff90 = addDaysToISO(todayISO, -90);
  const onceOffDone = getCompletedRevenueJobs(jobs).filter((j) => {
    const cl = clients.find((c) => c.id === j.client_id);
    return j.scheduled_start.slice(0, 10) >= cutoff90 && (!cl || cl.standing_slot === 'none');
  });
  const onceOff4WeekAvg = Math.round(
    onceOffDone.reduce((s, j) => s + j.final_price, 0) / 3.2,
  );
  const next4WeeksProjected = recurringBaseMonthly + onceOff4WeekAvg;

  // 14-day cash calendar
  const recurringExpenses = expenses.filter((e) => e.recurring);
  const calendar: CashCalendarDay[] = [];
  for (let i = 0; i < 14; i++) {
    const dateISO = addDaysToISO(todayISO, i);
    const dayJobs = jobs.filter(
      (j) =>
        j.scheduled_start.startsWith(dateISO) &&
        (j.status === 'scheduled' || j.status === 'in_progress'),
    );
    const expectedIn = dayJobs.reduce((s, j) => s + (j.final_price || 0), 0);
    const inNotes = dayJobs.map((j) => {
      const cl = clients.find((c) => c.id === j.client_id);
      return `${cl?.preferred_name ?? 'Wash'} (${formatZAR(j.final_price)})`;
    });

    // Recurring expenses due on matching weekday (weekly) or day-of-month (monthly)
    let expectedOut = 0;
    const outNotes: string[] = [];
    const targetDom = dateISO.slice(8, 10);
    const targetDow = new Date(`${dateISO}T12:00:00Z`).getUTCDay();

    for (const exp of recurringExpenses) {
      const expDow = new Date(`${exp.date}T12:00:00Z`).getUTCDay();
      const expDom = exp.date.slice(8, 10);
      const dueWeekly = exp.recurring_frequency === 'weekly' && expDow === targetDow && dateISO > exp.date;
      const dueMonthly = exp.recurring_frequency === 'monthly' && expDom === targetDom && dateISO > exp.date;
      if (dueWeekly || dueMonthly) {
        expectedOut += exp.amount;
        outNotes.push(`${exp.supplier || EXPENSE_CATEGORY_LABELS[exp.category]} (${formatZAR(exp.amount)})`);
      }
    }

    calendar.push({ dateISO, expectedIn, expectedOut, inNotes, outNotes });
  }

  // Goal link backward calculator
  const cutoff30 = addDaysToISO(todayISO, -30);
  const monthlyExpenseBaseline = expenses
    .filter((e) => e.date >= cutoff30 && e.date <= todayISO)
    .reduce((s, e) => s + e.amount, 0);

  const taxReservePct = settings.money_buckets.tax_pct || 0;
  const savingsReservePct = settings.money_buckets.savings_pct || 0;
  const ownerSharePct = Math.max(
    10,
    settings.money_buckets.owner_pay_pct || 100 - taxReservePct - savingsReservePct,
  );
  const takeHomeTarget = settings.monthly_take_home_target || 8000;
  const grossRequiredForTarget = Math.round(
    (takeHomeTarget + monthlyExpenseBaseline) / (1 - Math.min(0.6, taxReservePct / 100)),
  );
  const grossByBuckets = Math.round((takeHomeTarget * 100) / ownerSharePct);
  const requiredGrossMonthly = Math.max(grossRequiredForTarget, takeHomeTarget + monthlyExpenseBaseline);

  const avgWashRevenue = 230;
  const washesNeededPerMonth = Math.ceil(requiredGrossMonthly / avgWashRevenue);
  const regularsNeeded = Math.ceil(washesNeededPerMonth / 3.2);

  return {
    recurringBaseMonthly,
    revenueAtRisk,
    onceOff4WeekAvg,
    next4WeeksProjected,
    calendar,
    goalLink: {
      takeHomeTarget,
      monthlyExpenseBaseline,
      requiredGrossMonthly,
      grossByBuckets,
      washesNeededPerMonth,
      washesNeededPerWeek: Math.ceil(washesNeededPerMonth / 4.3),
      regularsNeeded,
    },
  };
}

export function getSATaxYearRange(refDateISO: string): {
  label: string;
  startISO: string;
  endISO: string;
} {
  const year = parseInt(refDateISO.slice(0, 4), 10) || 2027;
  const month = parseInt(refDateISO.slice(5, 7), 10) || 1;
  const startYear = month >= 3 ? year : year - 1;
  const endYear = startYear + 1;
  const isLeap = (endYear % 4 === 0 && endYear % 100 !== 0) || endYear % 400 === 0;
  return {
    label: `${startYear}/${endYear}`,
    startISO: `${startYear}-03-01`,
    endISO: `${endYear}-02-${isLeap ? '29' : '28'}`,
  };
}

/**
 * Estimated SARS individual income tax (sole proprietor) for 2026/2027 brackets.
 * Includes primary rebate (under 65). Always displayed with disclaimer.
 */
export function estimateSATax(annualTaxableIncome: number): {
  estimatedTax: number;
  effectiveRatePct: number;
  bracketLabel: string;
} {
  const inc = Math.max(0, annualTaxableIncome);
  const PRIMARY_REBATE = 17235;

  let grossTax = 0;
  let bracketLabel = '0% (below R95,750 threshold)';
  if (inc <= 237100) {
    grossTax = inc * 0.18;
    bracketLabel = '18% bracket';
  } else if (inc <= 370500) {
    grossTax = 42678 + (inc - 237100) * 0.26;
    bracketLabel = '26% bracket';
  } else if (inc <= 512800) {
    grossTax = 77362 + (inc - 370500) * 0.31;
    bracketLabel = '31% bracket';
  } else if (inc <= 673000) {
    grossTax = 121475 + (inc - 512800) * 0.36;
    bracketLabel = '36% bracket';
  } else {
    grossTax = 179147 + (inc - 673000) * 0.39;
    bracketLabel = '39%+ bracket';
  }

  const estimatedTax = Math.max(0, Math.round(grossTax - PRIMARY_REBATE));
  if (estimatedTax > 0 && inc <= 95750) {
    return { estimatedTax: 0, effectiveRatePct: 0, bracketLabel: 'Below tax threshold' };
  }
  const effectiveRatePct = inc > 0 ? Math.round((estimatedTax / inc) * 1000) / 10 : 0;
  return { estimatedTax, effectiveRatePct, bracketLabel };
}

export function buildAccountantTaxCSV(params: {
  taxYearLabel: string;
  startISO: string;
  endISO: string;
  jobs: Job[];
  clients: Client[];
  expenses: Expense[];
}): string {
  const { taxYearLabel, startISO, endISO, jobs, clients, expenses } = params;
  const headers = [
    'Tax Year',
    'Type',
    'Date',
    'Receipt / Ref',
    'Client / Supplier',
    'Category',
    'Wash Amount ZAR',
    'Tip ZAR',
    'Expense Amount ZAR',
    'Payment Status',
    'Notes',
  ];

  const rows: (string | number | boolean | null | undefined)[][] = [];

  const doneJobs = getCompletedRevenueJobs(jobs)
    .filter((j) => {
      const d = j.scheduled_start.slice(0, 10);
      return d >= startISO && d <= endISO;
    })
    .sort((a, b) => a.scheduled_start.localeCompare(b.scheduled_start));

  for (const j of doneJobs) {
    const cl = clients.find((c) => c.id === j.client_id);
    rows.push([
      taxYearLabel,
      'Income',
      j.scheduled_start.slice(0, 10),
      j.receipt_number ?? j.id,
      cl?.full_name ?? 'Client',
      CATEGORY_LABELS[j.category],
      j.final_price,
      j.tip || 0,
      0,
      j.payment_status,
      j.notes,
    ]);
  }

  const taxExpenses = expenses
    .filter((e) => e.date >= startISO && e.date <= endISO)
    .sort((a, b) => a.date.localeCompare(b.date));

  for (const e of taxExpenses) {
    rows.push([
      taxYearLabel,
      'Expense',
      e.date,
      e.id,
      e.supplier || EXPENSE_CATEGORY_LABELS[e.category],
      EXPENSE_CATEGORY_LABELS[e.category],
      0,
      0,
      e.amount,
      'paid',
      e.notes,
    ]);
  }

  return buildCSV(headers, rows);
}

export function formatReceiptNumber(seq: number, dateISO: string): string {
  const year = dateISO.slice(0, 4) || '2027';
  return `AMD-${year}-${String(Math.max(1, seq)).padStart(4, '0')}`;
}

export function comparePriceHistoryImpact(
  entry: PriceChangeLog,
  jobs: Job[],
): {
  beforeWashes: number;
  afterWashes: number;
  beforeAvgHourly: number;
  afterAvgHourly: number;
  beforeRev: number;
  afterRev: number;
} {
  const beforeStart = addDaysToISO(entry.effective_date, -30);
  const beforeEnd = addDaysToISO(entry.effective_date, -1);
  const afterEnd = addDaysToISO(entry.effective_date, 29);

  const matching = getCompletedRevenueJobs(jobs).filter((j) => j.category === entry.category);
  const before = matching.filter((j) => {
    const d = j.scheduled_start.slice(0, 10);
    return d >= beforeStart && d <= beforeEnd;
  });
  const after = matching.filter((j) => {
    const d = j.scheduled_start.slice(0, 10);
    return d >= entry.effective_date && d <= afterEnd;
  });

  const calc = (list: Job[]) => {
    const rev = list.reduce((s, j) => s + j.final_price, 0);
    const mins = list.reduce((s, j) => s + j.duration_minutes, 0);
    return {
      count: list.length,
      rev,
      hourly: mins > 0 ? Math.round((rev / mins) * 60) : 0,
    };
  };

  const b = calc(before);
  const a = calc(after);
  return {
    beforeWashes: b.count,
    afterWashes: a.count,
    beforeAvgHourly: b.hourly,
    afterAvgHourly: a.hourly,
    beforeRev: b.rev,
    afterRev: a.rev,
  };
}
