import type {
  AppDataState,
  Client,
  ClientSource,
  DayOfWeek,
  Expense,
  Job,
  SupplyItem,
  Testimonial,
  VehicleCategory,
} from '../types/domain';
import {
  calculateForecastAnd14DayCash,
  calculateProfitAndLoss,
  getAgeingBucket,
  getCompletedRevenueJobs,
  getCostPerWash,
  getJobAmountOwed,
  getJobDaysUnpaid,
  getSupplyRemainingWashes,
} from '../utils/finance';
import {
  addDaysToISO,
  DAY_LABELS,
  getDayOfWeekFromISO,
  getSAHourMinute,
} from '../utils/format';
import {
  CLIENT_SOURCE_LABELS,
  computeGrowthFunnelAndAttribution,
  computeStreetTakeover,
  getReferrerCreditedCountInMonth,
} from '../utils/growth';
import { CATEGORY_LABELS, CATEGORY_ORDER } from '../utils/pricing';
import { computeClientDueStatus, evaluateChurnRisk } from '../utils/retention';

export type InsightsPeriod = 'week' | 'month' | 'quarter' | 'year' | 'custom';
export type InsightsCompareMode = 'none' | 'previous_period' | 'last_year';
export type StaffingFilter = 'all' | 'solo' | 'with_staff';
export type ClientTypeFilter = 'all' | 'regular' | 'one_off';

export interface InsightsFilters {
  category: 'all' | VehicleCategory;
  street: 'all' | string;
  staffing: StaffingFilter;
  clientType: ClientTypeFilter;
}

export interface InsightsQuery {
  period: InsightsPeriod;
  customStart?: string;
  customEnd?: string;
  compareMode: InsightsCompareMode;
  filters: InsightsFilters;
}

export interface DrilldownSelection {
  title: string;
  subtitle?: string;
  jobIds?: string[];
  clientIds?: string[];
  leadIds?: string[];
  expenseIds?: string[];
  supplyIds?: string[];
}

export interface MetricDefinition {
  id: string;
  label: string;
  formula: string;
  unit: 'ZAR' | 'ZAR/h' | '%' | 'count' | 'min' | 'score';
}

/**
 * Appendix A: Single source-of-truth Metric Dictionary.
 * Every number rendered in Insights originates from metricsService.ts.
 */
export const METRIC_DICTIONARY: Record<string, MetricDefinition> = {
  revenue: {
    id: 'revenue',
    label: 'Revenue',
    formula: 'Sum of final_price for done jobs (excludes cancelled, rained_off, no_show)',
    unit: 'ZAR',
  },
  net_profit: {
    id: 'net_profit',
    label: 'Net profit',
    formula: 'Revenue minus logged expenses and accrued unpaid helper pay in range',
    unit: 'ZAR',
  },
  jobs_count: {
    id: 'jobs_count',
    label: 'Completed washes',
    formula: 'Count of jobs with status === done in range',
    unit: 'count',
  },
  revenue_per_hour: {
    id: 'revenue_per_hour',
    label: 'Revenue per hour',
    formula: '(Revenue / total wash minutes) * 60; dash if minutes === 0',
    unit: 'ZAR/h',
  },
  concentration_top3: {
    id: 'concentration_top3',
    label: 'Top-3 client concentration',
    formula: 'Last 90 days revenue from top 3 clients / total last 90 days revenue * 100',
    unit: '%',
  },
  recurring_base: {
    id: 'recurring_base',
    label: 'Recurring revenue base',
    formula: 'Estimated monthly revenue from active non-paused standing slot clients',
    unit: 'ZAR',
  },
  revenue_at_risk: {
    id: 'revenue_at_risk',
    label: 'Revenue at risk',
    formula: 'Monthly recurring value of regulars flagged at_risk or lapsed',
    unit: 'ZAR',
  },
  paid_on_completion: {
    id: 'paid_on_completion',
    label: 'Paid on completion',
    formula: 'Share of done jobs paid on the same day as scheduled_start',
    unit: '%',
  },
  utilisation: {
    id: 'utilisation',
    label: 'Capacity utilisation',
    formula: 'Booked active wash+setup+pack hours / available working hours in range',
    unit: '%',
  },
};

export interface DeltaValue {
  pct: number | null;
  direction: 'up' | 'down' | 'flat';
  label: string;
}

export interface SparkStatItem {
  key: 'revenue' | 'net_profit' | 'jobs' | 'rev_per_hour';
  label: string;
  value: number | null;
  formattedValue: string;
  delta: DeltaValue;
  sparkline: number[];
  drilldown: DrilldownSelection;
}

export interface HealthSubScore {
  key: string;
  label: string;
  score: number;
  max: number;
  detail: string;
}

export interface OverviewMetrics {
  goalRing: {
    monthLabel: string;
    monthRevenue: number;
    revenueNeeded: number;
    expectedToday: number;
    paceDelta: number;
    pct: number;
    todayTickPct: number;
    avgJobPrice: number | null;
    jobsNeeded: number | null;
    monthJobIds: string[];
  };
  stats: SparkStatItem[];
  health: {
    totalScore: number;
    label: 'Strong' | 'Steady' | 'Needs focus';
    tone: 'green' | 'orange' | 'red';
    breakdown: HealthSubScore[];
    nextBestAction: string;
  };
  nextJob: {
    job: Job;
    clientName: string;
    street: string;
    vehicleLabel: string;
    timeLabel: string;
  } | null;
}

export interface TrendPoint {
  key: string;
  label: string;
  revenue: number;
  compareRevenue: number | null;
  targetPace: number;
  isBest: boolean;
  jobIds: string[];
}

export interface MoneyInsightsMetrics {
  trendByGranularity: {
    day: TrendPoint[];
    week: TrendPoint[];
    month: TrendPoint[];
  };
  revenueByCategory: {
    category: VehicleCategory;
    label: string;
    revenue: number;
    pct: number;
    avgPrice: number | null;
    jobCount: number;
    jobIds: string[];
  }[];
  hourlyByCategory: {
    category: VehicleCategory;
    label: string;
    hourlyRate: number | null;
    floor: number;
    belowFloor: boolean;
    jobCount: number;
    jobIds: string[];
  }[];
  hourlyFloor: number;
  belowFloorCategories: string[];
  cashVsExpensesWeekly: {
    label: string;
    cashIn: number;
    expenses: number;
    netProfit: number;
    compareCashIn: number | null;
    jobIds: string[];
    expenseIds: string[];
  }[];
  outstandingAgeing: {
    totalOwed: number;
    b0_7: number;
    b8_14: number;
    b15_plus: number;
    unpaidJobIds: string[];
    b0_7Ids: string[];
    b8_14Ids: string[];
    b15_plusIds: string[];
    paidOnCompletionPct: number | null;
    doneCount: number;
  };
}

export interface CohortRow {
  joinMonth: string;
  label: string;
  cohortSize: number;
  clientIds: string[];
  cells: {
    monthOffset: number;
    pct: number | null;
    activeCount: number;
    clientIds: string[];
  }[];
}

export interface ClientsInsightsMetrics {
  concentration: {
    total90dRevenue: number;
    top3Revenue: number;
    othersRevenue: number;
    top3Pct: number | null;
    badgeLabel: string;
    badgeTone: 'green' | 'orange' | 'red';
    topClients: { client: Client; revenue: number; pct: number; jobIds: string[] }[];
    othersJobIds: string[];
    hasData: boolean;
  };
  recurringBase: number;
  recurringClientIds: string[];
  revenueAtRisk: number;
  atRiskClientIds: string[];
  cohorts: CohortRow[];
  dueClients: { client: Client; subtitle: string; daysOverdue: number }[];
  atRiskClients: { client: Client; reason: string; isLapsed: boolean }[];
  ratings: {
    averageRating: number | null;
    fiveStarPct: number | null;
    ratedCount: number;
    testimonialsCount: number;
    trend: { label: string; avgRating: number; fiveStarShare: number; jobIds: string[] }[];
    testimonials: Testimonial[];
  };
}

export interface GrowthInsightsMetrics {
  funnel: {
    stage: string;
    count: number;
    conversionFromPrevPct: number | null;
    leadIds: string[];
  }[];
  sourceAttribution: {
    source: ClientSource;
    label: string;
    newClients: number;
    revenue: number;
    cpa: number | null;
    clientIds: string[];
  }[];
  templatePerformance: {
    templateLabel: string;
    rateA: number | null;
    rateB: number | null;
    sendsA: number;
    sendsB: number;
    leadIds: string[];
  }[];
  windowPerformance: {
    window: string;
    sent: number;
    replied: number;
    rate: number | null;
    leadIds: string[];
  }[];
  referrals: {
    referralRatePct: number | null;
    referralNewClients: number;
    totalNewClients: number;
    topConnectors: {
      client: Client;
      count: number;
      creditsEarned: number;
    }[];
  };
  streetTakeover: {
    hasEstateMap: boolean;
    streets: {
      streetId: string;
      name: string;
      clientCount: number;
      leadCount: number;
      standsCount: number;
      penetrationPct: number;
      hasCrown: boolean;
      clientIds: string[];
    }[];
    nextTargetName: string | null;
    leadPins: { id: string; name: string; street: string; x: number; y: number }[];
  };
}

