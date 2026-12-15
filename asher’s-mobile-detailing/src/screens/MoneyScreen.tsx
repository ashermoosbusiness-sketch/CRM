import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  Check,
  Download,
  FileText,
  Landmark,
  MessageCircle,
  Package,
  Plus,
  Printer,
  Receipt,
  Trash2,
  UserCheck,
  Wrench,
} from 'lucide-react';
import { ReceiptSheet } from '../components/ReceiptSheet';
import { WhatsAppPreviewSheet } from '../components/WhatsAppPreviewSheet';
import {
  BottomSheet,
  Button,
  EmptyState,
  InsetGroup,
  InsetRow,
  MoneyInput,
  PageHeader,
  ProgressRing,
  SegmentedControl,
  SelectableChips,
  Sparkline,
  Stat,
  StatusBadge,
  Stepper,
  Switch,
} from '../components/ui';
import { useApp } from '../store/AppContext';
import type {
  Client,
  ExpenseCategory,
  Job,
  PaymentMethod,
  SupplyItem,
  VehicleCategory,
} from '../types/domain';
import {
  calculateBucketsSplit,
  calculateEquipmentPayback,
  calculateForecastAnd14DayCash,
  calculateHelperStats,
  calculateProfitAndLoss,
  comparePriceHistoryImpact,
  estimateSATax,
  EXPENSE_CATEGORIES,
  EXPENSE_CATEGORY_LABELS,
  formatReceiptNumber,
  getAgeingBucket,
  getCompletedRevenueJobs,
  getCostPerWash,
  getJobAmountOwed,
  getJobDaysUnpaid,
  getJobPaidAmount,
  getReminderStepInfo,
  getSATaxYearRange,
  getSupplyRemainingWashes,
  simulatePricing,
  type AgeingBucketKey,
} from '../utils/finance';
import {
  addDaysToISO,
  compressPhotoFile,
  formatFriendlyDate,
  formatWhatsAppUrl,
  formatZAR,
  getTodayISO,
} from '../utils/format';
import { CATEGORY_LABELS, CATEGORY_ORDER, getPriceForCategory } from '../utils/pricing';

interface MoneyScreenProps {
  onOpenPrices: () => void;
  onBack?: () => void;
  backLabel?: string;
}

type MoneySubTab = 'overview' | 'owed' | 'pnl' | 'costs' | 'pricing';