export interface HeatmapCell {
  day: DayOfWeek;
  slotIndex: number;
  slotLabel: string;
  isHeatBreak: boolean;
  jobsCount: number;
  revenue: number;
  jobIds: string[];
}

export interface WorkInsightsMetrics {
  heatmap: {
    days: DayOfWeek[];
    slots: { label: string; startHour: number; endHour: number; isHeatBreak: boolean }[];
    cells: HeatmapCell[];
    maxJobs: number;
    maxRevenue: number;
    totalDoneInRange: number;
  };
  durationSoloVsStaff: {
    category: VehicleCategory;
    label: string;
    soloAvgMins: number | null;
    staffAvgMins: number | null;
    soloJobIds: string[];
    staffJobIds: string[];
  }[];
  staffingSharePct: number | null;
  staffingRiskLabel: string;
  heatEffect: {
    bands: {
      label: string;
      avgMinutes: number | null;
      jobCount: number;
      jobIds: string[];
    }[];
    rainedOffCount: number;
    avgWashPrice: number | null;
    rainLossEstimate: number;
    rainedOffJobIds: string[];
  };
  capacity: {
    utilisationPct: number | null;
    slotFillRatePct: number | null;
    idleGapsCount: number;
    idleGapMinutes: number;
    bookedHours: number;
    availableHours: number;
    bestWeekday: { dayLabel: string; profitPerHour: number; jobsCount: number } | null;
    weekdayBreakdown: { dayLabel: string; profitPerHour: number; jobsCount: number; jobIds: string[] }[];
  };
  supplies: {
    items: {
      item: SupplyItem;
      remainingWashes: number;
      lowStock: boolean;
    }[];
    costPerWash: number;
  };
}

export interface InsightsDataSnapshot {
  generatedAtHHMM: string;
  periodLabel: string;
  comparisonLabel: string | null;
  startISO: string;
  endISO: string;
  compareStartISO: string | null;
  compareEndISO: string | null;
  filteredDoneJobsCount: number;
  overview: OverviewMetrics;
  money: MoneyInsightsMetrics;
  clients: ClientsInsightsMetrics;
  growth: GrowthInsightsMetrics;
  work: WorkInsightsMetrics;
}

export type InsightsServiceResponse =
  | { authorized: false; error: string; data: null }
  | { authorized: true; error: null; data: InsightsDataSnapshot };

function getQuarterBounds(dateISO: string): { startISO: string; endISO: string; label: string } {
  const y = parseInt(dateISO.slice(0, 4), 10) || 2027;
  const m = parseInt(dateISO.slice(5, 7), 10) || 1;
  const q = Math.floor((m - 1) / 3) + 1;
  const startMonth = (q - 1) * 3 + 1;
  const endMonth = startMonth + 2;
  const endLastDay = new Date(Date.UTC(y, endMonth, 0)).getUTCDate();
  return {
    startISO: `${y}-${String(startMonth).padStart(2, '0')}-01`,
    endISO: `${y}-${String(endMonth).padStart(2, '0')}-${String(endLastDay).padStart(2, '0')}`,
    label: `Q${q} ${y}`,
  };
}

function getMonthBounds(dateISO: string): { startISO: string; endISO: string; label: string; daysInMonth: number } {
  const y = parseInt(dateISO.slice(0, 4), 10) || 2027;
  const m = parseInt(dateISO.slice(5, 7), 10) || 1;
  const daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const startISO = `${y}-${String(m).padStart(2, '0')}-01`;
  const endISO = `${y}-${String(m).padStart(2, '0')}-${String(daysInMonth).padStart(2, '0')}`;
  const label = new Date(`${startISO}T12:00:00Z`).toLocaleDateString('en-ZA', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });
  return { startISO, endISO, label, daysInMonth };
}

function getMondayOfWeekISO(dateISO: string): string {
  const [y, m, d] = dateISO.split('-').map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, d || 1, 12, 0));
  const dow = dt.getUTCDay();
  const diffToMon = dow === 0 ? -6 : 1 - dow;
  return addDaysToISO(dateISO, diffToMon);
}

function resolveDateRange(query: InsightsQuery, todayISO: string): {
  startISO: string;
  endISO: string;
  label: string;
  compareStartISO: string | null;
  compareEndISO: string | null;
  comparisonLabel: string | null;
} {
  let startISO = todayISO;
  let endISO = todayISO;
  let label = 'This month';

  if (query.period === 'week') {
    startISO = getMondayOfWeekISO(todayISO);
    endISO = addDaysToISO(startISO, 6);
    label = `Week of ${startISO.slice(5)}`;
  } else if (query.period === 'month') {
    const mb = getMonthBounds(todayISO);
    startISO = mb.startISO;
    endISO = mb.endISO;
    label = mb.label;
  } else if (query.period === 'quarter') {
    const qb = getQuarterBounds(todayISO);
    startISO = qb.startISO;
    endISO = qb.endISO;
    label = qb.label;
  } else if (query.period === 'year') {
    const y = todayISO.slice(0, 4);
    startISO = `${y}-01-01`;
    endISO = `${y}-12-31`;
    label = y;
  } else {
    startISO = query.customStart || addDaysToISO(todayISO, -29);
    endISO = query.customEnd || todayISO;
    if (startISO > endISO) {
      const tmp = startISO;
      startISO = endISO;
      endISO = tmp;
    }
    label = `${startISO} – ${endISO}`;
  }

  let compareStartISO: string | null = null;
  let compareEndISO: string | null = null;
  let comparisonLabel: string | null = null;

  if (query.compareMode === 'previous_period') {
    const startMs = new Date(`${startISO}T12:00:00Z`).getTime();
    const endMs = new Date(`${endISO}T12:00:00Z`).getTime();
    const spanDays = Math.max(1, Math.round((endMs - startMs) / 86400000) + 1);
    compareEndISO = addDaysToISO(startISO, -1);
    compareStartISO = addDaysToISO(compareEndISO, -(spanDays - 1));
    comparisonLabel = `vs prior ${spanDays}d`;
  } else if (query.compareMode === 'last_year') {
    const shiftYear = (iso: string) => {
      const y = (parseInt(iso.slice(0, 4), 10) || 2027) - 1;
      return `${y}${iso.slice(4)}`;
    };
    compareStartISO = shiftYear(startISO);
    compareEndISO = shiftYear(endISO);
    comparisonLabel = 'vs same period last year';
  }

  return { startISO, endISO, label, compareStartISO, compareEndISO, comparisonLabel };
}

function computeDelta(current: number | null, previous: number | null): DeltaValue {
  if (current === null || previous === null) {
    return { pct: null, direction: 'flat', label: '—' };
  }
  if (previous === 0) {
    if (current === 0) return { pct: 0, direction: 'flat', label: '0%' };
    return { pct: null, direction: current > 0 ? 'up' : 'down', label: current > 0 ? '+100%' : '-100%' };
  }
  const pct = Math.round(((current - previous) / Math.abs(previous)) * 100);
  if (pct > 0) return { pct, direction: 'up', label: `+${pct}%` };
  if (pct < 0) return { pct, direction: 'down', label: `${pct}%` };
  return { pct: 0, direction: 'flat', label: '0%' };
}

function jobMatchesFilters(
  job: Job,
  filters: InsightsFilters,
  clientsMap: Map<string, Client>,
): boolean {
  if (filters.category !== 'all' && job.category !== filters.category) return false;
  if (filters.staffing === 'solo' && job.helper_present) return false;
  if (filters.staffing === 'with_staff' && !job.helper_present) return false;

  const client = clientsMap.get(job.client_id);
  if (filters.street !== 'all') {
    const matchStreet =
      client && (client.street_id === filters.street || client.street === filters.street);
    if (!matchStreet) return false;
  }
  if (filters.clientType === 'regular') {
    if (!client || client.standing_slot === 'none') return false;
  } else if (filters.clientType === 'one_off') {
    if (client && client.standing_slot !== 'none') return false;
  }
  return true;
}