function getMonthBounds(monthYM: string): { startISO: string; endISO: string; label: string } {
  const [yStr, mStr] = monthYM.split('-');
  const y = parseInt(yStr, 10) || 2027;
  const m = parseInt(mStr, 10) || 1;
  const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const startISO = `${y}-${String(m).padStart(2, '0')}-01`;
  const endISO = `${y}-${String(m).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;
  const label = new Date(`${startISO}T12:00:00Z`).toLocaleDateString('en-ZA', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });
  return { startISO, endISO, label };
}

function shiftMonthYM(monthYM: string, delta: number): string {
  const [yStr, mStr] = monthYM.split('-');
  const y = parseInt(yStr, 10) || 2027;
  const m = (parseInt(mStr, 10) || 1) - 1 + delta;
  const d = new Date(Date.UTC(y, m, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

export const MoneyScreen: React.FC<MoneyScreenProps> = ({
  onOpenPrices,
  onBack,
  backLabel = 'Insights',
}) => {
  const {
    state,
    updateSettings,
    markJobPaid,
    recordPaymentReminderSent,
    cutoffUnpaidClient,
    addExpense,
    deleteExpense,
    upsertSupply,
    deleteSupply,
    addEquipmentWishlist,
    markEquipmentBought,
    deleteEquipmentItem,
    updateHelper,
    markHelperJobsPaid,
    markCashBanked,
    exportAccountantTaxCSV,
    showToast,
  } = useApp();

  // Owner-only enforcement: never render money data in Staff view
  const isStaff = state.settings.active_role === 'staff';
  const todayISO = getTodayISO();
  const currentMonthYM = todayISO.slice(0, 7);

  const [tab, setTab] = useState<MoneySubTab>('overview');
  const [selectedMonth, setSelectedMonth] = useState<string>(currentMonthYM);
  const [ageingFilter, setAgeingFilter] = useState<'all' | AgeingBucketKey>('all');
  const [dismissedCutoffModal, setDismissedCutoffModal] = useState(false);

  // Payment marking sheet
  const [paySheetJob, setPaySheetJob] = useState<Job | null>(null);
  const [payAmount, setPayAmount] = useState<number>(0);
  const [payMethod, setPayMethod] = useState<PaymentMethod>('eft');
  const [payRef, setPayRef] = useState<string>('');
  const [payPartial, setPayPartial] = useState<boolean>(false);

  // WhatsApp reminder preview sheet
  const [reminderModal, setReminderModal] = useState<{
    job: Job;
    client: Client;
    step: number;
    text: string;
    templateKey: string;
  } | null>(null);

  // Receipt & statement sheets
  const [receiptJob, setReceiptJob] = useState<Job | null>(null);
  const [receiptSearch, setReceiptSearch] = useState('');
  const [statementOpen, setStatementOpen] = useState(false);
  const [statementClientId, setStatementClientId] = useState<string>('');
  const [statementMonth, setStatementMonth] = useState<string>(currentMonthYM);

  // Quick-add expense sheet
  const [expenseOpen, setExpenseOpen] = useState(false);
  const [expCategory, setExpCategory] = useState<ExpenseCategory>('soap_chemicals');
  const [expAmount, setExpAmount] = useState<number>(0);
  const [expSupplier, setExpSupplier] = useState<string>('');
  const [expDate, setExpDate] = useState<string>(todayISO);
  const [expNotes, setExpNotes] = useState<string>('');
  const [expRecurring, setExpRecurring] = useState<boolean>(false);
  const [expFreq, setExpFreq] = useState<'weekly' | 'monthly'>('monthly');
  const [expPhoto, setExpPhoto] = useState<string | null>(null);
  const [expRestockId, setExpRestockId] = useState<string>('');
  const [expRestockQty, setExpRestockQty] = useState<number>(1);
  const receiptFileRef = useRef<HTMLInputElement>(null);

  // Supplies add/edit sheet
  const [supplyOpen, setSupplyOpen] = useState(false);
  const [editSupplyId, setEditSupplyId] = useState<string | null>(null);
  const [supName, setSupName] = useState('');
  const [supUnit, setSupUnit] = useState('bottle');
  const [supQty, setSupQty] = useState<number>(1);
  const [supUnitCost, setSupUnitCost] = useState<number>(120);
  const [supWashesPerUnit, setSupWashesPerUnit] = useState<number>(20);
  const [supReorderLevel, setSupReorderLevel] = useState<number>(0.5);

  // Equipment add sheet
  const [gearOpen, setGearOpen] = useState(false);
  const [gearName, setGearName] = useState('');
  const [gearCost, setGearCost] = useState<number>(1500);
  const [gearMinsSaved, setGearMinsSaved] = useState<number>(10);
  const [gearPremium, setGearPremium] = useState<number>(0);

  // Bank cash sheet
  const [bankSheetOpen, setBankSheetOpen] = useState(false);
  const [bankAmount, setBankAmount] = useState<number>(0);

  // 14-day calendar toggle
  const [showCalendarDays, setShowCalendarDays] = useState(false);

  // SA Tax year selector
  const currentTaxRange = useMemo(() => getSATaxYearRange(todayISO), [todayISO]);
  const [taxStartYearOffset, setTaxStartYearOffset] = useState<0 | -1>(0);
  const selectedTaxRange = useMemo(() => {
    if (taxStartYearOffset === 0) return currentTaxRange;
    const prevRef = `${parseInt(currentTaxRange.startISO.slice(0, 4), 10) - 1}-06-01`;
    return getSATaxYearRange(prevRef);
  }, [currentTaxRange, taxStartYearOffset]);

  // Price simulator state
  const [simStandard, setSimStandard] = useState<Record<VehicleCategory, number>>(() => {
    const out = {} as Record<VehicleCategory, number>;
    for (const cat of CATEGORY_ORDER) {
      out[cat] = getPriceForCategory(cat, state.price_cards, state.settings, '2027-01-01').standard;
    }
    return out;
  });
  const [simRegular, setSimRegular] = useState<Record<VehicleCategory, number>>(() => {
    const out = {} as Record<VehicleCategory, number>;
    for (const cat of CATEGORY_ORDER) {
      out[cat] = getPriceForCategory(cat, state.price_cards, state.settings, '2027-01-01').regular;
    }
    return out;
  });
  const [simChurnPct, setSimChurnPct] = useState<number>(5);
  const [loseOneRegular, setLoseOneRegular] = useState<boolean>(false);

  // Derived data
  const monthBounds = useMemo(() => getMonthBounds(selectedMonth), [selectedMonth]);

  const monthPnL = useMemo(
    () =>
      calculateProfitAndLoss({
        jobs: state.jobs,
        expenses: state.expenses,
        payments: state.payments,
        supplies: state.supplies,
        startISO: monthBounds.startISO,
        endISO: monthBounds.endISO,
      }),
    [monthBounds.endISO, monthBounds.startISO, state.expenses, state.jobs, state.payments, state.supplies],
  );

  // Sparkline last 5 weeks revenue
  const weeklySparkline = useMemo(() => {
    const done = getCompletedRevenueJobs(state.jobs);
    const vals: number[] = [];
    for (let w = 4; w >= 0; w--) {
      const end = addDaysToISO(todayISO, -w * 7);
      const start = addDaysToISO(end, -6);
      const sum = done
        .filter((j) => {
          const d = j.scheduled_start.slice(0, 10);
          return d >= start && d <= end;
        })
        .reduce((s, j) => s + j.final_price, 0);
      vals.push(sum);
    }
    return vals;
  }, [state.jobs, todayISO]);

  // Unbanked cash
  const totalCashCollectedAllTime = useMemo(
    () =>
      state.payments
        .filter((p) => p.method === 'cash')
        .reduce((s, p) => s + (p.amount || 0), 0),
    [state.payments],
  );
  const cashInHand = Math.max(0, totalCashCollectedAllTime - (state.settings.cash_banked_total || 0));

  // Unpaid jobs & ageing
  const unpaidRows = useMemo(() => {
    return getCompletedRevenueJobs(state.jobs)
      .map((job) => {
        const owed = getJobAmountOwed(job, state.payments);
        if (owed <= 0) return null;
        const client = state.clients.find((c) => c.id === job.client_id);
        const vehicle = state.vehicles.find((v) => v.id === job.vehicle_id);
        const vehicleLabel = vehicle
          ? `${vehicle.make} ${vehicle.model}`
          : CATEGORY_LABELS[job.category];
        const daysUnpaid = getJobDaysUnpaid(job, todayISO);
        const bucket = getAgeingBucket(daysUnpaid);
        const reminder = getReminderStepInfo(
          job,
          client,
          vehicleLabel,
          owed,
          state.settings,
          todayISO,
        );
        return { job, owed, paid: getJobPaidAmount(job, state.payments), client, vehicleLabel, daysUnpaid, bucket, reminder };
      })
      .filter((x): x is NonNullable<typeof x> => x !== null)
      .sort((a, b) => b.daysUnpaid - a.daysUnpaid);
  }, [state.clients, state.jobs, state.payments, state.settings, state.vehicles, todayISO]);

  const ageingTotals = useMemo(() => {
    let b0_7 = 0;
    let b8_14 = 0;
    let b15_plus = 0;
    let count0_7 = 0;
    let count8_14 = 0;
    let count15_plus = 0;
    for (const r of unpaidRows) {
      if (r.bucket === '0_7') {
        b0_7 += r.owed;
        count0_7 += 1;
      } else if (r.bucket === '8_14') {
        b8_14 += r.owed;
        count8_14 += 1;
      } else {
        b15_plus += r.owed;
        count15_plus += 1;
      }
    }
    return {
      total: b0_7 + b8_14 + b15_plus,
      b0_7,
      b8_14,
      b15_plus,
      count0_7,
      count8_14,
      count15_plus,
    };
  }, [unpaidRows]);

  const cutoffAlertClients = useMemo(() => {
    const seen = new Set<string>();
    const list: { client: Client; owed: number; remindersSent: number; job: Job }[] = [];
    for (const r of unpaidRows) {
      if (r.reminder.shouldSuggestCutoff && r.client && !seen.has(r.client.id)) {
        seen.add(r.client.id);
        list.push({
          client: r.client,
          owed: r.owed,
          remindersSent: r.reminder.remindersSentCount,
          job: r.job,
        });
      }
    }
    return list;
  }, [unpaidRows]);

  const filteredUnpaidRows = useMemo(
    () =>
      ageingFilter === 'all'
        ? unpaidRows
        : unpaidRows.filter((r) => r.bucket === ageingFilter),
    [ageingFilter, unpaidRows],
  );

  // Money buckets (Rule of thirds by default)
  const collectedInMonth = monthPnL.cashReceived + monthPnL.eftReceived + monthPnL.otherReceived;
  const bucketsSplit = useMemo(
    () => calculateBucketsSplit(collectedInMonth, state.settings.money_buckets),
    [collectedInMonth, state.settings.money_buckets],
  );

  // Safe to withdraw this week = owner share of last 7 days collected minus unpaid helper pay & upcoming 7-day recurring expenses
  const last7DaysStart = addDaysToISO(todayISO, -6);
  const last7Collected = useMemo(
    () =>
      state.payments
        .filter((p) => p.date >= last7DaysStart && p.date <= todayISO)
        .reduce((s, p) => s + p.amount, 0),
    [last7DaysStart, state.payments, todayISO],
  );
  const helperStats = useMemo(
    () => calculateHelperStats(state.jobs, state.helpers),
    [state.helpers, state.jobs],
  );
  const forecast = useMemo(
    () =>
      calculateForecastAnd14DayCash({
        clients: state.clients,
        jobs: state.jobs,
        expenses: state.expenses,
        priceCards: state.price_cards,
        settings: state.settings,
        todayISO,
      }),
    [state.clients, state.expenses, state.jobs, state.price_cards, state.settings, todayISO],
  );
  const upcoming7DayOut = useMemo(
    () => forecast.calendar.slice(0, 7).reduce((s, d) => s + d.expectedOut, 0),
    [forecast.calendar],
  );
  const ownerPct = state.settings.money_buckets.owner_pay_pct || 34;
  const safeToWithdrawWeek = Math.max(
    0,
    Math.round((last7Collected * ownerPct) / 100) - Math.round(helperStats.amountOwed * 0.5) - Math.round(upcoming7DayOut * 0.34),
  );

  // Tips top tippers in selected month
  const topTippers = useMemo(() => {
    const byClient = new Map<string, number>();
    for (const j of getCompletedRevenueJobs(state.jobs)) {
      const d = j.scheduled_start.slice(0, 10);
      if (d >= monthBounds.startISO && d <= monthBounds.endISO && j.tip > 0) {
        byClient.set(j.client_id, (byClient.get(j.client_id) || 0) + j.tip);
      }
    }
    return Array.from(byClient.entries())
      .map(([cid, tip]) => ({
        client: state.clients.find((c) => c.id === cid),
        tip,
      }))
      .sort((a, b) => b.tip - a.tip)
      .slice(0, 3);
  }, [monthBounds.endISO, monthBounds.startISO, state.clients, state.jobs]);

  // Tax summary
  const taxPnL = useMemo(
    () =>
      calculateProfitAndLoss({
        jobs: state.jobs,
        expenses: state.expenses,
        payments: state.payments,
        supplies: state.supplies,
        startISO: selectedTaxRange.startISO,
        endISO: selectedTaxRange.endISO,
      }),
    [selectedTaxRange.endISO, selectedTaxRange.startISO, state.expenses, state.jobs, state.payments, state.supplies],
  );
  const taxEstimate = useMemo(() => estimateSATax(taxPnL.netProfit), [taxPnL.netProfit]);

  // Supplies metrics
  const costPerWash = useMemo(() => getCostPerWash(state.supplies), [state.supplies]);
  const lowStockSupplies = useMemo(
    () => state.supplies.filter((s) => s.active && s.quantity <= s.reorder_level),
    [state.supplies],
  );

  // Receipts archive
  const receiptJobs = useMemo(() => {
    const q = receiptSearch.trim().toLowerCase();
    return getCompletedRevenueJobs(state.jobs)
      .filter((j) => {
        if (!q) return true;
        const cl = state.clients.find((c) => c.id === j.client_id);
        const recNo = (j.receipt_number ?? formatReceiptNumber(1, j.scheduled_start)).toLowerCase();
        return (
          recNo.includes(q) ||
          (cl?.full_name.toLowerCase().includes(q) ?? false) ||
          (cl?.preferred_name.toLowerCase().includes(q) ?? false)
        );
      })
      .sort((a, b) => b.scheduled_start.localeCompare(a.scheduled_start))
      .slice(0, 20);
  }, [receiptSearch, state.clients, state.jobs]);

  // Monthly statement calculation
  const effectiveStatementClientId = statementClientId || state.clients[0]?.id || '';
  const statementClient = state.clients.find((c) => c.id === effectiveStatementClientId) ?? null;
  const statementBounds = useMemo(() => getMonthBounds(statementMonth), [statementMonth]);
  const statementJobs = useMemo(() => {
    if (!statementClient) return [];
    return getCompletedRevenueJobs(state.jobs)
      .filter((j) => {
        const d = j.scheduled_start.slice(0, 10);
        return (
          j.client_id === statementClient.id &&
          d >= statementBounds.startISO &&
          d <= statementBounds.endISO
        );
      })
      .sort((a, b) => a.scheduled_start.localeCompare(b.scheduled_start));
  }, [statementBounds.endISO, statementBounds.startISO, statementClient, state.jobs]);

  const statementTotals = useMemo(() => {
    const billed = statementJobs.reduce((s, j) => s + j.final_price, 0);
    const paid = statementJobs.reduce((s, j) => s + getJobPaidAmount(j, state.payments), 0);
    const owed = Math.max(0, billed - paid);
    return { billed, paid, owed };
  }, [state.payments, statementJobs]);

  const statementWhatsAppText = useMemo(() => {
    if (!statementClient) return '';
    const bank = state.settings.bank_details;
    const lines = [
      `Hi ${statementClient.preferred_name}, here is your ${statementBounds.label} statement from ${state.settings.business_name}:`,
      ...statementJobs.map((j) => {
        const owed = getJobAmountOwed(j, state.payments);
        return `- ${j.scheduled_start.slice(0, 10)}: ${CATEGORY_LABELS[j.category]} ${formatZAR(j.final_price)} (${owed > 0 ? `${formatZAR(owed)} due` : 'Paid'})`;
      }),
      `Total billed: ${formatZAR(statementTotals.billed)}`,
      `Paid: ${formatZAR(statementTotals.paid)}`,
      `Balance due: ${formatZAR(statementTotals.owed)}`,
    ];
    if (statementTotals.owed > 0 && bank.bank_name && bank.account_number) {
      lines.push(
        `EFT: ${bank.bank_name} · ${bank.account_holder || state.settings.business_name} · Acc ${bank.account_number}${
          bank.branch_code ? ` · Branch ${bank.branch_code}` : ''
        }`,
      );
    }
    return lines.join('\n');
  }, [state.payments, state.settings.bank_details, state.settings.business_name, statementBounds.label, statementClient, statementJobs, statementTotals]);

  // Price simulation
  const priceSimResult = useMemo(
    () =>
      simulatePricing({
        jobs: state.jobs,
        clients: state.clients,
        priceCards: state.price_cards,
        settings: state.settings,
        todayISO,
        proposedStandard: simStandard,
        proposedRegular: simRegular,
        churnPctOnIncrease: simChurnPct,
        loseRegularCount: loseOneRegular ? 1 : 0,
      }),
    [loseOneRegular, simChurnPct, simRegular, simStandard, state.clients, state.jobs, state.price_cards, state.settings, todayISO],
  );

  // Target progress
  const targetRatio =
    state.settings.monthly_take_home_target > 0
      ? Math.min(1, Math.max(0, monthPnL.netProfit / state.settings.monthly_take_home_target))
      : 0;
  const primaryHelper = state.helpers.find((h) => h.active) ?? state.helpers[0] ?? null;

  if (isStaff) {
    return null;
  }

  const openMarkPaidSheet = (job: Job) => {
    const owed = getJobAmountOwed(job, state.payments);
    const cl = state.clients.find((c) => c.id === job.client_id);
    setPaySheetJob(job);
    setPayAmount(owed);
    setPayPartial(false);
    setPayMethod(
      cl?.usual_payment_method && cl.usual_payment_method !== 'unknown'
        ? cl.usual_payment_method
        : 'eft',
    );
    setPayRef('');
  };

  const handleSavePayment = () => {
    if (!paySheetJob) return;
    const owed = getJobAmountOwed(paySheetJob, state.payments);
    const amount = payPartial ? Math.min(owed, Math.max(1, payAmount)) : owed;
    markJobPaid(paySheetJob.id, {
      method: payMethod,
      amount,
      reference: payRef.trim() || undefined,
    });
    setPaySheetJob(null);
  };

  const openAddExpense = (preset?: { category?: ExpenseCategory; amount?: number; supplier?: string; restockId?: string; notes?: string }) => {
    setExpCategory(preset?.category ?? 'soap_chemicals');
    setExpAmount(preset?.amount ?? 0);
    setExpSupplier(preset?.supplier ?? '');
    setExpDate(todayISO);
    setExpNotes(preset?.notes ?? '');
    setExpRecurring(false);
    setExpFreq('monthly');
    setExpPhoto(null);
    setExpRestockId(preset?.restockId ?? '');
    setExpRestockQty(1);
    setExpenseOpen(true);
  };

  const handleReceiptPhotoPick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await compressPhotoFile(file);
      setExpPhoto(dataUrl);
    } catch {
      showToast('Could not read receipt photo');
    }
    e.target.value = '';
  };

  const handleSaveExpense = () => {
    if (expAmount <= 0) {
      showToast('Enter an expense amount');
      return;
    }
    addExpense({
      date: expDate,
      category: expCategory,
      amount: expAmount,
      supplier: expSupplier.trim() || EXPENSE_CATEGORY_LABELS[expCategory],
      notes: expNotes.trim(),
      recurring: expRecurring,
      recurring_frequency: expRecurring ? expFreq : null,
      receipt_photo: expPhoto,
      restock_supply_id: expRestockId || null,
      restock_qty: expRestockId ? expRestockQty : undefined,
    });
    setExpenseOpen(false);
  };

  const openSupplyModal = (item?: SupplyItem) => {
    if (item) {
      setEditSupplyId(item.id);
      setSupName(item.name);
      setSupUnit(item.unit);
      setSupQty(item.quantity);
      setSupUnitCost(item.unit_cost);
      setSupWashesPerUnit(item.washes_per_unit);
      setSupReorderLevel(item.reorder_level);
    } else {
      setEditSupplyId(null);
      setSupName('');
      setSupUnit('bottle');
      setSupQty(1);
      setSupUnitCost(120);
      setSupWashesPerUnit(20);
      setSupReorderLevel(0.5);
    }
    setSupplyOpen(true);
  };

  const handleSaveSupply = () => {
    if (!supName.trim()) {
      showToast('Enter a supply name');
      return;
    }
    upsertSupply({
      id: editSupplyId ?? undefined,
      name: supName.trim(),
      unit: supUnit.trim() || 'unit',
      quantity: Math.max(0, supQty),
      unit_cost: Math.max(0, supUnitCost),
      washes_per_unit: Math.max(1, supWashesPerUnit),
      reorder_level: Math.max(0, supReorderLevel),
      active: true,
    });
    setSupplyOpen(false);
  };

  const handleSaveGear = () => {
    if (!gearName.trim() || gearCost <= 0) {
      showToast('Enter equipment name and cost');
      return;
    }
    addEquipmentWishlist({
      name: gearName.trim(),
      cost: gearCost,
      minutes_saved_per_job: gearMinsSaved,
      price_premium_unlocked: gearPremium,
    });
    setGearOpen(false);
    setGearName('');
  };

  return (
    <div className="min-h-[100dvh] pb-28 md:pb-12 animate-ios-slide">
      <PageHeader
        title="Money"
        backLabel={onBack ? backLabel : undefined}
        onBack={onBack}
        rightAction={
          <Button
            variant="tinted"
            className="!h-[36px] !px-3 !text-[14px]"
            icon={<Plus className="w-4 h-4" />}
            onClick={() => openAddExpense()}
          >
            Expense
          </Button>
        }
      />

      <div className="px-4 max-w-[960px] mx-auto space-y-5">
        {/* Sub-navigation */}
        <div className="overflow-x-auto pb-1">
          <SelectableChips
            options={[
              { value: 'overview', label: 'Overview' },
              {
                value: 'owed',
                label: unpaidRows.length > 0 ? `Owed (${unpaidRows.length})` : 'Owed',
              },
              { value: 'pnl', label: 'P&L & Tax' },
              { value: 'costs', label: 'Costs & Gear' },
              { value: 'pricing', label: 'Pricing' },
            ]}
            value={tab}
            onChange={(v: MoneySubTab) => setTab(v)}
          />
        </div>

        {/* 2-Reminder Unpaid Client Cutoff Alert */}
        {cutoffAlertClients.length > 0 && !dismissedCutoffModal && (
          <div className="p-4 rounded-[16px] bg-[#FF3B30]/12 border border-[#FF3B30]/35 space-y-3">
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="w-5 h-5 text-[#FF3B30] shrink-0 mt-0.5" />
              <div className="min-w-0 flex-1">
                <div className="text-[15px] font-semibold text-[#D70015] dark:text-[#FF453A]">
                  Time to let go of {cutoffAlertClients.length === 1 ? cutoffAlertClients[0].client.preferred_name : `${cutoffAlertClients.length} unpaid clients`}
                </div>
                <p className="text-[13px] text-[var(--text-secondary)] mt-0.5">
                  {cutoffAlertClients[0].remindersSent} reminders sent without payment ({formatZAR(cutoffAlertClients[0].owed)} owed). Your rule cuts off clients after 2 unpaid reminders.
                </p>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              {cutoffAlertClients.map((item) => (
                <Button
                  key={item.client.id}
                  variant="destructive"
                  className="!h-[38px] !px-3.5 !text-[14px]"
                  onClick={() => cutoffUnpaidClient(item.client.id)}
                >
                  Cut off {item.client.preferred_name}
                </Button>
              ))}
              <Button
                variant="plain"
                className="!h-[38px] !px-3 !text-[14px]"
                onClick={() => setDismissedCutoffModal(true)}
              >
                Dismiss
              </Button>
            </div>
          </div>
        )}

        {/* ==================== OVERVIEW TAB ==================== */}
        {tab === 'overview' && (
          <div className="space-y-6">
            {/* Monthly target + Goal link */}
            <InsetGroup
              header="Monthly take-home and goal link"
              footer={`To clear ${formatZAR(forecast.goalLink.takeHomeTarget)} take-home plus ${formatZAR(forecast.goalLink.monthlyExpenseBaseline)} monthly costs, aim for ${formatZAR(forecast.goalLink.requiredGrossMonthly)} gross (~${forecast.goalLink.washesNeededPerMonth} washes/month, ${forecast.goalLink.washesNeededPerWeek}/week, or ~${forecast.goalLink.regularsNeeded} regular clients).`}
            >
              <div className="p-4 flex items-center justify-between gap-4 bg-[var(--bg-surface)]">
                <div className="flex items-center gap-4">
                  <ProgressRing
                    progress={targetRatio}
                    size={58}
                    strokeWidth={5}
                    label={`${Math.round(targetRatio * 100)}%`}
                  />
                  <Stat
                    value={formatZAR(monthPnL.netProfit)}
                    label={`net profit of ${formatZAR(state.settings.monthly_take_home_target)} target`}
                    delta={
                      monthPnL.washRevenue > 0
                        ? `${formatZAR(monthPnL.washRevenue)} gross`
                        : undefined
                    }
                    deltaTone={monthPnL.netProfit >= 0 ? 'positive' : 'negative'}
                  />
                </div>
                <Sparkline values={weeklySparkline} />
              </div>
              <InsetRow
                title="Paid on completion"
                subtitle="Target 100%"
                trailingValue={
                  <span
                    className={`tabular-nums font-semibold ${
                      monthPnL.paidOnCompletionPct >= 95
                        ? 'text-[#34C759]'
                        : monthPnL.paidOnCompletionPct >= 75
                        ? 'text-[#FF9500]'
                        : 'text-[#FF3B30]'
                    }`}
                  >
                    {monthPnL.paidOnCompletionPct}%
                  </span>
                }
              />
              <InsetRow
                title="Outstanding owed"
                subtitle={`${unpaidRows.length} ${unpaidRows.length === 1 ? 'job' : 'jobs'} unpaid`}
                chevron
                onClick={() => setTab('owed')}
                trailingValue={
                  <span
                    className={`tabular-nums font-semibold ${
                      ageingTotals.total === 0
                        ? 'text-[#34C759]'
                        : ageingTotals.b8_14 + ageingTotals.b15_plus > 0
                        ? 'text-[#FF3B30]'
                        : 'text-[#FF9500]'
                    }`}
                  >
                    {formatZAR(ageingTotals.total)}
                  </span>
                }
              />
            </InsetGroup>

            {/* Money Buckets (Rule of Thirds default, editable) */}
            <InsetGroup
              header="Money buckets"
              footer={`Split of ${formatZAR(collectedInMonth)} collected this month using your editable percentages.`}
            >
              <div className="p-4 bg-[var(--bg-surface)] space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <div className="text-[13px] text-[var(--text-secondary)]">
                      Safe to withdraw this week
                    </div>
                    <div className="text-[24px] font-bold tabular-nums text-[#34C759]">
                      {formatZAR(safeToWithdrawWeek)}
                    </div>
                  </div>
                  <StatusBadge
                    label={
                      bucketsSplit.totalPct === 100
                        ? '100% allocated'
                        : `${bucketsSplit.totalPct}% allocated`
                    }
                    tone={bucketsSplit.totalPct === 100 ? 'green' : 'orange'}
                  />
                </div>
                <div className="h-3 rounded-full overflow-hidden flex bg-[var(--bg-secondary)]">
                  {bucketsSplit.items.map((item) => (
                    <div
                      key={item.key}
                      style={{
                        width: `${bucketsSplit.totalPct > 0 ? (item.pct / bucketsSplit.totalPct) * 100 : 0}%`,
                        backgroundColor: item.color,
                      }}
                    />
                  ))}
                </div>
              </div>
              {bucketsSplit.items.map((item) => (
                <InsetRow
                  key={item.key}
                  leadingIcon={
                    <span
                      className="w-2.5 h-2.5 rounded-full block"
                      style={{ backgroundColor: item.color }}
                    />
                  }
                  title={item.label}
                  subtitle={`${item.pct}%`}
                  trailingValue={
                    <span className="tabular-nums font-medium text-[var(--text-primary)]">
                      {formatZAR(item.amount)}
                    </span>
                  }
                />
              ))}
              <InsetRow
                title="Edit bucket split"
                subtitle="Defaults to Rule of thirds (33 / 33 / 34)"
                chevron
                onClick={() =>
                  showToast('Open More → Targets to adjust bucket percentages')
                }
              />
            </InsetGroup>

            {/* Cash vs EFT vs Other + Cash-in-hand */}
            <InsetGroup header="Payment mix and cash in hand">
              <InsetRow
                title="EFT received this month"
                trailingValue={
                  <span className="tabular-nums text-[#34C759] font-medium">
                    {formatZAR(monthPnL.eftReceived)}
                  </span>
                }
              />
              <InsetRow
                title="Cash received this month"
                trailingValue={
                  <span className="tabular-nums text-[#34C759] font-medium">
                    {formatZAR(monthPnL.cashReceived)}
                  </span>
                }
              />
              {monthPnL.otherReceived > 0 && (
                <InsetRow
                  title="Other payments this month"
                  trailingValue={
                    <span className="tabular-nums text-[#34C759] font-medium">
                      {formatZAR(monthPnL.otherReceived)}
                    </span>
                  }
                />
              )}
              <InsetRow
                leadingIcon={<Landmark className="w-4 h-4" />}
                leadingIconBg="#34C759"
                title="Unbanked cash in hand"
                subtitle="Track cash still waiting to be deposited"
                trailingValue={
                  <span className="tabular-nums font-semibold text-[var(--text-primary)]">
                    {formatZAR(cashInHand)}
                  </span>
                }
                rightControl={
                  cashInHand > 0 ? (
                    <Button
                      variant="tinted"
                      className="!h-[34px] !px-3 !text-[13px]"
                      onClick={() => {
                        setBankAmount(cashInHand);
                        setBankSheetOpen(true);
                      }}
                    >
                      Mark banked
                    </Button>
                  ) : undefined
                }
              />
            </InsetGroup>

            {/* Tips separated */}
            <InsetGroup
              header="Tips (tracked separately)"
              footer="Tips are excluded from wash service revenue so P&L and pricing stay accurate."
            >
              <InsetRow
                title="Tips this month"
                trailingValue={
                  <span className="tabular-nums font-semibold text-[#34C759]">
                    {formatZAR(monthPnL.tipsTotal)}
                  </span>
                }
              />
              <InsetRow
                title="Average tip per wash"
                trailingValue={
                  <span className="tabular-nums">{formatZAR(monthPnL.avgTipPerJob)}</span>
                }
              />
              {topTippers.map((t, idx) => (
                <InsetRow
                  key={t.client?.id ?? idx}
                  title={t.client?.full_name ?? 'Client'}
                  subtitle="Top tipper this month"
                  trailingValue={<span className="tabular-nums text-[#34C759]">{formatZAR(t.tip)}</span>}
                />
              ))}
            </InsetGroup>

            {/* Forecast & 14-day cash calendar */}
            <InsetGroup header="Forecast and 14-day cash calendar">
              <InsetRow
                title="Projected next 4 weeks"
                subtitle="Standing slots + 90-day once-off run rate"
                trailingValue={
                  <span className="tabular-nums font-semibold text-[#34C759]">
                    {formatZAR(forecast.next4WeeksProjected)}
                  </span>
                }
              />
              <InsetRow
                title="Recurring base"
                subtitle="Active weekly & fortnightly slots"
                trailingValue={<span className="tabular-nums">{formatZAR(forecast.recurringBaseMonthly)}/mo</span>}
              />
              <InsetRow
                title="Revenue at risk"
                subtitle="At-risk or lapsed recurring clients"
                trailingValue={
                  <span
                    className={`tabular-nums font-medium ${
                      forecast.revenueAtRisk > 0 ? 'text-[#FF9500]' : 'text-[var(--text-secondary)]'
                    }`}
                  >
                    {formatZAR(forecast.revenueAtRisk)}/mo
                  </span>
                }
              />
              <InsetRow
                title="14-day expected cash flow"
                subtitle="Day-by-day bookings vs recurring expenses"
                chevron
                onClick={() => setShowCalendarDays((v) => !v)}
                trailingValue={showCalendarDays ? 'Hide' : 'Show 14 days'}
              />
              {showCalendarDays &&
                forecast.calendar.map((day) => {
                  const net = day.expectedIn - day.expectedOut;
                  return (
                    <InsetRow
                      key={day.dateISO}
                      title={formatFriendlyDate(day.dateISO)}
                      subtitle={
                        [
                          day.inNotes.length > 0 ? `In: ${day.inNotes.join(', ')}` : '',
                          day.outNotes.length > 0 ? `Out: ${day.outNotes.join(', ')}` : '',
                        ]
                          .filter(Boolean)
                          .join(' · ') || 'Nothing scheduled'
                      }
                      trailingValue={
                        <span
                          className={`tabular-nums text-[14px] font-medium ${
                            net > 0
                              ? 'text-[#34C759]'
                              : net < 0
                              ? 'text-[#FF3B30]'
                              : 'text-[var(--text-tertiary)]'
                          }`}
                        >
                          {net >= 0 ? `+${formatZAR(net)}` : formatZAR(net)}
                        </span>
                      }
                    />
                  );
                })}
            </InsetGroup>
          </div>
        )}

        {/* ==================== OWED TAB (PAYMENTS, REMINDERS, RECEIPTS, STATEMENTS) ==================== */}
        {tab === 'owed' && (
          <div className="space-y-6">
            <InsetGroup header="Total owed and ageing">
              <div className="p-4 bg-[var(--bg-surface)] flex items-center justify-between gap-4">
                <div
                  className={
                    ageingTotals.total === 0
                      ? '[&_.type-title-1]:text-[#34C759]'
                      : ageingTotals.b8_14 + ageingTotals.b15_plus > 0
                      ? '[&_.type-title-1]:text-[#FF3B30]'
                      : '[&_.type-title-1]:text-[#FF9500]'
                  }
                >
                  <Stat
                    value={formatZAR(ageingTotals.total)}
                    label={`${unpaidRows.length} unpaid ${unpaidRows.length === 1 ? 'wash' : 'washes'}`}
                  />
                </div>
                <div className="text-right text-[13px] text-[var(--text-secondary)]">
                  <div>Paid on completion</div>
                  <div className="text-[17px] font-semibold tabular-nums text-[var(--text-primary)]">
                    {monthPnL.paidOnCompletionPct}%
                  </div>
                </div>
              </div>
              <div className="p-3 bg-[var(--bg-surface)]">
                <SelectableChips
                  options={[
                    { value: 'all', label: `All (${unpaidRows.length})` },
                    { value: '0_7', label: `0–7d · ${formatZAR(ageingTotals.b0_7)}` },
                    { value: '8_14', label: `8–14d · ${formatZAR(ageingTotals.b8_14)}` },
                    { value: '15_plus', label: `15+d · ${formatZAR(ageingTotals.b15_plus)}` },
                  ]}
                  value={ageingFilter}
                  onChange={(v: 'all' | AgeingBucketKey) => setAgeingFilter(v)}
                />
              </div>
            </InsetGroup>

            {filteredUnpaidRows.length === 0 ? (
              <EmptyState
                sentence={
                  unpaidRows.length === 0
                    ? 'Every completed wash is paid up.'
                    : 'No unpaid jobs in this ageing bucket.'
                }
                buttonLabel={unpaidRows.length === 0 ? 'Generate monthly statement' : 'Show all unpaid'}
                onAction={() => {
                  if (unpaidRows.length === 0) setStatementOpen(true);
                  else setAgeingFilter('all');
                }}
              />
            ) : (
              <InsetGroup
                header="Unpaid jobs & reminder ladder"
                footer="Cadence: first reminder after 24h, second after 48h, then daily. Clients with 2+ reminders trigger a cut-off alert."
              >
                {filteredUnpaidRows.map(({ job, owed, paid, client, vehicleLabel, daysUnpaid, bucket, reminder }) => {
                  const toneColor =
                    bucket === '0_7' ? 'text-[#FF9500]' : 'text-[#FF3B30]';
                  const canMessage = client && !client.do_not_contact && client.phone.trim();

                  return (
                    <div key={job.id} className="p-4 bg-[var(--bg-surface)] space-y-2.5">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-[16px] font-semibold text-[var(--text-primary)]">
                              {client?.full_name ?? 'Client'}
                            </span>
                            {client?.cut_off && <StatusBadge label="Cut off" tone="red" />}
                          </div>
                          <div className="text-[13px] text-[var(--text-secondary)]">
                            {vehicleLabel} · {job.scheduled_start.slice(0, 10)} ·{' '}
                            <span className={`font-medium tabular-nums ${toneColor}`}>
                              {daysUnpaid === 0 ? 'Today' : `${daysUnpaid}d overdue`}
                            </span>
                            {paid > 0 && ` · Part-paid ${formatZAR(paid)}`}
                          </div>
                        </div>
                        <div className={`text-[18px] font-bold tabular-nums ${toneColor}`}>
                          {formatZAR(owed)}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <Button
                          variant="primary"
                          className="!h-[36px] !px-3.5 !text-[14px]"
                          icon={<Check className="w-4 h-4" />}
                          onClick={() => openMarkPaidSheet(job)}
                        >
                          Mark paid
                        </Button>

                        {client && (
                          <Button
                            variant="tinted"
                            className="!h-[36px] !px-3.5 !text-[14px]"
                            disabled={!canMessage}
                            icon={<MessageCircle className="w-4 h-4" />}
                            onClick={() =>
                              setReminderModal({
                                job,
                                client,
                                step: reminder.step,
                                text: reminder.messageText,
                                templateKey: reminder.templateKey,
                              })
                            }
                          >
                            {reminder.label}
                          </Button>
                        )}

                        {reminder.shouldSuggestCutoff && client && (
                          <Button
                            variant="destructive"
                            className="!h-[36px] !px-3 !text-[13px]"
                            onClick={() => cutoffUnpaidClient(client.id)}
                          >
                            Cut off
                          </Button>
                        )}
                      </div>

                      <div className="text-[12px] text-[var(--text-tertiary)]">
                        {reminder.remindersSentCount === 0
                          ? reminder.dueNowByCadence
                            ? 'First reminder due (24h+)'
                            : 'Wait until 24h after wash for first reminder'
                          : `${reminder.remindersSentCount} ${
                              reminder.remindersSentCount === 1 ? 'reminder' : 'reminders'
                            } sent${
                              reminder.dueNowByCadence ? ' · Next reminder due now' : ''
                            }`}
                      </div>
                    </div>
                  );
                })}
              </InsetGroup>
            )}

            {/* Statements & Receipts archive */}
            <InsetGroup header="Statements and receipts">
              <InsetRow
                leadingIcon={<FileText className="w-4 h-4" />}
                leadingIconBg="#007AFF"
                title="Monthly client statement"
                subtitle="Share itemized washes & balance via WhatsApp or PDF"
                chevron
                onClick={() => setStatementOpen(true)}
              />
              <div className="p-3 bg-[var(--bg-surface)]">
                <input
                  type="search"
                  value={receiptSearch}
                  onChange={(e) => setReceiptSearch(e.target.value)}
                  placeholder="Search receipt number (AMD-2027-...) or client"
                  className="w-full h-[40px] px-3 rounded-[10px] bg-[var(--bg-secondary)] text-[14px]"
                />
              </div>
              {receiptJobs.slice(0, 6).map((j) => {
                const cl = state.clients.find((c) => c.id === j.client_id);
                const recNo = j.receipt_number ?? formatReceiptNumber(1, j.scheduled_start);
                return (
                  <InsetRow
                    key={j.id}
                    leadingIcon={<Receipt className="w-4 h-4" />}
                    title={`${recNo} · ${cl?.preferred_name ?? 'Client'}`}
                    subtitle={`${j.scheduled_start.slice(0, 10)} · ${CATEGORY_LABELS[j.category]}`}
                    trailingValue={
                      <span
                        className={`tabular-nums font-medium ${
                          j.payment_status === 'paid' ? 'text-[#34C759]' : 'text-[#FF9500]'
                        }`}
                      >
                        {formatZAR(j.final_price + (j.tip || 0))}
                      </span>
                    }
                    chevron
                    onClick={() => setReceiptJob(j)}
                  />
                );
              })}
            </InsetGroup>
          </div>
        )}

        {/* ==================== P&L, HELPERS & SA TAX TAB ==================== */}
        {tab === 'pnl' && (
          <div className="space-y-6">
            <InsetGroup header="Month">
              <div className="p-3 bg-[var(--bg-surface)] flex items-center justify-between">
                <Button
                  variant="plain"
                  className="!h-[36px] !px-3"
                  onClick={() => setSelectedMonth((m) => shiftMonthYM(m, -1))}
                >
                  Previous
                </Button>
                <span className="text-[16px] font-semibold text-[var(--text-primary)]">
                  {monthBounds.label}
                </span>
                <Button
                  variant="plain"
                  className="!h-[36px] !px-3"
                  onClick={() => setSelectedMonth((m) => shiftMonthYM(m, 1))}
                >
                  Next
                </Button>
              </div>
            </InsetGroup>

            <InsetGroup
              header="Profit and loss"
              footer="Gross wash revenue excludes cancelled, rained-off and no-show jobs. Tips are kept separate."
            >
              <InsetRow
                title="Gross wash revenue"
                subtitle={`${monthPnL.jobCount} completed ${monthPnL.jobCount === 1 ? 'wash' : 'washes'}`}
                trailingValue={
                  <span className="tabular-nums font-semibold text-[#34C759]">
                    {formatZAR(monthPnL.washRevenue)}
                  </span>
                }
              />
              {EXPENSE_CATEGORIES.map((cat) => {
                const amt = monthPnL.expensesByCategory[cat];
                if (amt <= 0) return null;
                return (
                  <InsetRow
                    key={cat}
                    title={EXPENSE_CATEGORY_LABELS[cat]}
                    trailingValue={
                      <span className="tabular-nums text-[var(--text-secondary)]">
                        -{formatZAR(amt)}
                      </span>
                    }
                  />
                );
              })}
              {monthPnL.accruedUnpaidHelperPay > 0 && (
                <InsetRow
                  title="Unpaid helper pay accrued"
                  trailingValue={
                    <span className="tabular-nums text-[#FF9500]">
                      -{formatZAR(monthPnL.accruedUnpaidHelperPay)}
                    </span>
                  }
                />
              )}
              <InsetRow
                title="Total expenses"
                trailingValue={
                  <span className="tabular-nums font-medium text-[var(--text-primary)]">
                    -{formatZAR(monthPnL.totalExpenses)}
                  </span>
                }
              />
              <InsetRow
                title="Net profit"
                subtitle={`${monthPnL.marginPct}% margin · ${formatZAR(monthPnL.profitPerJob)}/wash · ${formatZAR(monthPnL.profitPerHour)}/h`}
                trailingValue={
                  <span
                    className={`tabular-nums text-[18px] font-bold ${
                      monthPnL.netProfit >= 0 ? 'text-[#34C759]' : 'text-[#FF3B30]'
                    }`}
                  >
                    {formatZAR(monthPnL.netProfit)}
                  </span>
                }
              />
              <InsetRow
                title="Break-even washes this month"
                trailingValue={
                  <span className="tabular-nums font-medium">
                    {monthPnL.breakEvenWashes} {monthPnL.breakEvenWashes === 1 ? 'wash' : 'washes'}
                  </span>
                }
              />
              <InsetRow
                title="Tips (excluded from wash revenue)"
                trailingValue={
                  <span className="tabular-nums text-[#34C759]">{formatZAR(monthPnL.tipsTotal)}</span>
                }
              />
            </InsetGroup>

            {/* Helper pay & productivity */}
            <InsetGroup
              header="Helper pay and productivity"
              footer={`Helper dependency: ${helperStats.helperDependencyPct}% of completed washes had a helper (${helperStats.totalHelperJobs} with helper vs ${helperStats.totalSoloJobs} solo).`}
            >
              {primaryHelper && (
                <>
                  <InsetRow
                    leadingIcon={<UserCheck className="w-4 h-4" />}
                    leadingIconBg="#5856D6"
                    title={primaryHelper.name}
                    subtitle={
                      primaryHelper.pay_type === 'per_day'
                        ? `${formatZAR(primaryHelper.pay_value)} per wash day`
                        : primaryHelper.pay_type === 'percentage'
                        ? `${primaryHelper.pay_value}% per wash`
                        : `${formatZAR(primaryHelper.pay_value)} flat per wash`
                    }
                    rightControl={
                      <Switch
                        checked={primaryHelper.active}
                        onChange={(v) => updateHelper(primaryHelper.id, { active: v })}
                        label="Active helper"
                      />
                    }
                  />
                  <div className="p-4 bg-[var(--bg-surface)] space-y-3">
                    <SegmentedControl
                      value={primaryHelper.pay_type}
                      onChange={(v: 'per_day' | 'percentage' | 'flat') =>
                        updateHelper(primaryHelper.id, {
                          pay_type: v,
                          pay_value: v === 'per_day' ? 150 : v === 'percentage' ? 30 : 70,
                        })
                      }
                      options={[
                        { value: 'per_day', label: 'Per wash day' },
                        { value: 'percentage', label: '%' },
                        { value: 'flat', label: 'Flat/wash' },
                      ]}
                    />
                    <div className="flex items-center justify-between">
                      <span className="text-[15px]">Helper pay rate</span>
                      <Stepper
                        value={primaryHelper.pay_value}
                        onChange={(v) => updateHelper(primaryHelper.id, { pay_value: v })}
                        min={primaryHelper.pay_type === 'percentage' ? 5 : 20}
                        max={primaryHelper.pay_type === 'percentage' ? 60 : 600}
                        step={primaryHelper.pay_type === 'per_day' ? 10 : 5}
                        formatValue={(v) =>
                          primaryHelper.pay_type === 'percentage' ? `${v}%` : formatZAR(v)
                        }
                      />
                    </div>
                  </div>
                </>
              )}
              <InsetRow
                title="R/h with helper (net) vs R/h solo"
                subtitle="Net after helper share"
                trailingValue={
                  <span className="tabular-nums text-[14px] font-medium">
                    {formatZAR(helperStats.hourlyWithHelperNet)}/h vs {formatZAR(helperStats.hourlySolo)}/h
                  </span>
                }
              />
              <InsetRow
                title="Unpaid helper balance"
                subtitle={`${helperStats.unpaidHelperJobs.length} helper washes unsettled`}
                trailingValue={
                  <span
                    className={`tabular-nums font-semibold ${
                      helperStats.amountOwed > 0 ? 'text-[#FF9500]' : 'text-[#34C759]'
                    }`}
                  >
                    {formatZAR(helperStats.amountOwed)}
                  </span>
                }
                rightControl={
                  helperStats.amountOwed > 0 && primaryHelper ? (
                    <Button
                      variant="primary"
                      className="!h-[34px] !px-3 !text-[13px]"
                      onClick={() =>
                        markHelperJobsPaid(
                          primaryHelper.id,
                          helperStats.unpaidHelperJobs.map((j) => j.id),
                          'cash',
                        )
                      }
                    >
                      Settle
                    </Button>
                  ) : undefined
                }
              />
            </InsetGroup>

            {/* SA Tax Helper */}
            <InsetGroup
              header="South African tax helper (Mar–Feb)"
              footer="This is an estimate and not tax advice. Always confirm provisional and annual filings with your accountant."
            >
              <div className="p-3 bg-[var(--bg-surface)]">
                <SegmentedControl
                  value={String(taxStartYearOffset)}
                  onChange={(v) => setTaxStartYearOffset(v === '-1' ? -1 : 0)}
                  options={[
                    { value: '0', label: `Current (${currentTaxRange.label})` },
                    { value: '-1', label: 'Prior tax year' },
                  ]}
                />
              </div>
              <InsetRow
                title="Tax year window"
                trailingValue={`${selectedTaxRange.startISO} to ${selectedTaxRange.endISO}`}
              />
              <InsetRow
                title="YTD gross income"
                trailingValue={<span className="tabular-nums text-[#34C759]">{formatZAR(taxPnL.washRevenue)}</span>}
              />
              <InsetRow
                title="Deductible expenses"
                trailingValue={<span className="tabular-nums">-{formatZAR(taxPnL.totalExpenses)}</span>}
              />
              <InsetRow
                title="Estimated taxable profit"
                trailingValue={<span className="tabular-nums font-semibold">{formatZAR(taxPnL.netProfit)}</span>}
              />
              <InsetRow
                title="Estimated SARS income tax"
                subtitle={taxEstimate.bracketLabel}
                trailingValue={
                  <span className="tabular-nums font-semibold text-[#FF9500]">
                    {formatZAR(taxEstimate.estimatedTax)} ({taxEstimate.effectiveRatePct}%)
                  </span>
                }
              />
              <div className="p-3 bg-[var(--bg-surface)]">
                <Button
                  variant="tinted"
                  fullWidth
                  icon={<Download className="w-4 h-4" />}
                  onClick={() =>
                    exportAccountantTaxCSV(
                      selectedTaxRange.label,
                      selectedTaxRange.startISO,
                      selectedTaxRange.endISO,
                    )
                  }
                >
                  Export accountant CSV ({selectedTaxRange.label})
                </Button>
              </div>
            </InsetGroup>
          </div>
        )}

        {/* ==================== COSTS & GEAR TAB ==================== */}
        {tab === 'costs' && (
          <div className="space-y-6">
            {/* Quick-add & expenses */}
            <InsetGroup header="Expenses">
              <div className="p-3 bg-[var(--bg-surface)]">
                <Button
                  variant="primary"
                  fullWidth
                  icon={<Plus className="w-4 h-4" />}
                  onClick={() => openAddExpense()}
                >
                  Add expense
                </Button>
              </div>
              {state.expenses.length === 0 ? (
                <InsetRow title="No expenses logged yet" subtitle="Tap Add expense to track soap, fuel or gear" />
              ) : (
                state.expenses.slice(0, 12).map((exp) => (
                  <InsetRow
                    key={exp.id}
                    title={exp.supplier || EXPENSE_CATEGORY_LABELS[exp.category]}
                    subtitle={`${exp.date} · ${EXPENSE_CATEGORY_LABELS[exp.category]}${
                      exp.recurring ? ` · Recurring ${exp.recurring_frequency}` : ''
                    }${exp.receipt_photo ? ' · Receipt attached' : ''}`}
                    trailingValue={
                      <span className="tabular-nums font-medium text-[var(--text-primary)]">
                        {formatZAR(exp.amount)}
                      </span>
                    }
                    rightControl={
                      <button
                        type="button"
                        aria-label="Delete expense"
                        onClick={() => deleteExpense(exp.id)}
                        className="p-1.5 text-[#FF3B30]"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    }
                  />
                ))
              )}
            </InsetGroup>

            {/* Low-stock shopping list */}
            {lowStockSupplies.length > 0 && (
              <InsetGroup
                header="Low-stock shopping list"
                footer="Supplies below reorder level. Tap Restock to log an expense and top up quantity automatically."
              >
                {lowStockSupplies.map((item) => (
                  <InsetRow
                    key={item.id}
                    leadingIcon={<Package className="w-4 h-4" />}
                    leadingIconBg="#FF9500"
                    title={item.name}
                    subtitle={`${item.quantity.toFixed(1)} ${item.unit} left · ~${getSupplyRemainingWashes(item)} washes remaining`}
                    rightControl={
                      <Button
                        variant="tinted"
                        className="!h-[34px] !px-3 !text-[13px]"
                        onClick={() =>
                          openAddExpense({
                            category: 'soap_chemicals',
                            amount: item.unit_cost,
                            supplier: item.name,
                            restockId: item.id,
                            notes: `Restock ${item.name}`,
                          })
                        }
                      >
                        Restock
                      </Button>
                    }
                  />
                ))}
              </InsetGroup>
            )}

            {/* Supplies stock & cost per wash */}
            <InsetGroup
              header="Supplies & cost per wash"
              footer="Each completed wash deducts 1 / washes per unit from active supplies automatically."
            >
              <InsetRow
                title="Estimated supply cost per wash"
                trailingValue={
                  <span className="tabular-nums font-semibold text-[var(--text-primary)]">
                    {formatZAR(Math.round(costPerWash))} / wash
                  </span>
                }
                rightControl={
                  <Button
                    variant="tinted"
                    className="!h-[34px] !px-3 !text-[13px]"
                    onClick={() => openSupplyModal()}
                  >
                    Add item
                  </Button>
                }
              />
              {state.supplies.map((s) => {
                const washesLeft = getSupplyRemainingWashes(s);
                const perWash = s.washes_per_unit > 0 ? s.unit_cost / s.washes_per_unit : 0;
                const isLow = s.quantity <= s.reorder_level;
                return (
                  <InsetRow
                    key={s.id}
                    title={s.name}
                    subtitle={`${s.quantity.toFixed(2)} ${s.unit} · ~${washesLeft} washes left · ${formatZAR(Math.round(perWash))}/wash`}
                    trailingValue={
                      isLow ? <StatusBadge label="Low" tone="orange" /> : formatZAR(s.unit_cost)
                    }
                    chevron
                    onClick={() => openSupplyModal(s)}
                  />
                );
              })}
            </InsetGroup>

            {/* Equipment wishlist & payback */}
            <InsetGroup
              header="Equipment wishlist and payback"
              footer="Payback estimates use your hourly floor plus any price uplift. After marking bought, tag gear on Finish job to measure real R/h before vs after."
            >
              <div className="p-3 bg-[var(--bg-surface)]">
                <Button
                  variant="tinted"
                  fullWidth
                  icon={<Wrench className="w-4 h-4" />}
                  onClick={() => setGearOpen(true)}
                >
                  Add equipment item
                </Button>
              </div>
              {state.equipment_wishlist.length === 0 ? (
                <InsetRow title="No wishlist gear yet" subtitle="Add a pressure washer, blower or extractor to check payback" />
              ) : (
                state.equipment_wishlist.map((item) => {
                  const stats = calculateEquipmentPayback(
                    item,
                    state.settings.hourly_floor,
                    state.jobs,
                  );
                  return (
                    <div key={item.id} className="p-4 bg-[var(--bg-surface)] space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="text-[16px] font-semibold">{item.name}</span>
                            <StatusBadge
                              label={item.status === 'bought' ? 'Bought' : 'Wishlist'}
                              tone={item.status === 'bought' ? 'green' : 'blue'}
                            />
                          </div>
                          <div className="text-[13px] text-[var(--text-secondary)]">
                            {formatZAR(item.cost)} · Saves {item.minutes_saved_per_job} min/wash
                            {item.price_premium_unlocked > 0
                              ? ` · +${formatZAR(item.price_premium_unlocked)} uplift`
                              : ''}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => deleteEquipmentItem(item.id)}
                          aria-label="Delete equipment"
                          className="p-1 text-[#FF3B30]"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                      <div className="text-[14px] text-[var(--text-primary)]">{stats.verdict}</div>
                      {item.status === 'wishlist' && (
                        <div className="flex gap-2">
                          <Button
                            variant="primary"
                            className="!h-[34px] !px-3 !text-[13px]"
                            onClick={() => markEquipmentBought(item.id, true)}
                          >
                            Bought & log expense
                          </Button>
                          <Button
                            variant="tinted"
                            className="!h-[34px] !px-3 !text-[13px]"
                            onClick={() => markEquipmentBought(item.id, false)}
                          >
                            Mark bought only
                          </Button>
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </InsetGroup>
          </div>
        )}

        {/* ==================== PRICING SIMULATOR & HISTORY TAB ==================== */}
        {tab === 'pricing' && (
          <div className="space-y-6">
            <InsetGroup
              header="Price simulator"
              footer="Uses your last 90 days of completed washes as baseline volume."
            >
              <div className="p-4 bg-[var(--bg-surface)] flex items-center justify-between gap-4">
                <div
                  className={
                    priceSimResult.monthlyDelta >= 0
                      ? '[&_.type-title-1]:text-[#34C759]'
                      : '[&_.type-title-1]:text-[#FF3B30]'
                  }
                >
                  <Stat
                    value={formatZAR(priceSimResult.projectedMonthlyRevenue)}
                    label="projected monthly revenue"
                    delta={`${priceSimResult.monthlyDelta >= 0 ? '+' : ''}${formatZAR(priceSimResult.monthlyDelta)} vs current`}
                    deltaTone={priceSimResult.monthlyDelta >= 0 ? 'positive' : 'negative'}
                  />
                </div>
                <div className="text-right">
                  <div className="text-[13px] text-[var(--text-secondary)]">Hourly rate</div>
                  <div className="text-[17px] font-semibold tabular-nums">
                    {formatZAR(priceSimResult.projectedHourly)}/h
                  </div>
                  <div className="text-[12px] text-[var(--text-tertiary)] tabular-nums">
                    Now {formatZAR(priceSimResult.currentHourly)}/h
                  </div>
                </div>
              </div>

              <div className="p-4 bg-[var(--bg-surface)] space-y-3">
                <div className="flex items-center justify-between text-[14px]">
                  <span>Estimated churn on price increases</span>
                  <span className="font-semibold tabular-nums">{simChurnPct}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={30}
                  step={1}
                  value={simChurnPct}
                  onChange={(e) => setSimChurnPct(parseInt(e.target.value, 10))}
                  className="w-full accent-[#007AFF]"
                />
                <div className="flex items-center justify-between pt-1">
                  <div>
                    <div className="text-[15px] font-medium">What if I lose one regular?</div>
                    <div className="text-[12px] text-[var(--text-secondary)]">
                      Impact: -{formatZAR(priceSimResult.lostRegularRevenueImpact || 540)}/mo
                    </div>
                  </div>
                  <Switch
                    checked={loseOneRegular}
                    onChange={setLoseOneRegular}
                    label="What if I lose one regular"
                  />
                </div>
              </div>

              {CATEGORY_ORDER.map((cat) => (
                <div key={cat} className="p-4 bg-[var(--bg-surface)] space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[15px] font-semibold">{CATEGORY_LABELS[cat]}</span>
                    <span className="text-[12px] text-[var(--text-secondary)] tabular-nums">
                      Std {formatZAR(simStandard[cat])} · Reg {formatZAR(simRegular[cat])}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <div className="text-[12px] text-[var(--text-secondary)] mb-1">Standard</div>
                      <Stepper
                        value={simStandard[cat]}
                        onChange={(v) => setSimStandard((p) => ({ ...p, [cat]: v }))}
                        min={100}
                        max={1200}
                        step={10}
                        formatValue={(v) => formatZAR(v)}
                      />
                    </div>
                    <div>
                      <div className="text-[12px] text-[var(--text-secondary)] mb-1">Regular</div>
                      <Stepper
                        value={simRegular[cat]}
                        onChange={(v) => setSimRegular((p) => ({ ...p, [cat]: v }))}
                        min={100}
                        max={1200}
                        step={10}
                        formatValue={(v) => formatZAR(v)}
                      />
                    </div>
                  </div>
                </div>
              ))}

              <div className="p-3 bg-[var(--bg-surface)] flex gap-2">
                <Button variant="tinted" className="flex-1" onClick={onOpenPrices}>
                  Edit live price cards
                </Button>
              </div>
            </InsetGroup>

            {/* Price change history */}
            <InsetGroup
              header="Price change history"
              footer="Compares washes and average R/h in the 30 days before vs 30 days after each change."
            >
              {state.price_history.length === 0 ? (
                <InsetRow title="No price changes recorded yet" subtitle="Edits to your price card are logged here automatically" />
              ) : (
                state.price_history.map((entry) => {
                  const cmp = comparePriceHistoryImpact(entry, state.jobs);
                  return (
                    <InsetRow
                      key={entry.id}
                      title={`${CATEGORY_LABELS[entry.category]} · ${entry.effective_date}`}
                      subtitle={`Std ${formatZAR(entry.old_standard)}→${formatZAR(entry.new_standard)} · Reg ${formatZAR(entry.old_regular)}→${formatZAR(entry.new_regular)}`}
                      trailingValue={
                        <span className="text-[13px] tabular-nums text-[var(--text-secondary)]">
                          {cmp.beforeWashes} vs {cmp.afterWashes} washes
                        </span>
                      }
                    />
                  );
                })
              )}
            </InsetGroup>
          </div>
        )}
      </div>

      {/* ==================== MARK PAID SHEET ==================== */}
      <BottomSheet
        open={Boolean(paySheetJob)}
        onClose={() => setPaySheetJob(null)}
        title="Log payment"
        height="medium"
        footer={
          <Button variant="primary" fullWidth onClick={handleSavePayment}>
            Save payment
          </Button>
        }
      >
        {paySheetJob && (
          <div className="space-y-4">
            <div className="flex items-center justify-between p-3.5 rounded-[12px] bg-[var(--bg-secondary)]">
              <span className="text-[15px]">Outstanding balance</span>
              <span className="text-[18px] font-bold tabular-nums text-[#FF9500]">
                {formatZAR(getJobAmountOwed(paySheetJob, state.payments))}
              </span>
            </div>

            <div className="flex items-center justify-between">
              <span className="text-[15px]">Partial payment</span>
              <Switch checked={payPartial} onChange={setPayPartial} label="Partial payment" />
            </div>

            {payPartial && (
              <MoneyInput label="Amount received" value={payAmount} onChange={setPayAmount} />
            )}

            <div className="space-y-1.5">
              <div className="text-[13px] text-[var(--text-secondary)]">Method</div>
              <SelectableChips
                options={[
                  { value: 'eft', label: 'EFT' },
                  { value: 'cash', label: 'Cash' },
                  { value: 'other', label: 'Other' },
                ]}
                value={payMethod}
                onChange={setPayMethod}
              />
            </div>

            <input
              type="text"
              value={payRef}
              onChange={(e) => setPayRef(e.target.value)}
              placeholder="Reference (optional)"
              className="w-full h-[42px] px-3 rounded-[10px] bg-[var(--bg-secondary)] text-[15px]"
            />
          </div>
        )}
      </BottomSheet>

      {/* ==================== REMINDER WHATSAPP PREVIEW SHEET ==================== */}
      <WhatsAppPreviewSheet
        open={Boolean(reminderModal)}
        onClose={() => setReminderModal(null)}
        client={reminderModal?.client ?? null}
        templateKey={reminderModal?.templateKey ?? 'reminder_day_1'}
        title="Payment reminder"
        initialText={reminderModal?.text ?? ''}
        onOpened={() => {
          if (reminderModal) {
            recordPaymentReminderSent(reminderModal.job.id, reminderModal.step);
          }
        }}
      />

      {/* ==================== RECEIPT SHEET ==================== */}
      <ReceiptSheet
        job={receiptJob}
        open={Boolean(receiptJob)}
        onClose={() => setReceiptJob(null)}
      />

      {/* ==================== MONTHLY STATEMENT SHEET ==================== */}
      <BottomSheet
        open={statementOpen}
        onClose={() => setStatementOpen(false)}
        title="Monthly statement"
        height="large"
        footer={
          statementClient ? (
            <div className="flex gap-2">
              <Button
                variant="tinted"
                className="flex-1"
                icon={<Printer className="w-4 h-4" />}
                onClick={() => window.print()}
              >
                PDF
              </Button>
              <Button
                variant="primary"
                className="flex-[2]"
                disabled={Boolean(statementClient.do_not_contact) || !statementClient.phone.trim()}
                icon={<MessageCircle className="w-4 h-4" />}
                onClick={() =>
                  window.open(
                    formatWhatsAppUrl(statementClient.phone, statementWhatsAppText),
                    '_blank',
                    'noopener,noreferrer',
                  )
                }
              >
                WhatsApp statement
              </Button>
            </div>
          ) : undefined
        }
      >
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-2">
            <select
              value={effectiveStatementClientId}
              onChange={(e) => setStatementClientId(e.target.value)}
              className="h-[42px] px-3 rounded-[10px] bg-[var(--bg-secondary)] text-[14px]"
            >
              {state.clients.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.full_name}
                </option>
              ))}
            </select>
            <input
              type="month"
              value={statementMonth}
              onChange={(e) => setStatementMonth(e.target.value)}
              className="h-[42px] px-3 rounded-[10px] bg-[var(--bg-secondary)] text-[14px]"
            />
          </div>

          <div className="printable-sheet p-4 rounded-[14px] bg-[var(--bg-secondary)] space-y-2.5 text-[14px]">
            <div className="font-semibold text-[16px]">
              {state.settings.business_name} · {statementBounds.label}
            </div>
            <div className="text-[13px] text-[var(--text-secondary)]">
              Statement for {statementClient?.full_name ?? 'Client'}
            </div>
            <div className="hairline-t pt-2 space-y-1">
              {statementJobs.length === 0 ? (
                <div className="text-[var(--text-secondary)]">No completed washes this month.</div>
              ) : (
                statementJobs.map((j) => {
                  const owed = getJobAmountOwed(j, state.payments);
                  return (
                    <div key={j.id} className="flex justify-between tabular-nums">
                      <span>
                        {j.scheduled_start.slice(0, 10)} · {CATEGORY_LABELS[j.category]}
                      </span>
                      <span>
                        {formatZAR(j.final_price)}{' '}
                        {owed > 0 ? `(${formatZAR(owed)} due)` : '· Paid'}
                      </span>
                    </div>
                  );
                })
              )}
            </div>
            <div className="hairline-t pt-2 space-y-1 font-medium tabular-nums">
              <div className="flex justify-between">
                <span>Billed</span>
                <span>{formatZAR(statementTotals.billed)}</span>
              </div>
              <div className="flex justify-between text-[#34C759]">
                <span>Paid</span>
                <span>{formatZAR(statementTotals.paid)}</span>
              </div>
              <div className="flex justify-between font-bold">
                <span>Balance due</span>
                <span className={statementTotals.owed > 0 ? 'text-[#FF3B30]' : 'text-[#34C759]'}>
                  {formatZAR(statementTotals.owed)}
                </span>
              </div>
            </div>
          </div>
        </div>
      </BottomSheet>

      {/* ==================== QUICK ADD EXPENSE SHEET (4 TAPS) ==================== */}
      <BottomSheet
        open={expenseOpen}
        onClose={() => setExpenseOpen(false)}
        title="Add expense"
        height="large"
        footer={
          <Button variant="primary" fullWidth onClick={handleSaveExpense}>
            Save expense
          </Button>
        }
      >
        <div className="space-y-4">
          <div className="space-y-1.5">
            <div className="text-[13px] text-[var(--text-secondary)]">Quick presets</div>
            <div className="flex flex-wrap gap-1.5">
              {[
                { label: 'Detailing products', cat: 'soap_chemicals' as ExpenseCategory, sup: 'Shampoo / APC / Tyre shine', amt: 150 },
                { label: 'Cloths & towels', cat: 'cloths_tools' as ExpenseCategory, sup: 'Microfibre cloths', amt: 150 },
                { label: 'Work clothing', cat: 'cloths_tools' as ExpenseCategory, sup: 'Work shirts / cap / gloves', amt: 280 },
                { label: 'Drinking water & ice', cat: 'other' as ExpenseCategory, sup: 'Bottled water & ice', amt: 65 },
                { label: 'Airtime & data', cat: 'phone_data' as ExpenseCategory, sup: 'Airtime & data bundle', amt: 150 },
                { label: 'Brushes & hoses', cat: 'cloths_tools' as ExpenseCategory, sup: 'Brushes & fittings', amt: 180 },
                { label: 'Fuel & transport', cat: 'fuel_transport' as ExpenseCategory, sup: 'Fuel / petrol', amt: 250 },
                { label: 'Posters & flyers', cat: 'marketing_printing' as ExpenseCategory, sup: 'Estate flyers & QR prints', amt: 120 },
              ].map((p) => (
                <button
                  key={p.label}
                  type="button"
                  onClick={() => {
                    setExpCategory(p.cat);
                    setExpSupplier(p.sup);
                    if (expAmount === 0) setExpAmount(p.amt);
                  }}
                  className="px-2.5 py-1 rounded-[8px] bg-[var(--bg-secondary)] text-[12px] font-medium text-[var(--text-primary)] hover:bg-[#007AFF]/12 hover:text-[#007AFF] transition-colors"
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="text-[13px] text-[var(--text-secondary)]">Category</div>
            <SelectableChips
              options={EXPENSE_CATEGORIES.map((c) => ({
                value: c,
                label: EXPENSE_CATEGORY_LABELS[c],
              }))}
              value={expCategory}
              onChange={setExpCategory}
            />
          </div>

          <MoneyInput label="Amount" value={expAmount} onChange={setExpAmount} />

          <div className="grid grid-cols-2 gap-2">
            <input
              type="text"
              value={expSupplier}
              onChange={(e) => setExpSupplier(e.target.value)}
              placeholder="Supplier or shop"
              className="h-[42px] px-3 rounded-[10px] bg-[var(--bg-secondary)] text-[14px]"
            />
            <input
              type="date"
              value={expDate}
              onChange={(e) => setExpDate(e.target.value)}
              className="h-[42px] px-3 rounded-[10px] bg-[var(--bg-secondary)] text-[14px]"
            />
          </div>

          <input
            type="text"
            value={expNotes}
            onChange={(e) => setExpNotes(e.target.value)}
            placeholder="Optional note"
            className="w-full h-[42px] px-3 rounded-[10px] bg-[var(--bg-secondary)] text-[14px]"
          />

          <div className="flex items-center justify-between">
            <span className="text-[15px]">Recurring expense</span>
            <Switch checked={expRecurring} onChange={setExpRecurring} label="Recurring expense" />
          </div>

          {expRecurring && (
            <SegmentedControl
              value={expFreq}
              onChange={(v: 'weekly' | 'monthly') => setExpFreq(v)}
              options={[
                { value: 'weekly', label: 'Weekly' },
                { value: 'monthly', label: 'Monthly' },
              ]}
            />
          )}

          {state.supplies.length > 0 && (
            <div className="space-y-2">
              <div className="text-[13px] text-[var(--text-secondary)]">
                Restock supply item (optional)
              </div>
              <div className="flex gap-2">
                <select
                  value={expRestockId}
                  onChange={(e) => setExpRestockId(e.target.value)}
                  className="flex-1 h-[40px] px-3 rounded-[10px] bg-[var(--bg-secondary)] text-[14px]"
                >
                  <option value="">None</option>
                  {state.supplies.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({s.unit})
                    </option>
                  ))}
                </select>
                {expRestockId && (
                  <Stepper value={expRestockQty} onChange={setExpRestockQty} min={1} max={20} step={1} />
                )}
              </div>
            </div>
          )}

          <div>
            <input
              ref={receiptFileRef}
              type="file"
              accept="image/*"
              capture="environment"
              onChange={handleReceiptPhotoPick}
              className="hidden"
            />
            <Button
              variant="tinted"
              fullWidth
              icon={<Camera className="w-4 h-4" />}
              onClick={() => receiptFileRef.current?.click()}
            >
              {expPhoto ? 'Replace receipt photo' : 'Attach receipt photo'}
            </Button>
            {expPhoto && (
              <img
                src={expPhoto}
                alt="Receipt"
                className="mt-2 h-24 rounded-[10px] object-cover"
              />
            )}
          </div>
        </div>
      </BottomSheet>

      {/* ==================== SUPPLY MODAL ==================== */}
      <BottomSheet
        open={supplyOpen}
        onClose={() => setSupplyOpen(false)}
        title={editSupplyId ? 'Edit supply' : 'Add supply'}
        height="medium"
        footer={
          <div className="flex gap-2">
            {editSupplyId && (
              <Button
                variant="destructive"
                onClick={() => {
                  deleteSupply(editSupplyId);
                  setSupplyOpen(false);
                }}
              >
                Delete
              </Button>
            )}
            <Button variant="primary" className="flex-1" onClick={handleSaveSupply}>
              Save supply
            </Button>
          </div>
        }
      >
        <div className="space-y-3">
          <input
            type="text"
            value={supName}
            onChange={(e) => setSupName(e.target.value)}
            placeholder="Name (e.g. Car wash shampoo 5L)"
            className="w-full h-[42px] px-3 rounded-[10px] bg-[var(--bg-secondary)] text-[15px]"
          />
          <div className="grid grid-cols-2 gap-2">
            <input
              type="text"
              value={supUnit}
              onChange={(e) => setSupUnit(e.target.value)}
              placeholder="Unit (bottle, pack)"
              className="h-[42px] px-3 rounded-[10px] bg-[var(--bg-secondary)] text-[14px]"
            />
            <MoneyInput label="Unit cost" value={supUnitCost} onChange={setSupUnitCost} />
          </div>
          <div className="flex items-center justify-between">
            <span className="text-[14px]">Current stock units</span>
            <Stepper
              value={Math.round(supQty * 10)}
              onChange={(v) => setSupQty(v / 10)}
              min={0}
              max={200}
              step={5}
              formatValue={(v) => (v / 10).toFixed(1)}
            />
          </div>
          <div className="flex items-center justify-between">
            <span className="text-[14px]">Washes per unit</span>
            <Stepper
              value={supWashesPerUnit}
              onChange={setSupWashesPerUnit}
              min={1}
              max={200}
              step={5}
            />
          </div>
          <div className="flex items-center justify-between">
            <span className="text-[14px]">Low-stock alert at</span>
            <Stepper
              value={Math.round(supReorderLevel * 10)}
              onChange={(v) => setSupReorderLevel(v / 10)}
              min={1}
              max={50}
              step={5}
              formatValue={(v) => (v / 10).toFixed(1)}
            />
          </div>
        </div>
      </BottomSheet>

      {/* ==================== EQUIPMENT WISHLIST MODAL ==================== */}
      <BottomSheet
        open={gearOpen}
        onClose={() => setGearOpen(false)}
        title="Add equipment item"
        height="medium"
        footer={
          <Button variant="primary" fullWidth onClick={handleSaveGear}>
            Add to wishlist
          </Button>
        }
      >
        <div className="space-y-3">
          <input
            type="text"
            value={gearName}
            onChange={(e) => setGearName(e.target.value)}
            placeholder="Equipment name (e.g. Foam cannon)"
            className="w-full h-[42px] px-3 rounded-[10px] bg-[var(--bg-secondary)] text-[15px]"
          />
          <MoneyInput label="Cost" value={gearCost} onChange={setGearCost} />
          <div className="flex items-center justify-between">
            <span className="text-[14px]">Minutes saved per wash</span>
            <Stepper
              value={gearMinsSaved}
              onChange={setGearMinsSaved}
              min={0}
              max={60}
              step={5}
              formatValue={(v) => `${v} min`}
            />
          </div>
          <MoneyInput
            label="Extra price unlocked per wash (optional)"
            value={gearPremium}
            onChange={setGearPremium}
          />
        </div>
      </BottomSheet>

      {/* ==================== BANK CASH MODAL ==================== */}
      <BottomSheet
        open={bankSheetOpen}
        onClose={() => setBankSheetOpen(false)}
        title="Mark cash banked"
        height="medium"
        footer={
          <Button
            variant="primary"
            fullWidth
            onClick={() => {
              markCashBanked(bankAmount);
              setBankSheetOpen(false);
            }}
          >
            Confirm deposit
          </Button>
        }
      >
        <div className="space-y-4">
          <MoneyInput label="Cash deposited" value={bankAmount} onChange={setBankAmount} />
          <p className="text-[13px] text-[var(--text-secondary)]">
            Reduces your unbanked cash in hand ({formatZAR(cashInHand)}).
          </p>
        </div>
      </BottomSheet>
    </div>
  );
};