function clientMatchesFilters(
  client: Client,
  filters: InsightsFilters,
  vehiclesByClient: Map<string, VehicleCategory[]>,
): boolean {
  if (filters.street !== 'all') {
    if (client.street_id !== filters.street && client.street !== filters.street) return false;
  }
  if (filters.clientType === 'regular' && client.standing_slot === 'none') return false;
  if (filters.clientType === 'one_off' && client.standing_slot !== 'none') return false;
  if (filters.category !== 'all') {
    const cats = vehiclesByClient.get(client.id) ?? [];
    if (!cats.includes(filters.category)) return false;
  }
  return true;
}

function build12PointSparklines(
  jobs: Job[],
  expenses: Expense[],
  startISO: string,
  endISO: string,
): {
  revSeries: number[];
  profitSeries: number[];
  jobsSeries: number[];
  hourlySeries: number[];
} {
  const startMs = new Date(`${startISO}T12:00:00Z`).getTime();
  const endMs = new Date(`${endISO}T12:00:00Z`).getTime();
  const totalDays = Math.max(1, Math.round((endMs - startMs) / 86400000) + 1);

  const revSeries: number[] = [];
  const profitSeries: number[] = [];
  const jobsSeries: number[] = [];
  const hourlySeries: number[] = [];

  for (let i = 0; i < 12; i++) {
    const bStartDay = Math.floor((i * totalDays) / 12);
    const bEndDay = Math.max(bStartDay, Math.floor(((i + 1) * totalDays) / 12) - 1);
    const bStartISO = addDaysToISO(startISO, bStartDay);
    const bEndISO = i === 11 ? endISO : addDaysToISO(startISO, bEndDay);

    const bJobs = jobs.filter((j) => {
      const d = j.scheduled_start.slice(0, 10);
      return d >= bStartISO && d <= bEndISO;
    });
    const rev = bJobs.reduce((s, j) => s + (j.final_price || 0), 0);
    const mins = bJobs.reduce((s, j) => s + (j.duration_minutes || 0), 0);
    const exp = expenses
      .filter((e) => e.date >= bStartISO && e.date <= bEndISO)
      .reduce((s, e) => s + (e.amount || 0), 0);
    const unpaidHelper = bJobs
      .filter((j) => j.helper_present && !j.helper_paid)
      .reduce((s, j) => s + (j.helper_pay_amount ?? 0), 0);

    revSeries.push(rev);
    profitSeries.push(rev - exp - unpaidHelper);
    jobsSeries.push(bJobs.length);
    hourlySeries.push(mins > 0 ? Math.round((rev / mins) * 60) : 0);
  }

  return { revSeries, profitSeries, jobsSeries, hourlySeries };
}

function getHeatmapSlot(hhmm: string): number {
  const hr = parseInt(hhmm.slice(0, 2), 10);
  if (!Number.isFinite(hr) || hr < 9) return 0;
  if (hr < 11) return 1;
  if (hr < 13) return 2;
  if (hr < 15) return 3;
  if (hr < 17) return 4;
  return 5;
}

function monthDiff(fromYM: string, toYM: string): number {
  const [fy, fm] = fromYM.split('-').map(Number);
  const [ty, tm] = toYM.split('-').map(Number);
  return (ty - fy) * 12 + (tm - fm);
}

/**
 * Backend-equivalent Metrics Service.
 * Strictly enforces Owner-only access and returns no insight data in Staff mode.
 */
export function getInsightsMetrics(
  state: AppDataState,
  query: InsightsQuery,
): InsightsServiceResponse {
  if (state.settings.active_role !== 'owner') {
    return {
      authorized: false,
      error: 'Insights are restricted to the Owner account.',
      data: null,
    };
  }

  const { dateISO: todayISO, hhmm: generatedAtHHMM } = getSAHourMinute();
  const { settings } = state;

  const clientsMap = new Map<string, Client>(state.clients.map((c) => [c.id, c]));
  const vehiclesByClient = new Map<string, VehicleCategory[]>();
  for (const v of state.vehicles) {
    const cat =
      v.category === 'compact_crossover' ? settings.compact_crossover_category : v.category;
    const arr = vehiclesByClient.get(v.client_id) ?? [];
    arr.push(cat);
    vehiclesByClient.set(v.client_id, arr);
  }

  const { startISO, endISO, label: periodLabel, compareStartISO, compareEndISO, comparisonLabel } =
    resolveDateRange(query, todayISO);

  // Exclude cancelled, rained_off, no_show strictly from revenue calculations
  const allRevenueJobs = getCompletedRevenueJobs(state.jobs).filter((j) =>
    jobMatchesFilters(j, query.filters, clientsMap),
  );

  const rangeDoneJobs = allRevenueJobs.filter((j) => {
    const d = j.scheduled_start.slice(0, 10);
    return d >= startISO && d <= endISO;
  });

  const compareDoneJobs =
    compareStartISO && compareEndISO
      ? allRevenueJobs.filter((j) => {
          const d = j.scheduled_start.slice(0, 10);
          return d >= compareStartISO && d <= compareEndISO;
        })
      : [];

  // ------------------------------------------------------------------
  // 1. OVERVIEW
  // ------------------------------------------------------------------
  const currentMonthBounds = getMonthBounds(todayISO);
  const currentDayOfMonth = Math.max(1, parseInt(todayISO.slice(8, 10), 10) || 1);
  const forecast = calculateForecastAnd14DayCash({
    clients: state.clients,
    jobs: state.jobs,
    expenses: state.expenses,
    priceCards: state.price_cards,
    settings,
    todayISO,
  });

  const monthDoneJobs = allRevenueJobs.filter((j) => {
    const d = j.scheduled_start.slice(0, 10);
    return d >= currentMonthBounds.startISO && d <= currentMonthBounds.endISO;
  });
  const monthRevenue = monthDoneJobs.reduce((s, j) => s + (j.final_price || 0), 0);
  const revenueNeeded = Math.max(1, forecast.goalLink.requiredGrossMonthly);
  const monthProgressRatio = currentDayOfMonth / Math.max(1, currentMonthBounds.daysInMonth);
  const expectedToday = Math.round(revenueNeeded * monthProgressRatio);
  const paceDelta = Math.round(monthRevenue - expectedToday);
  const goalPct = Math.round((monthRevenue / revenueNeeded) * 100);
  const todayTickPct = Math.round(monthProgressRatio * 100);
  const avgMonthWashPrice =
    monthDoneJobs.length > 0
      ? Math.round(monthRevenue / monthDoneJobs.length)
      : allRevenueJobs.length > 0
      ? Math.round(allRevenueJobs.reduce((s, j) => s + j.final_price, 0) / allRevenueJobs.length)
      : null;
  const remainingTarget = Math.max(0, revenueNeeded - monthRevenue);
  const jobsNeeded =
    avgMonthWashPrice && avgMonthWashPrice > 0
      ? Math.ceil(remainingTarget / avgMonthWashPrice)
      : null;

  const pnlCurrent = calculateProfitAndLoss({
    jobs: rangeDoneJobs,
    expenses: state.expenses,
    payments: state.payments,
    supplies: state.supplies,
    startISO,
    endISO,
  });

  const pnlCompare =
    compareStartISO && compareEndISO
      ? calculateProfitAndLoss({
          jobs: compareDoneJobs,
          expenses: state.expenses,
          payments: state.payments,
          supplies: state.supplies,
          startISO: compareStartISO,
          endISO: compareEndISO,
        })
      : null;

  const currentRevPerHour =
    pnlCurrent.totalMinutesWorked > 0
      ? Math.round((pnlCurrent.washRevenue / pnlCurrent.totalMinutesWorked) * 60)
      : null;
  const compareRevPerHour =
    pnlCompare && pnlCompare.totalMinutesWorked > 0
      ? Math.round((pnlCompare.washRevenue / pnlCompare.totalMinutesWorked) * 60)
      : null;

  const sparklines = build12PointSparklines(rangeDoneJobs, state.expenses, startISO, endISO);
  const rangeJobIds = rangeDoneJobs.map((j) => j.id);
  const rangeExpenseIds = state.expenses
    .filter((e) => e.date >= startISO && e.date <= endISO)
    .map((e) => e.id);

  const stats: SparkStatItem[] = [
    {
      key: 'revenue',
      label: 'Revenue',
      value: pnlCurrent.washRevenue,
      formattedValue: `R${pnlCurrent.washRevenue.toLocaleString('en-ZA')}`,
      delta: pnlCompare
        ? computeDelta(pnlCurrent.washRevenue, pnlCompare.washRevenue)
        : { pct: null, direction: 'flat', label: 'No compare' },
      sparkline: sparklines.revSeries,
      drilldown: {
        title: `Revenue (${periodLabel})`,
        subtitle: `${rangeDoneJobs.length} completed washes`,
        jobIds: rangeJobIds,
      },
    },
    {
      key: 'net_profit',
      label: 'Net profit',
      value: pnlCurrent.netProfit,
      formattedValue: `R${pnlCurrent.netProfit.toLocaleString('en-ZA')}`,
      delta: pnlCompare
        ? computeDelta(pnlCurrent.netProfit, pnlCompare.netProfit)
        : { pct: null, direction: 'flat', label: 'No compare' },
      sparkline: sparklines.profitSeries,
      drilldown: {
        title: `Net profit (${periodLabel})`,
        subtitle: `Revenue minus expenses`,
        jobIds: rangeJobIds,
        expenseIds: rangeExpenseIds,
      },
    },
    {
      key: 'jobs',
      label: 'Jobs',
      value: pnlCurrent.jobCount,
      formattedValue: String(pnlCurrent.jobCount),
      delta: pnlCompare
        ? computeDelta(pnlCurrent.jobCount, pnlCompare.jobCount)
        : { pct: null, direction: 'flat', label: 'No compare' },
      sparkline: sparklines.jobsSeries,
      drilldown: {
        title: `Completed washes (${periodLabel})`,
        jobIds: rangeJobIds,
      },
    },
    {
      key: 'rev_per_hour',
      label: 'Revenue / hour',
      value: currentRevPerHour,
      formattedValue: currentRevPerHour !== null ? `R${currentRevPerHour.toLocaleString('en-ZA')}/h` : '—',
      delta: pnlCompare
        ? computeDelta(currentRevPerHour, compareRevPerHour)
        : { pct: null, direction: 'flat', label: 'No compare' },
      sparkline: sparklines.hourlySeries,
      drilldown: {
        title: `Hourly rate washes (${periodLabel})`,
        subtitle: `${Math.round(pnlCurrent.totalMinutesWorked / 60)}h total wash time`,
        jobIds: rangeJobIds,
      },
    },
  ];

  const upcomingJobs = state.jobs
    .filter(
      (j) =>
        (j.status === 'scheduled' || j.status === 'in_progress') &&
        j.scheduled_start.slice(0, 10) >= todayISO,
    )
    .sort((a, b) => a.scheduled_start.localeCompare(b.scheduled_start));
  const nextUpRaw = upcomingJobs[0] ?? null;
  const nextUpClient = nextUpRaw ? clientsMap.get(nextUpRaw.client_id) : null;
  const nextUpVeh = nextUpRaw
    ? state.vehicles.find((v) => v.id === nextUpRaw.vehicle_id)
    : null;
  const nextJob = nextUpRaw
    ? {
        job: nextUpRaw,
        clientName: nextUpClient?.full_name ?? 'Client',
        street: nextUpClient?.street ?? settings.estate_name,
        vehicleLabel: nextUpVeh ? `${nextUpVeh.make} ${nextUpVeh.model}` : CATEGORY_LABELS[nextUpRaw.category],
        timeLabel: `${nextUpRaw.scheduled_start.slice(0, 10) === todayISO ? 'Today' : nextUpRaw.scheduled_start.slice(5, 10)} · ${nextUpRaw.scheduled_start.slice(11, 16)}`,
      }
    : null;

  // ------------------------------------------------------------------
  // 2. CLIENTS METRICS
  // ------------------------------------------------------------------
  const filteredClients = state.clients.filter(
    (c) => c.status !== 'lead' && clientMatchesFilters(c, query.filters, vehiclesByClient),
  );
  const filteredClientIdsSet = new Set(filteredClients.map((c) => c.id));

  const cutoff90 = addDaysToISO(todayISO, -89);
  const jobs90d = allRevenueJobs.filter((j) => {
    const d = j.scheduled_start.slice(0, 10);
    return d >= cutoff90 && d <= todayISO;
  });
  const revByClient90 = new Map<string, { revenue: number; jobIds: string[] }>();
  let total90dRevenue = 0;
  for (const j of jobs90d) {
    total90dRevenue += j.final_price || 0;
    const prev = revByClient90.get(j.client_id) ?? { revenue: 0, jobIds: [] };
    prev.revenue += j.final_price || 0;
    prev.jobIds.push(j.id);
    revByClient90.set(j.client_id, prev);
  }
  const ranked90d = Array.from(revByClient90.entries())
    .map(([cid, info]) => ({
      client: clientsMap.get(cid),
      revenue: info.revenue,
      jobIds: info.jobIds,
    }))
    .filter((x): x is { client: Client; revenue: number; jobIds: string[] } => Boolean(x.client))
    .sort((a, b) => b.revenue - a.revenue);

  const top3Entries = ranked90d.slice(0, 3).map((e) => ({
    ...e,
    pct: total90dRevenue > 0 ? Math.round((e.revenue / total90dRevenue) * 100) : 0,
  }));
  const top3Revenue = top3Entries.reduce((s, e) => s + e.revenue, 0);
  const othersRevenue = Math.max(0, total90dRevenue - top3Revenue);
  const top3Pct = total90dRevenue > 0 ? Math.round((top3Revenue / total90dRevenue) * 100) : null;
  const concBadgeTone: 'green' | 'orange' | 'red' =
    top3Pct === null || top3Pct <= 30 ? 'green' : top3Pct <= 50 ? 'orange' : 'red';
  const concBadgeLabel =
    top3Pct === null ? 'No data' : top3Pct <= 30 ? 'Balanced' : top3Pct <= 50 ? 'Moderate risk' : 'High risk';
  const othersJobIds = ranked90d.slice(3).flatMap((e) => e.jobIds);

  const dueClients: { client: Client; subtitle: string; daysOverdue: number }[] = [];
  const atRiskClients: { client: Client; reason: string; isLapsed: boolean }[] = [];
  const recurringClientIds: string[] = [];
  const atRiskClientIds: string[] = [];

  for (const c of filteredClients) {
    if (c.standing_slot !== 'none' && !c.standing_slot_paused && !c.cut_off) {
      recurringClientIds.push(c.id);
    }
    const veh = state.vehicles.find((v) => v.client_id === c.id) ?? null;
    const due = computeClientDueStatus(c, veh, null, state.jobs, settings, todayISO);
    if (due.isDue || due.isOnceOffNudge) {
      dueClients.push({
        client: c,
        subtitle:
          due.daysSinceLastWash !== null
            ? `${due.daysSinceLastWash}d since last wash`
            : `Due ${due.nextDueDate}`,
        daysOverdue: Math.max(0, due.overdueDays),
      });
    }
    const risk = evaluateChurnRisk(c, state.jobs, settings, todayISO);
    if (risk.atRisk || risk.isLapsed) {
      atRiskClientIds.push(c.id);
      atRiskClients.push({
        client: c,
        reason: risk.primaryReason ?? (risk.isLapsed ? '60+ days inactive' : 'Needs follow-up'),
        isLapsed: risk.isLapsed,
      });
    }
  }
  dueClients.sort((a, b) => b.daysOverdue - a.daysOverdue);

  const joinMonthsSet = new Set<string>();
  for (const c of filteredClients) {
    if (c.joined_date && c.joined_date.length >= 7) {
      joinMonthsSet.add(c.joined_date.slice(0, 7));
    }
  }
  const currentYM = todayISO.slice(0, 7);
  const joinMonths = Array.from(joinMonthsSet).sort().slice(-6);
  const cohorts: CohortRow[] = joinMonths.map((jm) => {
    const cohortClients = filteredClients.filter((c) => c.joined_date.startsWith(jm));
    const maxOffset = Math.min(5, Math.max(0, monthDiff(jm, currentYM)));
    const cells = Array.from({ length: 6 }, (_, offset) => {
      if (offset > maxOffset || cohortClients.length === 0) {
        return { monthOffset: offset, pct: null, activeCount: 0, clientIds: [] };
      }
      const activeIds: string[] = [];
      for (const cl of cohortClients) {
        const hadWashAtOrAfter = state.jobs.some(
          (j) =>
            j.client_id === cl.id &&
            j.status === 'done' &&
            monthDiff(jm, j.scheduled_start.slice(0, 7)) >= offset,
        );
        const isStillActiveSlot =
          offset === maxOffset &&
          cl.standing_slot !== 'none' &&
          cl.status !== 'lapsed' &&
          !cl.cut_off;
        if (hadWashAtOrAfter || isStillActiveSlot || offset === 0) {
          activeIds.push(cl.id);
        }
      }
      const pct = Math.round((activeIds.length / cohortClients.length) * 100);
      return {
        monthOffset: offset,
        pct,
        activeCount: activeIds.length,
        clientIds: activeIds,
      };
    });

    return {
      joinMonth: jm,
      label: jm,
      cohortSize: cohortClients.length,
      clientIds: cohortClients.map((c) => c.id),
      cells,
    };
  });

  const ratedJobs = rangeDoneJobs
    .filter((j) => typeof j.rating === 'number' && j.rating > 0)
    .sort((a, b) => a.scheduled_start.localeCompare(b.scheduled_start));
  const averageRating =
    ratedJobs.length > 0
      ? Math.round((ratedJobs.reduce((s, j) => s + (j.rating ?? 0), 0) / ratedJobs.length) * 10) / 10
      : null;
  const fiveStarCount = ratedJobs.filter((j) => j.rating === 5).length;
  const fiveStarPct = ratedJobs.length > 0 ? Math.round((fiveStarCount / ratedJobs.length) * 100) : null;

  const ratingMonthsMap = new Map<string, Job[]>();
  for (const j of ratedJobs) {
    const ym = j.scheduled_start.slice(0, 7);
    const arr = ratingMonthsMap.get(ym) ?? [];
    arr.push(j);
    ratingMonthsMap.set(ym, arr);
  }
  const ratingTrend = Array.from(ratingMonthsMap.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([ym, list]) => {
      const avg = Math.round((list.reduce((s, j) => s + (j.rating ?? 0), 0) / list.length) * 10) / 10;
      const fiveShare = Math.round((list.filter((j) => j.rating === 5).length / list.length) * 100);
      return { label: ym, avgRating: avg, fiveStarShare: fiveShare, jobIds: list.map((j) => j.id) };
    });

  const filteredTestimonials = state.testimonials.filter((t) =>
    filteredClientIdsSet.has(t.client_id),
  );

  // ------------------------------------------------------------------
  // 3. BUSINESS HEALTH 0-100 & NEXT BEST ACTION
  // ------------------------------------------------------------------
  const paceScore =
    expectedToday > 0 ? Math.min(25, Math.round((monthRevenue / expectedToday) * 25)) : monthRevenue > 0 ? 25 : 0;

  const activeNonLeadCount = state.clients.filter((c) => c.status !== 'lead').length;
  const healthyClientCount = state.clients.filter(
    (c) => c.status !== 'lead' && c.status !== 'at_risk' && c.status !== 'lapsed',
  ).length;
  const retentionScore =
    activeNonLeadCount > 0 ? Math.round((healthyClientCount / activeNonLeadCount) * 20) : 12;

  const allDone = getCompletedRevenueJobs(state.jobs);
  const unpaidJobs = allDone.filter((j) => getJobAmountOwed(j, state.payments) > 0);
  const oldUnpaidCount = unpaidJobs.filter((j) => getJobDaysUnpaid(j, todayISO) >= 8).length;
  const paymentScore =
    allDone.length === 0
      ? 15
      : Math.max(0, Math.round(((allDone.length - unpaidJobs.length * 0.6 - oldUnpaidCount * 1.2) / allDone.length) * 15));

  const concentrationScore =
    top3Pct === null ? 10 : top3Pct <= 30 ? 15 : top3Pct <= 50 ? 9 : 3;

  const cutoff30 = addDaysToISO(todayISO, -30);
  const recentLeadsAction = state.leads.filter((l) => l.created_date >= cutoff30 || l.sends.some((s) => s.date >= cutoff30)).length;
  const recentNewClients = state.clients.filter((c) => c.status !== 'lead' && c.joined_date >= cutoff30).length;
  const acquisitionScore = Math.min(15, recentLeadsAction * 2 + recentNewClients * 4);

  const packReadyToday = settings.pack_list_ready_date === todayISO ? 5 : 0;
  const briefingToday = settings.morning_briefing_seen_date === todayISO ? 5 : 0;
  const habitsScore = Math.min(10, packReadyToday + briefingToday + (allDone.length > 0 ? 3 : 0));

  const totalHealthScore = Math.min(
    100,
    paceScore + retentionScore + paymentScore + concentrationScore + acquisitionScore + habitsScore,
  );
  const healthLabel: 'Strong' | 'Steady' | 'Needs focus' =
    totalHealthScore >= 75 ? 'Strong' : totalHealthScore >= 50 ? 'Steady' : 'Needs focus';
  const healthTone: 'green' | 'orange' | 'red' =
    totalHealthScore >= 75 ? 'green' : totalHealthScore >= 50 ? 'orange' : 'red';

  let nextBestAction = 'Great pace across washes, cash collection and retention.';
  if (oldUnpaidCount > 0) {
    nextBestAction = `${oldUnpaidCount} unpaid ${oldUnpaidCount === 1 ? 'wash is' : 'washes are'} 8+ days overdue — send payment reminders in Money.`;
  } else if (dueClients.length > 0) {
    nextBestAction = `${dueClients.length} ${dueClients.length === 1 ? 'client is' : 'clients are'} overdue for a wash — send the rebook messages.`;
  } else if (atRiskClients.length > 0) {
    nextBestAction = `${atRiskClients.length} ${atRiskClients.length === 1 ? 'client looks' : 'clients look'} at risk — send a gentle check-in.`;
  } else if (paceDelta < 0 && jobsNeeded !== null && jobsNeeded > 0) {
    nextBestAction = `Behind monthly pace by R${Math.abs(paceDelta).toLocaleString('en-ZA')} — text ${Math.min(8, Math.max(3, state.leads.length))} leads or nudge once-off clients.`;
  } else if (top3Pct !== null && top3Pct > 45) {
    nextBestAction = `Top 3 clients make up ${top3Pct}% of revenue — convert 2 new street leads to lower concentration risk.`;
  }

  // ------------------------------------------------------------------
  // 4. MONEY INSIGHTS
  // ------------------------------------------------------------------
  const dailyPaceTarget = Math.round(revenueNeeded / Math.max(1, currentMonthBounds.daysInMonth));
  const weeklyPaceTarget = Math.round(revenueNeeded / 4.33);
  const monthlyPaceTarget = Math.round(revenueNeeded);

  const buildTrendSeries = (granularity: 'day' | 'week' | 'month'): TrendPoint[] => {
    const bucketMap = new Map<string, { rev: number; jobIds: string[]; label: string }>();

    const keyForDate = (iso: string): { key: string; label: string } => {
      if (granularity === 'day') {
        return { key: iso, label: iso.slice(5) };
      }
      if (granularity === 'week') {
        const mon = getMondayOfWeekISO(iso);
        return { key: mon, label: `W/${mon.slice(5)}` };
      }
      const ym = iso.slice(0, 7);
      return { key: ym, label: ym };
    };

    for (const j of rangeDoneJobs) {
      const d = j.scheduled_start.slice(0, 10);
      const { key, label } = keyForDate(d);
      const cur = bucketMap.get(key) ?? { rev: 0, jobIds: [], label };
      cur.rev += j.final_price || 0;
      cur.jobIds.push(j.id);
      bucketMap.set(key, cur);
    }

    const compareMap = new Map<string, number>();
    if (compareStartISO && compareEndISO) {
      for (const j of compareDoneJobs) {
        const d = j.scheduled_start.slice(0, 10);
        const { key } = keyForDate(d);
        compareMap.set(key, (compareMap.get(key) ?? 0) + (j.final_price || 0));
      }
    }
    const compareValues = Array.from(compareMap.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([, v]) => v);

    const sortedKeys = Array.from(bucketMap.keys()).sort();
    let bestRev = -1;
    let bestKey = '';
    for (const k of sortedKeys) {
      const val = bucketMap.get(k)!.rev;
      if (val > bestRev) {
        bestRev = val;
        bestKey = k;
      }
    }

    const paceLine =
      granularity === 'day'
        ? dailyPaceTarget
        : granularity === 'week'
        ? weeklyPaceTarget
        : monthlyPaceTarget;

    return sortedKeys.map((k, idx) => {
      const b = bucketMap.get(k)!;
      return {
        key: k,
        label: b.label,
        revenue: b.rev,
        compareRevenue:
          compareStartISO !== null
            ? compareValues[idx] ?? 0
            : null,
        targetPace: paceLine,
        isBest: bestRev > 0 && k === bestKey,
        jobIds: b.jobIds,
      };
    });
  };

  const totalRangeRev = rangeDoneJobs.reduce((s, j) => s + (j.final_price || 0), 0);
  const revenueByCategory = CATEGORY_ORDER.map((cat) => {
    const catJobs = rangeDoneJobs.filter((j) => j.category === cat);
    const revenue = catJobs.reduce((s, j) => s + (j.final_price || 0), 0);
    return {
      category: cat,
      label: CATEGORY_LABELS[cat],
      revenue,
      pct: totalRangeRev > 0 ? Math.round((revenue / totalRangeRev) * 100) : 0,
      avgPrice: catJobs.length > 0 ? Math.round(revenue / catJobs.length) : null,
      jobCount: catJobs.length,
      jobIds: catJobs.map((j) => j.id),
    };
  }).filter((row) => row.jobCount > 0);

  const hourlyByCategory = CATEGORY_ORDER.map((cat) => {
    const catJobs = rangeDoneJobs.filter((j) => j.category === cat);
    const revenue = catJobs.reduce((s, j) => s + (j.final_price || 0), 0);
    const mins = catJobs.reduce((s, j) => s + (j.duration_minutes || 0), 0);
    const hourlyRate = mins > 0 ? Math.round((revenue / mins) * 60) : null;
    return {
      category: cat,
      label: CATEGORY_LABELS[cat],
      hourlyRate,
      floor: settings.hourly_floor,
      belowFloor: hourlyRate !== null && hourlyRate < settings.hourly_floor,
      jobCount: catJobs.length,
      jobIds: catJobs.map((j) => j.id),
    };
  }).filter((row) => row.jobCount > 0);

  const belowFloorCategories = hourlyByCategory
    .filter((r) => r.belowFloor)
    .map((r) => r.label);

  const weekBucketsMap = new Map<
    string,
    { label: string; cashIn: number; expenses: number; jobIds: string[]; expenseIds: string[] }
  >();
  for (const j of rangeDoneJobs) {
    const d = j.scheduled_start.slice(0, 10);
    const mon = getMondayOfWeekISO(d);
    const cur = weekBucketsMap.get(mon) ?? {
      label: mon.slice(5),
      cashIn: 0,
      expenses: 0,
      jobIds: [],
      expenseIds: [],
    };
    const collected =
      j.payment_status === 'paid'
        ? j.final_price
        : j.payment_status === 'waived'
        ? 0
        : j.paid_amount ?? 0;
    cur.cashIn += collected;
    if (j.helper_present && !j.helper_paid) {
      cur.expenses += j.helper_pay_amount ?? 0;
    }
    cur.jobIds.push(j.id);
    weekBucketsMap.set(mon, cur);
  }
  for (const e of state.expenses) {
    if (e.date < startISO || e.date > endISO) continue;
    const mon = getMondayOfWeekISO(e.date);
    const cur = weekBucketsMap.get(mon) ?? {
      label: mon.slice(5),
      cashIn: 0,
      expenses: 0,
      jobIds: [],
      expenseIds: [],
    };
    cur.expenses += e.amount || 0;
    cur.expenseIds.push(e.id);
    weekBucketsMap.set(mon, cur);
  }
  const cmpWeekCash: number[] = [];
  if (compareStartISO && compareEndISO) {
    const cmpMap = new Map<string, number>();
    for (const j of compareDoneJobs) {
      const mon = getMondayOfWeekISO(j.scheduled_start.slice(0, 10));
      const collected = j.payment_status === 'paid' ? j.final_price : j.paid_amount ?? 0;
      cmpMap.set(mon, (cmpMap.get(mon) ?? 0) + collected);
    }
    Array.from(cmpMap.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .forEach(([, v]) => cmpWeekCash.push(v));
  }
  const cashVsExpensesWeekly = Array.from(weekBucketsMap.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([, b], idx) => ({
      label: b.label,
      cashIn: b.cashIn,
      expenses: b.expenses,
      netProfit: b.cashIn - b.expenses,
      compareCashIn: compareStartISO !== null ? cmpWeekCash[idx] ?? 0 : null,
      jobIds: b.jobIds,
      expenseIds: b.expenseIds,
    }));

  let b0_7 = 0;
  let b8_14 = 0;
  let b15_plus = 0;
  const unpaidJobIds: string[] = [];
  const b0_7Ids: string[] = [];
  const b8_14Ids: string[] = [];
  const b15_plusIds: string[] = [];

  for (const j of allRevenueJobs) {
    const owed = getJobAmountOwed(j, state.payments);
    if (owed <= 0) continue;
    unpaidJobIds.push(j.id);
    const days = getJobDaysUnpaid(j, todayISO);
    const bucket = getAgeingBucket(days);
    if (bucket === '0_7') {
      b0_7 += owed;
      b0_7Ids.push(j.id);
    } else if (bucket === '8_14') {
      b8_14 += owed;
      b8_14Ids.push(j.id);
    } else {
      b15_plus += owed;
      b15_plusIds.push(j.id);
    }
  }
  const paidOnCompCount = rangeDoneJobs.filter(
    (j) =>
      j.payment_status === 'paid' &&
      (!j.paid_date || j.paid_date === j.scheduled_start.slice(0, 10)),
  ).length;

  // ------------------------------------------------------------------
  // 5. GROWTH INSIGHTS
  // ------------------------------------------------------------------
  const filteredLeads = state.leads.filter((l) => {
    if (query.filters.street !== 'all') {
      if (l.street_id !== query.filters.street && l.street !== query.filters.street) return false;
    }
    return true;
  });
  const leadsInRange = filteredLeads.filter((l) => l.created_date >= startISO && l.created_date <= endISO);
  const leadScope = leadsInRange.length > 0 ? leadsInRange : filteredLeads;

  const sentLeads = leadScope.filter((l) => l.sends.length > 0);
  const repliedLeads = sentLeads.filter(
    (l) => Boolean(l.replied_at) || l.stage === 'replied' || l.stage === 'booked' || l.stage === 'client',
  );
  const bookedLeads = sentLeads.filter((l) => l.stage === 'booked' || l.stage === 'client');
  const regularLeads = bookedLeads.filter((l) => {
    const cl = l.linked_client_id ? clientsMap.get(l.linked_client_id) : null;
    return Boolean(cl && cl.standing_slot !== 'none');
  });

  const funnel = [
    {
      stage: 'Texts sent',
      count: sentLeads.length,
      conversionFromPrevPct: null,
      leadIds: sentLeads.map((l) => l.id),
    },
    {
      stage: 'Replies',
      count: repliedLeads.length,
      conversionFromPrevPct:
        sentLeads.length > 0 ? Math.round((repliedLeads.length / sentLeads.length) * 100) : null,
      leadIds: repliedLeads.map((l) => l.id),
    },
    {
      stage: 'Bookings',
      count: bookedLeads.length,
      conversionFromPrevPct:
        repliedLeads.length > 0 ? Math.round((bookedLeads.length / repliedLeads.length) * 100) : null,
      leadIds: bookedLeads.map((l) => l.id),
    },
    {
      stage: 'Regulars',
      count: regularLeads.length,
      conversionFromPrevPct:
        bookedLeads.length > 0 ? Math.round((regularLeads.length / bookedLeads.length) * 100) : null,
      leadIds: regularLeads.map((l) => l.id),
    },
  ];

  const growthAgg = computeGrowthFunnelAndAttribution({
    leads: leadScope,
    clients: filteredClients,
    jobs: rangeDoneJobs,
    settings,
  });

  const sourceAttribution = (
    ['referral', 'estate_group', 'poster', 'cold_text', 'seen_washing', 'other'] as ClientSource[]
  ).map((src) => {
    const srcNewClients = filteredClients.filter(
      (c) => c.source === src && c.joined_date >= startISO && c.joined_date <= endISO,
    );
    const srcClients = srcNewClients.length > 0 ? srcNewClients : filteredClients.filter((c) => c.source === src);
    const found = growthAgg.bySource.find((b) => b.source === src);
    return {
      source: src,
      label: CLIENT_SOURCE_LABELS[src],
      newClients: srcClients.length,
      revenue: found?.revenue ?? 0,
      cpa: srcClients.length > 0 ? found?.cpa ?? 0 : null,
      clientIds: srcClients.map((c) => c.id),
    };
  });

  const templatePerformance = growthAgg.templatePerf.map((tp) => {
    const tplObj = state.outreach_templates.find((t) => t.id === tp.templateId);
    const matchingLeadIds = leadScope
      .filter((l) => l.sends.some((s) => s.template_id === tp.templateId))
      .map((l) => l.id);
    return {
      templateLabel: tplObj?.label ?? tp.templateId,
      rateA: tp.sendsA > 0 ? tp.rateA : null,
      rateB: tp.sendsB > 0 ? tp.rateB : null,
      sendsA: tp.sendsA,
      sendsB: tp.sendsB,
      leadIds: matchingLeadIds,
    };
  });

  const windowPerformance = growthAgg.byWindow.map(([win, statsW]) => ({
    window: win,
    sent: statsW.sent,
    replied: statsW.replied,
    rate: statsW.sent > 0 ? Math.round((statsW.replied / statsW.sent) * 100) : null,
    leadIds: leadScope.map((l) => l.id),
  }));

  const joinedInRange = filteredClients.filter(
    (c) => c.joined_date >= startISO && c.joined_date <= endISO,
  );
  const newScope = joinedInRange.length > 0 ? joinedInRange : filteredClients;
  const referralNewClients = newScope.filter((c) => c.source === 'referral').length;
  const referralRatePct =
    newScope.length > 0 ? Math.round((referralNewClients / newScope.length) * 100) : null;

  const topConnectors = state.clients
    .map((c) => {
      const recs = state.referrals.filter((r) => r.referrer_client_id === c.id);
      const credited = recs.filter((r) => r.status === 'credited');
      return {
        client: c,
        count: recs.length,
        creditsEarned: credited.reduce((s, r) => s + r.credit_amount, 0),
        monthCount: getReferrerCreditedCountInMonth(state.referrals, c.id, todayISO.slice(0, 7)),
      };
    })
    .filter((x) => x.count > 0)
    .sort((a, b) => b.count - a.count || b.creditsEarned - a.creditsEarned)
    .map(({ client, count, creditsEarned }) => ({ client, count, creditsEarned }));

  const takeover = computeStreetTakeover(state.streets, state.clients);
  const streetRows = takeover.rows.map((r) => {
    const streetClients = state.clients.filter(
      (c) =>
        c.status !== 'lead' &&
        !c.cut_off &&
        (c.street_id === r.street.id || c.street.toLowerCase() === r.street.name.toLowerCase()),
    );
    const streetLeads = state.leads.filter(
      (l) => l.street_id === r.street.id || l.street.toLowerCase() === r.street.name.toLowerCase(),
    );
    return {
      streetId: r.street.id,
      name: r.street.name,
      clientCount: r.clientCount,
      leadCount: streetLeads.length,
      standsCount: r.standsCount,
      penetrationPct: r.penetrationPct,
      hasCrown: r.hasThreeBadge,
      clientIds: streetClients.map((c) => c.id),
    };
  });

  const leadPins: { id: string; name: string; street: string; x: number; y: number }[] = [];
  if (state.estate_map.has_image) {
    state.leads
      .filter((l) => l.stage !== 'client' && !l.opted_out)
      .forEach((l, idx) => {
        const streetClient = state.clients.find(
          (c) => c.street_id === l.street_id || c.street === l.street,
        );
        const anchorPin = streetClient
          ? state.estate_map.pins.find((p) => p.client_id === streetClient.id)
          : state.estate_map.pins[idx % Math.max(1, state.estate_map.pins.length)];
        if (anchorPin) {
          const angle = idx * 1.4;
          leadPins.push({
            id: l.id,
            name: l.name,
            street: l.street,
            x: Math.min(0.95, Math.max(0.05, anchorPin.x + Math.cos(angle) * 0.045)),
            y: Math.min(0.95, Math.max(0.05, anchorPin.y + Math.sin(angle) * 0.045)),
          });
        }
      });
  }

  // ------------------------------------------------------------------
  // 6. WORK INSIGHTS
  // ------------------------------------------------------------------
  const heatmapDays: DayOfWeek[] = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
  const heatBreakStartH = parseInt(settings.heat_break_start.slice(0, 2), 10) || 11;
  const heatBreakEndH = parseInt(settings.heat_break_end.slice(0, 2), 10) || 15;
  const heatmapSlots = [
    { label: '07–09', startHour: 7, endHour: 9, isHeatBreak: false },
    { label: '09–11', startHour: 9, endHour: 11, isHeatBreak: false },
    { label: '11–13', startHour: 11, endHour: 13, isHeatBreak: 11 >= heatBreakStartH && 11 < heatBreakEndH },
    { label: '13–15', startHour: 13, endHour: 15, isHeatBreak: 13 >= heatBreakStartH && 13 < heatBreakEndH },
    { label: '15–17', startHour: 15, endHour: 17, isHeatBreak: false },
    { label: '17+', startHour: 17, endHour: 20, isHeatBreak: false },
  ];

  const heatGrid = new Map<string, HeatmapCell>();
  for (const d of heatmapDays) {
    heatmapSlots.forEach((slot, sIdx) => {
      heatGrid.set(`${d}_${sIdx}`, {
        day: d,
        slotIndex: sIdx,
        slotLabel: slot.label,
        isHeatBreak: slot.isHeatBreak,
        jobsCount: 0,
        revenue: 0,
        jobIds: [],
      });
    });
  }
  for (const j of rangeDoneJobs) {
    const dow = getDayOfWeekFromISO(j.scheduled_start.slice(0, 10));
    const sIdx = getHeatmapSlot(j.scheduled_start.slice(11, 16));
    const cell = heatGrid.get(`${dow}_${sIdx}`);
    if (cell) {
      cell.jobsCount += 1;
      cell.revenue += j.final_price || 0;
      cell.jobIds.push(j.id);
    }
  }
  const heatmapCells = Array.from(heatGrid.values());
  const maxHeatJobs = heatmapCells.reduce((m, c) => Math.max(m, c.jobsCount), 0);
  const maxHeatRevenue = heatmapCells.reduce((m, c) => Math.max(m, c.revenue), 0);

  const durationSoloVsStaff = CATEGORY_ORDER.map((cat) => {
    const catJobs = rangeDoneJobs.filter((j) => j.category === cat);
    const soloJobs = catJobs.filter((j) => !j.helper_present);
    const staffJobs = catJobs.filter((j) => j.helper_present);
    const avg = (list: Job[]) =>
      list.length > 0
        ? Math.round(list.reduce((s, j) => s + (j.duration_minutes || 0), 0) / list.length)
        : null;
    return {
      category: cat,
      label: CATEGORY_LABELS[cat],
      soloAvgMins: avg(soloJobs),
      staffAvgMins: avg(staffJobs),
      soloJobIds: soloJobs.map((j) => j.id),
      staffJobIds: staffJobs.map((j) => j.id),
    };
  }).filter((d) => d.soloAvgMins !== null || d.staffAvgMins !== null);

  const staffJobsInRange = rangeDoneJobs.filter((j) => j.helper_present).length;
  const staffingSharePct =
    rangeDoneJobs.length > 0 ? Math.round((staffJobsInRange / rangeDoneJobs.length) * 100) : null;
  const staffingRiskLabel =
    staffingSharePct === null
      ? 'Log washes to measure helper dependency.'
      : staffingSharePct >= 65
      ? `High dependency: ${staffingSharePct}% of washes used a helper.`
      : staffingSharePct >= 30
      ? `Balanced mix: ${staffingSharePct}% of washes used a helper.`
      : `Low dependency: ${staffingSharePct}% of washes used a helper.`;

  const tempBandDefs = [
    { label: '< 24°C', test: (t: number) => t < 24 },
    { label: '24–31°C', test: (t: number) => t >= 24 && t <= 31 },
    { label: '32–35°C', test: (t: number) => t >= 32 && t <= 35 },
    { label: '36°C+', test: (t: number) => t >= 36 },
  ];
  const tempBands = tempBandDefs.map((b) => {
    const matching = rangeDoneJobs.filter(
      (j) => j.weather_snapshot && b.test(j.weather_snapshot.temperature),
    );
    const avgMinutes =
      matching.length > 0
        ? Math.round(matching.reduce((s, j) => s + (j.duration_minutes || 0), 0) / matching.length)
        : null;
    return {
      label: b.label,
      avgMinutes,
      jobCount: matching.length,
      jobIds: matching.map((j) => j.id),
    };
  });

  const rainedOffJobs = state.jobs.filter((j) => {
    const d = j.scheduled_start.slice(0, 10);
    return (
      j.status === 'rained_off' &&
      d >= startISO &&
      d <= endISO &&
      jobMatchesFilters(j, query.filters, clientsMap)
    );
  });
  const avgRangePrice =
    rangeDoneJobs.length > 0 ? Math.round(totalRangeRev / rangeDoneJobs.length) : avgMonthWashPrice;
  const rainLossEstimate =
    avgRangePrice !== null ? rainedOffJobs.length * avgRangePrice : 0;

  const startMs = new Date(`${startISO}T12:00:00Z`).getTime();
  const endMs = new Date(`${endISO}T12:00:00Z`).getTime();
  const rangeDaysCount = Math.max(1, Math.round((endMs - startMs) / 86400000) + 1);
  let availableWorkingDays = 0;
  for (let i = 0; i < rangeDaysCount; i++) {
    const dISO = addDaysToISO(startISO, i);
    if (
      settings.working_days.includes(getDayOfWeekFromISO(dISO)) &&
      !settings.public_holidays.includes(dISO) &&
      !settings.owner_away_dates.includes(dISO)
    ) {
      availableWorkingDays += 1;
    }
  }
  const dayStartMins =
    (parseInt(settings.day_start.slice(0, 2), 10) || 7) * 60 +
    (parseInt(settings.day_start.slice(3, 5), 10) || 30);
  const dayEndMins =
    (parseInt(settings.day_end.slice(0, 2), 10) || 17) * 60 +
    (parseInt(settings.day_end.slice(3, 5), 10) || 0);
  const breakMins =
    ((parseInt(settings.heat_break_end.slice(0, 2), 10) || 15) -
      (parseInt(settings.heat_break_start.slice(0, 2), 10) || 11)) *
    60;
  const dailyAvailableMins = Math.max(60, dayEndMins - dayStartMins - Math.max(0, breakMins));
  const availableHours = Math.round(((availableWorkingDays * dailyAvailableMins) / 60) * 10) / 10;

  const bookedMins = rangeDoneJobs.reduce(
    (s, j) => s + (j.duration_minutes || 0) + settings.setup_minutes + settings.pack_down_minutes,
    0,
  );
  const bookedHours = Math.round((bookedMins / 60) * 10) / 10;
  const utilisationPct =
    availableHours > 0 ? Math.min(100, Math.round((bookedHours / availableHours) * 100)) : null;

  const totalMaxSlots = availableWorkingDays * settings.max_jobs_per_day;
  const slotFillRatePct =
    totalMaxSlots > 0 ? Math.min(100, Math.round((rangeDoneJobs.length / totalMaxSlots) * 100)) : null;

  const jobsByDay = new Map<string, Job[]>();
  for (const j of rangeDoneJobs) {
    const d = j.scheduled_start.slice(0, 10);
    const arr = jobsByDay.get(d) ?? [];
    arr.push(j);
    jobsByDay.set(d, arr);
  }
  let idleGapsCount = 0;
  let idleGapMinutes = 0;
  for (const [, list] of jobsByDay.entries()) {
    const sorted = [...list].sort((a, b) => a.scheduled_start.localeCompare(b.scheduled_start));
    for (let i = 0; i < sorted.length - 1; i++) {
      const a = sorted[i];
      const b = sorted[i + 1];
      const aStart =
        parseInt(a.scheduled_start.slice(11, 13), 10) * 60 +
        parseInt(a.scheduled_start.slice(14, 16), 10);
      const aEnd = aStart + (a.duration_minutes || 60) + settings.pack_down_minutes;
      const bStart =
        parseInt(b.scheduled_start.slice(11, 13), 10) * 60 +
        parseInt(b.scheduled_start.slice(14, 16), 10);
      const gap = bStart - aEnd;
      if (gap >= 25 && gap <= 180) {
        idleGapsCount += 1;
        idleGapMinutes += gap;
      }
    }
  }

  const weekdayBreakdown = heatmapDays
    .map((dow) => {
      const dayJobs = rangeDoneJobs.filter(
        (j) => getDayOfWeekFromISO(j.scheduled_start.slice(0, 10)) === dow,
      );
      const rev = dayJobs.reduce((s, j) => s + (j.final_price || 0) - (j.helper_pay_amount ?? 0), 0);
      const mins = dayJobs.reduce((s, j) => s + (j.duration_minutes || 0), 0);
      return {
        dayLabel: DAY_LABELS[dow].short,
        profitPerHour: mins > 0 ? Math.round((rev / mins) * 60) : 0,
        jobsCount: dayJobs.length,
        jobIds: dayJobs.map((j) => j.id),
      };
    })
    .filter((w) => w.jobsCount > 0);
  const bestWeekday =
    [...weekdayBreakdown].sort((a, b) => b.profitPerHour - a.profitPerHour)[0] ?? null;

  const supplyItems = state.supplies
    .filter((s) => s.active)
    .map((item) => ({
      item,
      remainingWashes: getSupplyRemainingWashes(item),
      lowStock: item.quantity <= item.reorder_level,
    }))
    .sort((a, b) => a.remainingWashes - b.remainingWashes);

  return {
    authorized: true,
    error: null,
    data: {
      generatedAtHHMM,
      periodLabel,
      comparisonLabel,
      startISO,
      endISO,
      compareStartISO,
      compareEndISO,
      filteredDoneJobsCount: rangeDoneJobs.length,
      overview: {
        goalRing: {
          monthLabel: currentMonthBounds.label,
          monthRevenue,
          revenueNeeded,
          expectedToday,
          paceDelta,
          pct: goalPct,
          todayTickPct,
          avgJobPrice: avgMonthWashPrice,
          jobsNeeded,
          monthJobIds: monthDoneJobs.map((j) => j.id),
        },
        stats,
        health: {
          totalScore: totalHealthScore,
          label: healthLabel,
          tone: healthTone,
          breakdown: [
            { key: 'pace', label: 'Revenue pace', score: paceScore, max: 25, detail: `${goalPct}% of monthly revenue goal` },
            { key: 'retention', label: 'Retention', score: retentionScore, max: 20, detail: `${healthyClientCount} of ${activeNonLeadCount} clients healthy` },
            { key: 'payment', label: 'Payment health', score: paymentScore, max: 15, detail: `${unpaidJobs.length} unpaid washes` },
            { key: 'concentration', label: 'Concentration risk', score: concentrationScore, max: 15, detail: top3Pct !== null ? `${top3Pct}% in top 3 clients` : 'No 90d revenue yet' },
            { key: 'acquisition', label: 'Acquisition momentum', score: acquisitionScore, max: 15, detail: `${recentLeadsAction} active leads · ${recentNewClients} new clients` },
            { key: 'habits', label: 'Habits', score: habitsScore, max: 10, detail: packReadyToday ? 'Pack checklist done today' : 'Check pack list before starting' },
          ],
          nextBestAction,
        },
        nextJob,
      },
      money: {
        trendByGranularity: {
          day: buildTrendSeries('day'),
          week: buildTrendSeries('week'),
          month: buildTrendSeries('month'),
        },
        revenueByCategory,
        hourlyByCategory,
        hourlyFloor: settings.hourly_floor,
        belowFloorCategories,
        cashVsExpensesWeekly,
        outstandingAgeing: {
          totalOwed: b0_7 + b8_14 + b15_plus,
          b0_7,
          b8_14,
          b15_plus,
          unpaidJobIds,
          b0_7Ids,
          b8_14Ids,
          b15_plusIds,
          paidOnCompletionPct:
            rangeDoneJobs.length > 0
              ? Math.round((paidOnCompCount / rangeDoneJobs.length) * 100)
              : null,
          doneCount: rangeDoneJobs.length,
        },
      },
      clients: {
        concentration: {
          total90dRevenue,
          top3Revenue,
          othersRevenue,
          top3Pct,
          badgeLabel: concBadgeLabel,
          badgeTone: concBadgeTone,
          topClients: top3Entries,
          othersJobIds,
          hasData: total90dRevenue > 0,
        },
        recurringBase: forecast.recurringBaseMonthly,
        recurringClientIds,
        revenueAtRisk: forecast.revenueAtRisk,
        atRiskClientIds,
        cohorts,
        dueClients,
        atRiskClients,
        ratings: {
          averageRating,
          fiveStarPct,
          ratedCount: ratedJobs.length,
          testimonialsCount: filteredTestimonials.length,
          trend: ratingTrend,
          testimonials: filteredTestimonials,
        },
      },
      growth: {
        funnel,
        sourceAttribution,
        templatePerformance,
        windowPerformance,
        referrals: {
          referralRatePct,
          referralNewClients,
          totalNewClients: newScope.length,
          topConnectors,
        },
        streetTakeover: {
          hasEstateMap: state.estate_map.has_image,
          streets: streetRows,
          nextTargetName: takeover.nextTarget?.street.name ?? null,
          leadPins,
        },
      },
      work: {
        heatmap: {
          days: heatmapDays,
          slots: heatmapSlots,
          cells: heatmapCells,
          maxJobs: maxHeatJobs,
          maxRevenue: maxHeatRevenue,
          totalDoneInRange: rangeDoneJobs.length,
        },
        durationSoloVsStaff,
        staffingSharePct,
        staffingRiskLabel,
        heatEffect: {
          bands: tempBands,
          rainedOffCount: rainedOffJobs.length,
          avgWashPrice: avgRangePrice,
          rainLossEstimate,
          rainedOffJobIds: rainedOffJobs.map((j) => j.id),
        },
        capacity: {
          utilisationPct,
          slotFillRatePct,
          idleGapsCount,
          idleGapMinutes,
          bookedHours,
          availableHours,
          bestWeekday: bestWeekday
            ? {
                dayLabel: bestWeekday.dayLabel,
                profitPerHour: bestWeekday.profitPerHour,
                jobsCount: bestWeekday.jobsCount,
              }
            : null,
          weekdayBreakdown,
        },
        supplies: {
          items: supplyItems,
          costPerWash: Math.round(getCostPerWash(state.supplies)),
        },
      },
    },
  };
}
