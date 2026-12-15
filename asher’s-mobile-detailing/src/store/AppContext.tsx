import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import {
  createInitialAppState,
  createSampleDataset,
  DEFAULT_GROWTH_SETTINGS,
  DEFAULT_HELPERS,
  DEFAULT_MESSAGE_TEMPLATES,
  DEFAULT_MONEY_BUCKETS,
  DEFAULT_PACK_LIST_ITEMS,
  DEFAULT_REMINDER_RULES,
  DEFAULT_SETTINGS,
  DEFAULT_SUPPLIES,
  DEFAULT_WEATHER_THRESHOLDS,
  SEED_CAMPAIGNS,
  SEED_OUTREACH_TEMPLATES,
  SEED_POSTER_VARIANTS,
  SEED_PRICE_CARDS,
  SEED_PRICE_HISTORY,
  SEED_PRICE_RULES,
  SEED_VEHICLE_CATALOGUE,
} from '../data/seed';
import type {
  AppDataState,
  BeforeAfterPair,
  BookingRequest,
  CampaignItem,
  Client,
  ClientIssue,
  ClientMessageLog,
  DayOfWeek,
  EquipmentWishlistItem,
  EstateMapConfig,
  Expense,
  GiftVoucher,
  GrowthSettings,
  Helper,
  Job,
  JobChecklist,
  Lead,
  LeadObjection,
  LeadStage,
  OutreachTemplate,
  OutreachTemplateKind,
  Payment,
  PaymentMethod,
  PosterVariant,
  PriceCard,
  PriceChangeLog,
  PriceRule,
  ReferralAskRecord,
  ReferralRecord,
  Settings,
  StandingSlotPauseReason,
  Street,
  SupplyItem,
  Testimonial,
  Vehicle,
  VehicleCatalogueItem,
  VehicleCategory,
  WashPack,
  WeatherForecast,
  WeatherPreviewMode,
  WeatherSnapshot,
  ManualWin,
  WeeklyReview,
} from '../types/domain';
import {
  buildAccountantTaxCSV,
  computeHelperPayForJob,
  formatReceiptNumber,
} from '../utils/finance';
import {
  addDaysToISO,
  buildCSV,
  formatZAR,
  generateId,
  generateReferralCode,
  getSAHourMinute,
  getTodayISO,
} from '../utils/format';
import {
  canReferrerEarnCredit,
  computeDefaultFollowUpDate,
  getDayOfWeekFromISO,
  normalisePhone,
  parseBulkLeads,
} from '../utils/growth';
import { clearEstateMapImage, loadEstateMapImage, saveEstateMapImage } from '../utils/idb';
import { calculateHourlyRate, calculateJobPricing, resolveVehicleCategory } from '../utils/pricing';
import { daysBetweenISO, evaluateChurnRisk } from '../utils/retention';
import {
  buildSyntheticForecast,
  DEFAULT_ESTATE_COORDS,
  fetchOpenMeteoForecast,
  loadCachedWeather,
} from '../utils/weather';

const STORAGE_KEY = 'asher_mobile_detailing_v1';

interface ToastMessage {
  id: string;
  message: string;
  undo?: () => void;
}

interface AddClientInput {
  full_name: string;
  preferred_name?: string;
  phone: string;
  street_id: string;
  stand_number?: string;
  standing_slot?: Client['standing_slot'];
  preferred_day?: Client['preferred_day'];
  preferred_time_window?: string;
  source?: Client['source'];
  notes?: string;
  birthday?: string | null;
  consent_source?: string;
  referred_by?: string | null;
  referral_code_used?: string;
  vehicle?: {
    make: string;
    model: string;
    category: Vehicle['category'];
    colour: string;
    cab_type?: Vehicle['cab_type'];
    caravan_length_band?: Vehicle['caravan_length_band'];
  };
}

export interface CreateJobInput {
  client_id: string;
  lead_id?: string | null;
  lead_vehicle?: {
    make: string;
    model: string;
    category: VehicleCategory;
    colour?: string;
  } | null;
  vehicle_id: string;
  scheduled_start: string; // YYYY-MM-DDTHH:mm
  category: VehicleCategory;
  duration_minutes: number;
  heavy_soil: boolean;
  helper_present: boolean;
  apply_referral_credit?: boolean;
  same_visit_discount?: number;
  use_pack_id?: string | null;
  stamp_reward_note?: string | null;
  price_override?: number | null;
  price_override_reason?: string | null;
  notes?: string;
  // For logging a wash already done:
  already_done?: boolean;
  paid?: boolean;
  payment_method?: PaymentMethod;
  payment_reference?: string;
  weather_snapshot?: WeatherSnapshot | null;
}

export interface FinishJobInput {
  job_id: string;
  payment_method: PaymentMethod;
  paid: boolean;
  paid_amount?: number;
  payment_reference?: string;
  tip: number;
  photos_after?: string[];
  rebook_option?: 'none' | 'weekly' | 'fortnightly';
  rebook_scheduled_start?: string;
  weather_snapshot: WeatherSnapshot | null;
  rating?: number | null;
  feedback_tags?: string[];
  issue_note?: string;
  equipment_used_ids?: string[];
}

interface AppContextValue {
  state: AppDataState;
  estateMapImage: string | null;
  weather: WeatherForecast | null;
  weatherLoading: boolean;
  refreshWeather: () => Promise<void>;
  setWeatherPreviewMode: (mode: WeatherPreviewMode) => void;
  toast: ToastMessage | null;
  dismissToast: () => void;
  showToast: (message: string, undo?: () => void) => void;
  updateSettings: (patch: Partial<Settings>, toastLabel?: string) => void;
  addStreet: (name: string, stands_count?: number) => Street | null;
  updateStreet: (id: string, patch: Partial<Street>) => void;
  removeStreet: (id: string) => void;
  addClient: (input: AddClientInput) => { client: Client; vehicle: Vehicle | null };
  updateClient: (id: string, patch: Partial<Client>) => void;
  mergeClients: (keepId: string, duplicateId: string) => void;
  deleteClientPermanently: (id: string) => void;
  addVehicleToClient: (
    clientId: string,
    vehicle: Omit<Vehicle, 'id' | 'client_id' | 'is_sample'>,
  ) => Vehicle;
  updatePriceCard: (id: string, patch: Partial<PriceCard>) => void;
  updatePriceRule: (id: string, patch: Partial<PriceRule>) => void;
  addCatalogueItem: (item: Omit<VehicleCatalogueItem, 'id'>) => VehicleCatalogueItem;
  createJob: (input: CreateJobInput, toastText?: string) => Job;
  updateJob: (id: string, patch: Partial<Job>) => void;
  startJob: (id: string) => void;
  pauseJob: (id: string) => void;
  resumeJob: (id: string) => void;
  updateJobChecklist: (id: string, patch: Partial<JobChecklist>) => void;
  finishJob: (input: FinishJobInput) => {
    finishedJob: Job;
    rebookedJob: Job | null;
    learnedNote: string | null;
    createdIssue: ClientIssue | null;
  } | null;
  rescheduleJob: (id: string, newScheduledStart: string) => void;
  markJobPaid: (
    id: string,
    optsOrMethod?:
      | PaymentMethod
      | { method?: PaymentMethod; amount?: number; reference?: string },
  ) => void;
  deleteJob: (id: string) => void;
  togglePackedGear: (item: string) => void;
  togglePackListItem: (item: string) => void;
  markPackListReady: () => void;
  addPackListBaseItem: (item: string) => void;
  removePackListBaseItem: (item: string) => void;
  dismissMorningBriefing: () => void;
  reopenMorningBriefing: () => void;
  applyOptimisedRoute: (orderedJobs: Job[]) => void;
  markJobRainedOff: (jobId: string) => void;
  keepJobThroughWeatherAlert: (jobId: string) => void;
  setActiveRole: (role: 'owner' | 'staff') => void;
  resetWeatherThresholds: () => void;
  toggleSampleData: (enabled: boolean) => void;
  setEstateMapData: (imageUrl: string | null, configPatch: Partial<EstateMapConfig>) => Promise<void>;
  updateEstateMapConfig: (patch: Partial<EstateMapConfig>) => void;
  exportAllCSV: () => void;
  exportClientJSON: (clientId: string) => void;
  exportBackupJSON: () => void;
  importBackupJSON: (jsonText: string) => { ok: boolean; error?: string };
  resetOnboarding: () => void;
  // Phase 4 actions
  confirmStandingSlotBatch: (clientId: string, slots: { dateISO: string; time: string }[]) => number;
  pauseStandingSlot: (clientId: string, reason: StandingSlotPauseReason) => void;
  resumeStandingSlot: (clientId: string) => void;
  sellWashPack: (clientId: string, pricePaid: number) => WashPack;
  createGiftVoucher: (recipientName: string, value: number, purchaserClientId?: string | null) => GiftVoucher;
  redeemGiftVoucher: (code: string, clientId: string) => { ok: boolean; message: string };
  recordJobFeedback: (jobId: string, rating: number, tags: string[], note: string) => ClientIssue | null;
  resolveIssue: (issueId: string) => void;
  markIssueRecoverySent: (issueId: string) => void;
  addTestimonial: (input: Omit<Testimonial, 'id' | 'created_date'>) => Testimonial;
  updateTestimonial: (id: string, patch: Partial<Testimonial>) => void;
  recordReferralAsk: (clientId: string, outcome?: ReferralAskRecord['outcome']) => void;
  markMilestoneSent: (clientId: string, tag: string) => void;
  logClientMessage: (clientId: string, templateKey: string, text: string) => void;
  // Phase 5 actions
  recordPaymentReminderSent: (jobId: string, step: number) => void;
  cutoffUnpaidClient: (clientId: string) => void;
  addExpense: (input: Omit<Expense, 'id'>) => Expense;
  deleteExpense: (id: string) => void;
  upsertSupply: (item: Omit<SupplyItem, 'id'> & { id?: string }) => void;
  deleteSupply: (id: string) => void;
  addEquipmentWishlist: (
    input: Omit<EquipmentWishlistItem, 'id' | 'status' | 'bought_date'>,
  ) => EquipmentWishlistItem;
  markEquipmentBought: (id: string, logAsExpense?: boolean) => void;
  deleteEquipmentItem: (id: string) => void;
  updateHelper: (id: string, patch: Partial<Helper>) => void;
  markHelperJobsPaid: (helperId: string, jobIds: string[], method?: PaymentMethod) => void;
  markCashBanked: (amount: number) => void;
  exportAccountantTaxCSV: (taxYearLabel: string, startISO: string, endISO: string) => void;
  addManualWin: (text: string) => void;
  saveWeeklyReview: (review: WeeklyReview, commitments: string[]) => void;
  // Phase 6 actions
  addLead: (input: {
    name: string;
    phone: string;
    street_id: string;
    street?: string;
    stand_number?: string;
    vehicle_note?: string;
    source?: Client['source'];
    consent_source?: string;
    notes?: string;
  }) => { lead: Lead | null; duplicate: boolean; existingClient: Client | null };
  bulkImportLeads: (rawText: string) => {
    addedCount: number;
    duplicateCount: number;
    existingClientCount: number;
    invalidCount: number;
  };
  updateLead: (id: string, patch: Partial<Lead>) => void;
  moveLeadStage: (id: string, stage: LeadStage) => void;
  recordOutreachSent: (leadId: string, templateId: OutreachTemplateKind, variant: 'A' | 'B') => void;
  recordLeadReply: (leadId: string, objection: LeadObjection) => void;
  markLeadOptedOut: (leadId: string) => void;
  convertLeadToClient: (leadId: string) => Client | null;
  updateOutreachTemplate: (id: OutreachTemplateKind, patch: Partial<OutreachTemplate>) => void;
  updateGrowthSettings: (patch: Partial<GrowthSettings>) => void;
  createReferralEntry: (input: {
    referrer_client_id: string;
    referee_name: string;
    referee_phone?: string;
  }) => ReferralRecord | null;
  markReferralThankYouSent: (referralId: string) => void;
  submitBookingRequest: (input: {
    name: string;
    phone: string;
    street: string;
    stand_number: string;
    category: VehicleCategory;
    vehicle_make_model?: string;
    preferred_day: string;
    preferred_time_window: string;
    referral_code?: string;
    estimated_price: number;
    notes?: string;
    do_not_contact_preference?: boolean;
  }) => BookingRequest;
  approveBookingRequest: (id: string) => { client: Client; request: BookingRequest } | null;
  declineBookingRequest: (id: string) => void;
  toggleCampaignChecklistItem: (campaignId: string, itemId: string) => void;
  updateCampaign: (id: string, patch: Partial<CampaignItem>) => void;
  addCampaign: (input: { title: string; date_range: string; phase_tag: string; target: string }) => CampaignItem;
  addBeforeAfterPair: (
    input: Omit<BeforeAfterPair, 'id' | 'created_date'>,
  ) => BeforeAfterPair;
  updateBeforeAfterPair: (id: string, patch: Partial<BeforeAfterPair>) => void;
  deleteBeforeAfterPair: (id: string) => void;
  updatePosterVariant: (id: string, copy: string) => void;
}

const AppContext = createContext<AppContextValue | null>(null);

export function getElapsedJobMs(job: Job, nowMs = Date.now()): number {
  const base = job.timer_accumulated_ms || 0;
  if (job.timer_running_since) {
    const startMs = new Date(job.timer_running_since).getTime();
    if (Number.isFinite(startMs)) {
      return base + Math.max(0, nowMs - startMs);
    }
  }
  return base;
}

export function recomputeClientMetrics(state: AppDataState): AppDataState {
  const todayISO = getTodayISO();
  const completedCountByClient = new Map<string, number>();

  const updatedClients = state.clients.map((client) => {
    const completedJobs: Job[] = state.jobs
      .filter((j) => j.client_id === client.id && j.status === 'done')
      .sort((a, b) => a.scheduled_start.localeCompare(b.scheduled_start));

    const total_washes = completedJobs.length;
    completedCountByClient.set(client.id, total_washes);
    const last_wash_date =
      total_washes > 0 ? completedJobs[total_washes - 1].scheduled_start.slice(0, 10) : null;

    const jobRevenue = completedJobs.reduce(
      (sum, j) => sum + (j.final_price || 0) + (j.tip || 0),
      0,
    );
    const paymentRevenue = state.payments
      .filter((p) => p.client_id === client.id)
      .reduce((sum, p) => sum + (p.amount || 0), 0);
    const lifetime_value = paymentRevenue > 0 ? paymentRevenue : jobRevenue;

    let average_interval_days: number | null = null;
    if (total_washes >= 2) {
      const firstMs = new Date(completedJobs[0].scheduled_start).getTime();
      const lastMs = new Date(completedJobs[total_washes - 1].scheduled_start).getTime();
      const diffDays = Math.max(1, Math.round((lastMs - firstMs) / (1000 * 60 * 60 * 24)));
      average_interval_days = Math.round(diffDays / (total_washes - 1));
    }

    // Recompute dynamic status; leads automatically graduate out of 'lead' once a wash is completed
    let nextStatus = client.status;
    let nextJoinedDate = client.joined_date;
    const wasLead = client.status === 'lead';
    if (wasLead && total_washes > 0) {
      nextJoinedDate = completedJobs[0].scheduled_start.slice(0, 10) || todayISO;
    }

    const preEvaluated: Client = {
      ...client,
      joined_date: nextJoinedDate,
      total_washes,
      last_wash_date,
      lifetime_value,
      average_interval_days,
    };

    if (total_washes > 0) {
      const churn = evaluateChurnRisk(preEvaluated, state.jobs, state.settings, todayISO);
      if (churn.isLapsed) {
        nextStatus = 'lapsed';
      } else if (churn.atRisk) {
        nextStatus = 'at_risk';
      } else if (client.standing_slot !== 'none' || total_washes >= 3) {
        nextStatus = 'regular';
      } else {
        const joinedDays = daysBetweenISO(nextJoinedDate || todayISO, todayISO);
        nextStatus = joinedDays <= 30 && total_washes <= 1 ? 'new' : 'active';
      }
    }

    if (
      client.total_washes === total_washes &&
      client.last_wash_date === last_wash_date &&
      client.lifetime_value === lifetime_value &&
      client.average_interval_days === average_interval_days &&
      client.status === nextStatus &&
      client.joined_date === nextJoinedDate
    ) {
      return client;
    }

    return {
      ...client,
      joined_date: nextJoinedDate,
      total_washes,
      last_wash_date,
      lifetime_value,
      average_interval_days,
      status: nextStatus,
    };
  });

  // Sync linked Growth leads to 'client' as soon as any wash is completed
  let leadsChanged = false;
  const updatedLeads = state.leads.map((lead) => {
    if (!lead.linked_client_id || lead.stage === 'opted_out') return lead;
    const washes = completedCountByClient.get(lead.linked_client_id) ?? 0;
    if (washes > 0 && (lead.stage !== 'client' || !lead.is_existing_client)) {
      leadsChanged = true;
      return {
        ...lead,
        stage: 'client' as LeadStage,
        is_existing_client: true,
      };
    }
    return lead;
  });

  return {
    ...state,
    clients: updatedClients,
    leads: leadsChanged ? updatedLeads : state.leads,
  };
}

function hydrateState(): AppDataState {
  const base = createInitialAppState();
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return base;
    const parsed = JSON.parse(raw) as Partial<AppDataState>;

    const mergedSettings: Settings = {
      ...DEFAULT_SETTINGS,
      ...(parsed.settings ?? {}),
      duo_minutes: {
        ...DEFAULT_SETTINGS.duo_minutes,
        ...(parsed.settings?.duo_minutes ?? {}),
      },
      solo_minutes: {
        ...DEFAULT_SETTINGS.solo_minutes,
        ...(parsed.settings?.solo_minutes ?? {}),
      },
      caravan_length_modifiers: {
        ...DEFAULT_SETTINGS.caravan_length_modifiers,
        ...(parsed.settings?.caravan_length_modifiers ?? {}),
      },
      bank_details: {
        ...DEFAULT_SETTINGS.bank_details,
        ...(parsed.settings?.bank_details ?? {}),
      },
      weather_thresholds: {
        ...DEFAULT_WEATHER_THRESHOLDS,
        ...(parsed.settings?.weather_thresholds ?? {}),
      },
      message_templates: {
        ...DEFAULT_MESSAGE_TEMPLATES,
        ...(parsed.settings?.message_templates ?? {}),
      },
      public_holidays:
        parsed.settings?.public_holidays && parsed.settings.public_holidays.length > 0
          ? parsed.settings.public_holidays
          : [...DEFAULT_SETTINGS.public_holidays],
      school_holidays:
        parsed.settings?.school_holidays && parsed.settings.school_holidays.length > 0
          ? parsed.settings.school_holidays
          : [...DEFAULT_SETTINGS.school_holidays],
      owner_away_dates: parsed.settings?.owner_away_dates ?? [],
      pack_list_base_items:
        parsed.settings?.pack_list_base_items && parsed.settings.pack_list_base_items.length > 0
          ? parsed.settings.pack_list_base_items
          : [...DEFAULT_PACK_LIST_ITEMS],
      pack_list_checked: parsed.settings?.pack_list_checked ?? [],
      money_buckets: {
        ...DEFAULT_MONEY_BUCKETS,
        ...(parsed.settings?.money_buckets ?? {}),
      },
      next_receipt_seq: parsed.settings?.next_receipt_seq ?? 1,
      cash_banked_total: parsed.settings?.cash_banked_total ?? 0,
      reminder_rules: {
        ...DEFAULT_REMINDER_RULES,
        ...(parsed.settings?.reminder_rules ?? {}),
      },
      growth_settings: {
        ...DEFAULT_GROWTH_SETTINGS,
        ...(parsed.settings?.growth_settings ?? {}),
      },
    };

    const existingCards =
      parsed.price_cards && parsed.price_cards.length > 0 ? parsed.price_cards : SEED_PRICE_CARDS;
    const missingCards = SEED_PRICE_CARDS.filter(
      (sc) => !existingCards.some((ec) => ec.id === sc.id),
    );
    // Sync 2026 big hatchback rule (165 -> 180 if untouched)
    const syncedCards = [...existingCards, ...missingCards].map((c) =>
      c.id === 'pc_2026_big_hatchback' && c.standard_price === 165
        ? { ...c, standard_price: 180, regular_price: 180 }
        : c,
    );

    // Ensure catalogue includes VW T-Roc and Corolla Cross as SUV
    const existingCat =
      parsed.vehicle_catalogue && parsed.vehicle_catalogue.length > 0
        ? parsed.vehicle_catalogue
        : SEED_VEHICLE_CATALOGUE;
    const missingCat = SEED_VEHICLE_CATALOGUE.filter(
      (s) => !existingCat.some((e) => e.id === s.id),
    );
    const syncedCatalogue = [...existingCat, ...missingCat].map((item) =>
      item.make === 'Toyota' && item.model === 'Corolla Cross'
        ? { ...item, category: 'suv' as const, default_duration_minutes: 90 }
        : item,
    );

    const syncedJobs = (parsed.jobs ?? []).map((j) => ({
      ...j,
      timer_running_since: j.timer_running_since ?? null,
      timer_accumulated_ms: j.timer_accumulated_ms ?? 0,
      referral_credit_applied: j.referral_credit_applied ?? 0,
      price_override: j.price_override ?? null,
      price_override_reason: j.price_override_reason ?? null,
      checklist: j.checklist ?? {
        before_photo: (j.photos_before?.length ?? 0) > 0,
        tap_and_shade: false,
        existing_marks: false,
      },
      hourly_rate_achieved: j.hourly_rate_achieved ?? null,
      learned_note: j.learned_note ?? null,
      weather_alert_decision: j.weather_alert_decision ?? null,
      route_order: j.route_order ?? null,
      feedback_tags: j.feedback_tags ?? [],
      pack_id: j.pack_id ?? null,
      same_visit_discount: j.same_visit_discount ?? 0,
      stamp_reward_note: j.stamp_reward_note ?? null,
      receipt_number: j.receipt_number ?? null,
      paid_amount: j.paid_amount ?? (j.payment_status === 'paid' ? j.final_price : 0),
      helper_id: j.helper_id ?? null,
      helper_pay_amount: j.helper_pay_amount ?? 0,
      helper_paid: j.helper_paid ?? false,
      helper_paid_date: j.helper_paid_date ?? null,
      equipment_used_ids: j.equipment_used_ids ?? [],
      payment_reminders_sent: j.payment_reminders_sent ?? [],
    }));

    const syncedHelpers: Helper[] =
      parsed.helpers && parsed.helpers.length > 0
        ? parsed.helpers.map((h) => ({
            ...h,
            pay_type: h.pay_type ?? 'per_day',
            pay_value: h.pay_value ?? 150,
          }))
        : DEFAULT_HELPERS;

    const hydrated: AppDataState = {
      ...base,
      ...parsed,
      settings: mergedSettings,
      vehicle_catalogue: syncedCatalogue,
      price_cards: syncedCards,
      price_rules:
        parsed.price_rules && parsed.price_rules.length > 0 ? parsed.price_rules : SEED_PRICE_RULES,
      jobs: syncedJobs,
      helpers: syncedHelpers,
      estate_map: {
        ...base.estate_map,
        ...(parsed.estate_map ?? {}),
      },
      recent_client_ids: parsed.recent_client_ids ?? [],
      packed_gear_date: parsed.packed_gear_date ?? '',
      packed_gear: parsed.packed_gear ?? [],
      weather_preview_mode: parsed.weather_preview_mode ?? 'live',
      wash_packs: parsed.wash_packs ?? [],
      gift_vouchers: parsed.gift_vouchers ?? [],
      issues: parsed.issues ?? [],
      testimonials: parsed.testimonials ?? [],
      message_logs: parsed.message_logs ?? [],
      expenses: parsed.expenses ?? [],
      supplies: parsed.supplies !== undefined ? parsed.supplies : [...DEFAULT_SUPPLIES],
      equipment_wishlist: parsed.equipment_wishlist ?? [],
      price_history:
        parsed.price_history && parsed.price_history.length > 0
          ? parsed.price_history
          : [...SEED_PRICE_HISTORY],
      leads: parsed.leads ?? [],
      outreach_templates:
        parsed.outreach_templates && parsed.outreach_templates.length > 0
          ? parsed.outreach_templates
          : SEED_OUTREACH_TEMPLATES,
      referrals: parsed.referrals ?? [],
      booking_requests: parsed.booking_requests ?? [],
      campaigns:
        parsed.campaigns && parsed.campaigns.length > 0
          ? parsed.campaigns
          : SEED_CAMPAIGNS,
      before_after_pairs: parsed.before_after_pairs ?? [],
      poster_variants:
        parsed.poster_variants && parsed.poster_variants.length > 0
          ? parsed.poster_variants
          : SEED_POSTER_VARIANTS,
    };
    return recomputeClientMetrics(hydrated);
  } catch {
    return base;
  }
}

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [state, setState] = useState<AppDataState>(() => hydrateState());
  const [estateMapImage, setEstateMapImage] = useState<string | null>(null);
  const [weather, setWeather] = useState<WeatherForecast | null>(() => loadCachedWeather());
  const [weatherLoading, setWeatherLoading] = useState(false);
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  useEffect(() => {
    loadEstateMapImage().then((img) => {
      if (img) setEstateMapImage(img);
    });
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Ignore storage quota errors
    }
  }, [state]);

  const refreshWeather = useCallback(async () => {
    if (state.weather_preview_mode !== 'live') {
      setWeather(buildSyntheticForecast(state.weather_preview_mode));
      return;
    }
    const lat = state.settings.estate_latitude ?? DEFAULT_ESTATE_COORDS.latitude;
    const lng = state.settings.estate_longitude ?? DEFAULT_ESTATE_COORDS.longitude;
    setWeatherLoading(true);
    try {
      const fresh = await fetchOpenMeteoForecast(lat, lng);
      setWeather(fresh);
    } catch {
      const cached = loadCachedWeather();
      if (cached) {
        setWeather({ ...cached, is_stale: true });
      } else {
        setWeather({ ...buildSyntheticForecast('clear_day'), is_stale: true });
      }
    } finally {
      setWeatherLoading(false);
    }
  }, [
    state.settings.estate_latitude,
    state.settings.estate_longitude,
    state.weather_preview_mode,
  ]);

  // Fetch weather on mount / coordinate change & refresh every 15 minutes
  useEffect(() => {
    refreshWeather();
    const interval = window.setInterval(refreshWeather, 15 * 60 * 1000);
    return () => window.clearInterval(interval);
  }, [refreshWeather]);

  const setWeatherPreviewMode = useCallback((mode: WeatherPreviewMode) => {
    setState((prev) => ({ ...prev, weather_preview_mode: mode }));
    if (mode === 'live') {
      setWeather(loadCachedWeather());
    } else {
      setWeather(buildSyntheticForecast(mode));
    }
  }, []);

  const dismissToast = useCallback(() => {
    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current);
      toastTimerRef.current = null;
    }
    setToast(null);
  }, []);

  const showToast = useCallback((message: string, undo?: () => void) => {
    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current);
    }
    const id = generateId('toast');
    setToast({ id, message, undo });
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
      toastTimerRef.current = null;
    }, undo ? 4800 : 2800);
  }, []);

  const commitState = useCallback((updater: (prev: AppDataState) => AppDataState) => {
    setState((prev) => recomputeClientMetrics(updater(prev)));
  }, []);

  const updateSettings = useCallback(
    (patch: Partial<Settings>, toastLabel?: string) => {
      commitState((prev) => ({
        ...prev,
        settings: {
          ...prev.settings,
          ...patch,
        },
      }));
      if (toastLabel) showToast(toastLabel);
    },
    [commitState, showToast],
  );

  const addStreet = useCallback(
    (name: string, stands_count?: number): Street | null => {
      const clean = name.trim();
      if (!clean) return null;
      const existing = state.streets.find((s) => s.name.toLowerCase() === clean.toLowerCase());
      if (existing) return existing;

      const street: Street = {
        id: generateId('st'),
        name: clean,
        stands_count,
        neighbours: [],
        is_sample: false,
      };
      commitState((prev) => ({
        ...prev,
        streets: [...prev.streets, street],
      }));
      return street;
    },
    [commitState, state.streets],
  );

  const updateStreet = useCallback(
    (id: string, patch: Partial<Street>) => {
      commitState((prev) => ({
        ...prev,
        streets: prev.streets.map((s) => (s.id === id ? { ...s, ...patch } : s)),
      }));
    },
    [commitState],
  );

  const removeStreet = useCallback(
    (id: string) => {
      const removed = state.streets.find((s) => s.id === id);
      if (!removed) return;
      commitState((prev) => ({
        ...prev,
        streets: prev.streets
          .filter((s) => s.id !== id)
          .map((s) => ({
            ...s,
            neighbours: s.neighbours?.filter((n) => n !== id) ?? [],
          })),
      }));
      showToast('Street removed', () => {
        commitState((prev) => ({
          ...prev,
          streets: [...prev.streets, removed],
        }));
      });
    },
    [commitState, showToast, state.streets],
  );

  const addClient = useCallback(
    (input: AddClientInput) => {
      const streetObj = state.streets.find((s) => s.id === input.street_id);
      const preferred =
        input.preferred_name?.trim() || input.full_name.trim().split(/\s+/)[0] || input.full_name.trim();
      const todayISO = getTodayISO();

      const matchedReferrer = input.referred_by
        ? state.clients.find((c) => c.id === input.referred_by) ?? null
        : input.referral_code_used?.trim()
        ? state.clients.find(
            (c) =>
              c.referral_code.toUpperCase() === input.referral_code_used!.trim().toUpperCase(),
          ) ?? null
        : null;

      const client: Client = {
        id: generateId('cl'),
        full_name: input.full_name.trim(),
        preferred_name: preferred,
        phone: input.phone.trim(),
        street_id: input.street_id,
        street: streetObj?.name ?? '',
        stand_number: input.stand_number?.trim() ?? '',
        latitude: null,
        longitude: null,
        location_source: 'none',
        status: input.standing_slot && input.standing_slot !== 'none' ? 'regular' : 'new',
        standing_slot: input.standing_slot ?? 'none',
        preferred_day: input.preferred_day ?? null,
        preferred_time_window: input.preferred_time_window ?? '',
        usual_payment_method: 'eft',
        source: matchedReferrer ? 'referral' : input.source ?? 'other',
        referred_by: matchedReferrer?.id ?? null,
        referral_code: generateReferralCode(preferred),
        joined_date: todayISO,
        do_not_contact: false,
        consent_source: input.consent_source ?? 'Added in app',
        consent_date: todayISO,
        tap_location_note: '',
        shade_available: false,
        dog_present: false,
        notes: input.notes?.trim() ?? '',
        tags: [],
        birthday: input.birthday ?? null,
        standing_slot_paused: false,
        standing_slot_pause_reason: null,
        standing_slot_skip_dates: [],
        credit_balance: 0,
        household_id: null,
        referral_asks: [],
        milestone_sent_tags: [],
        is_sample: false,
        total_washes: 0,
        last_wash_date: null,
        lifetime_value: 0,
        average_interval_days: null,
      };

      let vehicle: Vehicle | null = null;
      if (input.vehicle && (input.vehicle.make || input.vehicle.model)) {
        vehicle = {
          id: generateId('veh'),
          client_id: client.id,
          make: input.vehicle.make.trim() || 'Unknown',
          model: input.vehicle.model.trim() || 'Unknown model',
          category: input.vehicle.category,
          colour: input.vehicle.colour || 'White',
          cab_type: input.vehicle.cab_type,
          caravan_length_band: input.vehicle.caravan_length_band,
          photo: null,
          typical_dirt: 2,
          learned_solo_minutes: null,
          learned_duo_minutes: null,
          is_sample: false,
        };
      }

      const referralRecord: ReferralRecord | null = matchedReferrer
        ? {
            id: generateId('ref'),
            referrer_client_id: matchedReferrer.id,
            referee_client_id: client.id,
            referee_name: client.full_name,
            referee_phone: client.phone,
            code_used: matchedReferrer.referral_code,
            status: 'booked',
            created_date: todayISO,
            booked_date: todayISO,
            credited_date: null,
            credit_amount: state.settings.referral_credit_amount,
            thank_you_sent: false,
          }
        : null;

      commitState((prev) => ({
        ...prev,
        clients: [client, ...prev.clients],
        vehicles: vehicle ? [vehicle, ...prev.vehicles] : prev.vehicles,
        referrals: referralRecord ? [referralRecord, ...prev.referrals] : prev.referrals,
        recent_makes:
          vehicle && vehicle.make !== 'Unknown'
            ? [vehicle.make, ...prev.recent_makes.filter((m) => m !== vehicle!.make)].slice(0, 8)
            : prev.recent_makes,
        recent_models:
          vehicle && vehicle.model !== 'Unknown model'
            ? [vehicle.model, ...prev.recent_models.filter((m) => m !== vehicle!.model)].slice(0, 10)
            : prev.recent_models,
        recent_client_ids: [client.id, ...prev.recent_client_ids.filter((id) => id !== client.id)].slice(0, 10),
      }));

      showToast(
        matchedReferrer
          ? `Client added · Referral from ${matchedReferrer.preferred_name}`
          : 'Client added',
        () => {
          commitState((prev) => ({
            ...prev,
            clients: prev.clients.filter((c) => c.id !== client.id),
            vehicles: vehicle ? prev.vehicles.filter((v) => v.id !== vehicle!.id) : prev.vehicles,
            referrals: referralRecord
              ? prev.referrals.filter((r) => r.id !== referralRecord.id)
              : prev.referrals,
          }));
        },
      );

      return { client, vehicle };
    },
    [commitState, showToast, state.clients, state.settings.referral_credit_amount, state.streets],
  );

  const updateClient = useCallback(
    (id: string, patch: Partial<Client>) => {
      commitState((prev) => ({
        ...prev,
        clients: prev.clients.map((c) => (c.id === id ? { ...c, ...patch } : c)),
      }));
    },
    [commitState],
  );

  const mergeClients = useCallback(
    (keepId: string, duplicateId: string) => {
      if (keepId === duplicateId) return;
      commitState((prev) => {
        const keep = prev.clients.find((c) => c.id === keepId);
        const dup = prev.clients.find((c) => c.id === duplicateId);
        if (!keep || !dup) return prev;

        const mergedKeep: Client = {
          ...keep,
          notes: [keep.notes, dup.notes].filter(Boolean).join(' · '),
          credit_balance: (keep.credit_balance ?? 0) + (dup.credit_balance ?? 0),
          do_not_contact: keep.do_not_contact || dup.do_not_contact,
          referral_asks: [...(keep.referral_asks ?? []), ...(dup.referral_asks ?? [])],
          milestone_sent_tags: Array.from(
            new Set([...(keep.milestone_sent_tags ?? []), ...(dup.milestone_sent_tags ?? [])]),
          ),
        };

        return {
          ...prev,
          clients: prev.clients
            .filter((c) => c.id !== duplicateId)
            .map((c) => (c.id === keepId ? mergedKeep : c)),
          vehicles: prev.vehicles.map((v) =>
            v.client_id === duplicateId ? { ...v, client_id: keepId } : v,
          ),
          jobs: prev.jobs.map((j) =>
            j.client_id === duplicateId ? { ...j, client_id: keepId } : j,
          ),
          payments: prev.payments.map((p) =>
            p.client_id === duplicateId ? { ...p, client_id: keepId } : p,
          ),
          wash_packs: prev.wash_packs.map((wp) =>
            wp.client_id === duplicateId ? { ...wp, client_id: keepId } : wp,
          ),
          issues: prev.issues.map((is) =>
            is.client_id === duplicateId ? { ...is, client_id: keepId } : is,
          ),
          testimonials: prev.testimonials.map((t) =>
            t.client_id === duplicateId ? { ...t, client_id: keepId } : t,
          ),
          message_logs: prev.message_logs.map((ml) =>
            ml.client_id === duplicateId ? { ...ml, client_id: keepId } : ml,
          ),
          estate_map: {
            ...prev.estate_map,
            pins: prev.estate_map.pins.filter((p) => p.client_id !== duplicateId),
          },
        };
      });
      showToast('Duplicate client merged');
    },
    [commitState, showToast],
  );

  const deleteClientPermanently = useCallback(
    (id: string) => {
      commitState((prev) => ({
        ...prev,
        clients: prev.clients.filter((c) => c.id !== id),
        vehicles: prev.vehicles.filter((v) => v.client_id !== id),
        jobs: prev.jobs.filter((j) => j.client_id !== id),
        payments: prev.payments.filter((p) => p.client_id !== id),
        wash_packs: prev.wash_packs.filter((wp) => wp.client_id !== id),
        issues: prev.issues.filter((iss) => iss.client_id !== id),
        testimonials: prev.testimonials.filter((t) => t.client_id !== id),
        message_logs: prev.message_logs.filter((ml) => ml.client_id !== id),
        estate_map: {
          ...prev.estate_map,
          pins: prev.estate_map.pins.filter((pin) => pin.client_id !== id),
        },
      }));
      showToast('Client data, photos and messages deleted');
    },
    [commitState, showToast],
  );

  const addVehicleToClient = useCallback(
    (clientId: string, vehicleInput: Omit<Vehicle, 'id' | 'client_id' | 'is_sample'>): Vehicle => {
      const vehicle: Vehicle = {
        ...vehicleInput,
        id: generateId('veh'),
        client_id: clientId,
        is_sample: false,
      };
      commitState((prev) => ({
        ...prev,
        vehicles: [vehicle, ...prev.vehicles],
      }));
      showToast('Vehicle added');
      return vehicle;
    },
    [commitState, showToast],
  );

  const updatePriceCard = useCallback(
    (id: string, patch: Partial<PriceCard>) => {
      const today = getTodayISO();
      commitState((prev) => {
        const existing = prev.price_cards.find((pc) => pc.id === id);
        if (!existing) return prev;
        const nextStandard = patch.standard_price ?? existing.standard_price;
        const nextRegular = patch.regular_price ?? existing.regular_price;
        const changed =
          nextStandard !== existing.standard_price || nextRegular !== existing.regular_price;

        let nextHistory = prev.price_history;
        if (changed) {
          const sameDayIdx = prev.price_history.findIndex(
            (h) => h.effective_date === today && h.category === existing.category,
          );
          if (sameDayIdx >= 0) {
            nextHistory = prev.price_history.map((h, i) =>
              i === sameDayIdx
                ? { ...h, new_standard: nextStandard, new_regular: nextRegular }
                : h,
            );
          } else {
            const log: PriceChangeLog = {
              id: generateId('ph'),
              effective_date: today,
              category: existing.category,
              old_standard: existing.standard_price,
              new_standard: nextStandard,
              old_regular: existing.regular_price,
              new_regular: nextRegular,
              note: existing.label,
            };
            nextHistory = [log, ...prev.price_history];
          }
        }

        return {
          ...prev,
          price_cards: prev.price_cards.map((pc) => (pc.id === id ? { ...pc, ...patch } : pc)),
          price_history: nextHistory,
        };
      });
    },
    [commitState],
  );

  const updatePriceRule = useCallback(
    (id: string, patch: Partial<PriceRule>) => {
      commitState((prev) => ({
        ...prev,
        price_rules: prev.price_rules.map((r) => (r.id === id ? { ...r, ...patch } : r)),
      }));
    },
    [commitState],
  );

  const addCatalogueItem = useCallback(
    (item: Omit<VehicleCatalogueItem, 'id'>): VehicleCatalogueItem => {
      const full: VehicleCatalogueItem = {
        ...item,
        id: generateId('vc'),
      };
      commitState((prev) => ({
        ...prev,
        vehicle_catalogue: [full, ...prev.vehicle_catalogue],
      }));
      return full;
    },
    [commitState],
  );

  const createJob = useCallback(
    (input: CreateJobInput, toastText?: string): Job => {
      const isDone = Boolean(input.already_done);
      const jobDate = input.scheduled_start.slice(0, 10);
      const targetLead = input.lead_id
        ? state.leads.find((l) => l.id === input.lead_id) ?? null
        : null;

      let effectiveClientId = input.client_id;
      let client = effectiveClientId
        ? state.clients.find((c) => c.id === effectiveClientId) ?? null
        : null;
      let createdLeadStreet: Street | null = null;
      let createdLeadClient: Client | null = null;
      let createdLeadVehicle: Vehicle | null = null;
      const prevLeadSnapshot: Lead | null = targetLead ? { ...targetLead } : null;

      if (!client && targetLead) {
        if (targetLead.linked_client_id) {
          client = state.clients.find((c) => c.id === targetLead.linked_client_id) ?? null;
        }
        if (!client && targetLead.phone) {
          const norm = normalisePhone(targetLead.phone);
          if (norm.length >= 9) {
            client = state.clients.find((c) => normalisePhone(c.phone) === norm) ?? null;
          }
        }
        if (!client) {
          let streetObj = state.streets.find(
            (s) =>
              (targetLead.street_id && s.id === targetLead.street_id) ||
              (targetLead.street && s.name.toLowerCase() === targetLead.street.toLowerCase()),
          );
          if (!streetObj) {
            const stName = targetLead.street?.trim() || state.settings.estate_name || 'Estate';
            createdLeadStreet = {
              id: generateId('st'),
              name: stName,
              stands_count: 15,
              is_sample: false,
            };
            streetObj = createdLeadStreet;
          }
          const fullName = targetLead.name.trim();
          const preferred = fullName.split(/\s+/)[0] || fullName;
          createdLeadClient = {
            id: generateId('cl'),
            full_name: fullName,
            preferred_name: preferred,
            phone: targetLead.phone.trim(),
            street_id: streetObj.id,
            street: streetObj.name,
            stand_number: targetLead.stand_number?.trim() ?? '',
            latitude: null,
            longitude: null,
            location_source: 'none',
            status: isDone ? 'new' : 'lead',
            standing_slot: 'none',
            preferred_day: null,
            preferred_time_window: '',
            usual_payment_method: 'eft',
            source: targetLead.source,
            referred_by: null,
            referral_code: generateReferralCode(preferred),
            joined_date: jobDate || getTodayISO(),
            do_not_contact: targetLead.do_not_contact,
            consent_source: targetLead.consent_source || 'Growth lead booking',
            consent_date: targetLead.consent_date || getTodayISO(),
            tap_location_note: '',
            shade_available: false,
            dog_present: false,
            notes: [targetLead.vehicle_note, targetLead.notes].filter(Boolean).join(' · '),
            tags: [],
            birthday: null,
            standing_slot_paused: false,
            standing_slot_pause_reason: null,
            standing_slot_skip_dates: [],
            credit_balance: 0,
            household_id: null,
            referral_asks: [],
            milestone_sent_tags: [],
            is_sample: false,
            total_washes: 0,
            last_wash_date: null,
            lifetime_value: 0,
            average_interval_days: null,
          };
          client = createdLeadClient;
        }
        effectiveClientId = client.id;
      }

      if (
        client &&
        input.lead_vehicle &&
        (input.lead_vehicle.make.trim() || input.lead_vehicle.model.trim())
      ) {
        createdLeadVehicle = {
          id: generateId('veh'),
          client_id: client.id,
          make: input.lead_vehicle.make.trim() || 'Unknown',
          model: input.lead_vehicle.model.trim() || 'Unknown model',
          category: input.lead_vehicle.category,
          colour: input.lead_vehicle.colour || 'White',
          photo: null,
          typical_dirt: 2,
          learned_solo_minutes: null,
          learned_duo_minutes: null,
          is_sample: false,
        };
      }

      const effectiveVehicleId = createdLeadVehicle?.id ?? input.vehicle_id;
      const vehicle =
        createdLeadVehicle ??
        (effectiveVehicleId ? state.vehicles.find((v) => v.id === effectiveVehicleId) ?? null : null);
      const resolvedCat =
        input.category ??
        (vehicle ? resolveVehicleCategory(vehicle.category, state.settings) : 'small');

      const pricing = calculateJobPricing({
        category: resolvedCat,
        jobDateISO: input.scheduled_start,
        client,
        existingClientJobs: state.jobs,
        priceCards: state.price_cards,
        priceRules: state.price_rules,
        settings: state.settings,
        caravanLengthBand: vehicle?.caravan_length_band,
        heavySoil: input.heavy_soil,
        applyReferralCredit: input.apply_referral_credit,
        sameVisitDiscount: input.same_visit_discount,
        useWashPack: Boolean(input.use_pack_id),
        priceOverride: input.price_override,
      });

      const isPaid = Boolean(
        isDone && (input.paid || (Boolean(input.use_pack_id) && pricing.finalPrice === 0)),
      );
      const payMethod: PaymentMethod = input.payment_method ?? client?.usual_payment_method ?? 'eft';
      const nowIso = new Date().toISOString();
      const durationMins = Math.max(15, Math.round(input.duration_minutes));
      const hourlyAchieved = isDone ? calculateHourlyRate(pricing.finalPrice, durationMins) : null;
      const primaryHelper = state.helpers.find((h) => h.active) ?? state.helpers[0] ?? null;
      const sameDayHelperJobsCount = input.helper_present
        ? state.jobs.filter(
            (j) =>
              j.helper_present &&
              j.scheduled_start.startsWith(jobDate) &&
              j.status !== 'cancelled' &&
              j.status !== 'rained_off' &&
              j.status !== 'no_show',
          ).length
        : 0;
      const helperPayAmount = input.helper_present
        ? computeHelperPayForJob(pricing.finalPrice, primaryHelper, sameDayHelperJobsCount)
        : 0;
      const seq = state.settings.next_receipt_seq || 1;
      const assignedReceipt = isDone ? formatReceiptNumber(seq, input.scheduled_start) : null;

      const job: Job = {
        id: generateId('job'),
        client_id: effectiveClientId,
        vehicle_id: effectiveVehicleId,
        scheduled_start: input.scheduled_start,
        actual_start: isDone ? nowIso : null,
        actual_end: isDone ? nowIso : null,
        timer_running_since: null,
        timer_accumulated_ms: isDone ? durationMins * 60000 : 0,
        duration_minutes: durationMins,
        status: isDone ? 'done' : 'scheduled',
        category: resolvedCat,
        base_price: pricing.standardPrice,
        regular_rate_applied: pricing.regularRateApplied,
        heavy_soil: input.heavy_soil,
        surcharge: pricing.heavySoilSurcharge,
        discount_type: pricing.firstWashDiscount > 0 ? 'first_wash' : null,
        discount_amount:
          pricing.firstWashDiscount + pricing.regularSavings + pricing.sameVisitDiscount,
        referral_credit_applied: pricing.referralCreditDiscount,
        final_price: pricing.finalPrice,
        price_override: input.price_override ?? null,
        price_override_reason: input.price_override_reason ?? null,
        tip: 0,
        payment_status: isPaid ? 'paid' : 'unpaid',
        payment_method: payMethod,
        paid_date: isPaid ? getTodayISO() : null,
        paid_amount: isPaid ? pricing.finalPrice : 0,
        receipt_number: assignedReceipt,
        helper_present: input.helper_present,
        helper_id: input.helper_present ? primaryHelper?.id ?? null : null,
        helper_pay_amount: helperPayAmount,
        helper_paid: false,
        helper_paid_date: null,
        equipment_used_ids: [],
        payment_reminders_sent: [],
        weather_snapshot: isDone ? input.weather_snapshot ?? null : null,
        checklist: {
          before_photo: false,
          tap_and_shade: false,
          existing_marks: false,
        },
        rating: null,
        notes: input.notes?.trim() ?? '',
        photos_before: [],
        photos_after: [],
        rebooked: false,
        hourly_rate_achieved: hourlyAchieved,
        learned_note: null,
        feedback_tags: [],
        pack_id: input.use_pack_id ?? null,
        same_visit_discount: pricing.sameVisitDiscount,
        stamp_reward_note: input.stamp_reward_note ?? null,
        is_sample: false,
      };

      const paymentRecord: Payment | null =
        isDone && isPaid && job.final_price > 0
          ? {
              id: generateId('pay'),
              job_id: job.id,
              client_id: job.client_id,
              amount: job.final_price,
              method: payMethod,
              reference: input.payment_reference?.trim() || undefined,
              date: getTodayISO(),
              is_sample: false,
            }
          : null;

      // Double-sided referral credit logic (R30 off for referee + R30 credit for referrer, max 3/month)
      const monthYM = jobDate.slice(0, 7);
      const refCreditAmt = state.settings.referral_credit_amount || 30;
      const monthlyCap = state.settings.growth_settings?.referral_monthly_cap ?? 3;
      const referrerId = client?.referred_by ?? null;
      const alreadyCreditedReferee = Boolean(
        referrerId &&
          state.referrals.some(
            (r) =>
              r.referrer_client_id === referrerId &&
              r.referee_client_id === client?.id &&
              (r.status === 'credited' || r.status === 'capped'),
          ),
      );
      const shouldRewardReferrer = Boolean(
        pricing.referralCreditDiscount > 0 && referrerId && client && !alreadyCreditedReferee,
      );
      const canEarnCredit = shouldRewardReferrer && referrerId
        ? canReferrerEarnCredit(state.referrals, referrerId, monthYM, monthlyCap)
        : false;
      const shouldDeductOwnCredit = Boolean(
        !shouldRewardReferrer &&
          pricing.referralCreditDiscount > 0 &&
          client &&
          (client.credit_balance ?? 0) > 0,
      );

      commitState((prev) => {
        let nextReferrals = prev.referrals;
        let nextClients = createdLeadClient ? [createdLeadClient, ...prev.clients] : prev.clients;
        const nextVehicles = createdLeadVehicle
          ? [createdLeadVehicle, ...prev.vehicles]
          : prev.vehicles;
        const nextStreets = createdLeadStreet
          ? [...prev.streets, createdLeadStreet]
          : prev.streets;

        if (shouldRewardReferrer && referrerId && client) {
          const existingIdx = prev.referrals.findIndex(
            (r) => r.referrer_client_id === referrerId && r.referee_client_id === client!.id,
          );
          const nextStatus: ReferralRecord['status'] = canEarnCredit ? 'credited' : 'capped';
          if (existingIdx >= 0) {
            nextReferrals = prev.referrals.map((r, i) =>
              i === existingIdx
                ? {
                    ...r,
                    status: nextStatus,
                    credited_date: canEarnCredit ? jobDate : null,
                    credit_amount: canEarnCredit ? refCreditAmt : 0,
                  }
                : r,
            );
          } else {
            const refClient = nextClients.find((c) => c.id === referrerId);
            nextReferrals = [
              {
                id: generateId('ref'),
                referrer_client_id: referrerId,
                referee_client_id: client.id,
                referee_name: client.full_name,
                referee_phone: client.phone,
                code_used: refClient?.referral_code ?? '',
                status: nextStatus,
                created_date: jobDate,
                booked_date: jobDate,
                credited_date: canEarnCredit ? jobDate : null,
                credit_amount: canEarnCredit ? refCreditAmt : 0,
                thank_you_sent: false,
              },
              ...prev.referrals,
            ];
          }
          if (canEarnCredit) {
            nextClients = nextClients.map((c) =>
              c.id === referrerId
                ? { ...c, credit_balance: (c.credit_balance ?? 0) + refCreditAmt }
                : c,
            );
          }
        } else if (shouldDeductOwnCredit && client) {
          nextClients = nextClients.map((c) =>
            c.id === client!.id
              ? {
                  ...c,
                  credit_balance: Math.max(
                    0,
                    (c.credit_balance ?? 0) - pricing.referralCreditDiscount,
                  ),
                }
              : c,
          );
        }

        // Sync linked lead stage (booked for future wash, client once completed)
        const nextLeads = prev.leads.map((l) => {
          const matchesTarget = targetLead && l.id === targetLead.id;
          const matchesClient = l.linked_client_id === effectiveClientId;
          if (!matchesTarget && !matchesClient) return l;
          if (l.stage === 'opted_out') return l;
          if (isDone) {
            return {
              ...l,
              linked_client_id: effectiveClientId,
              is_existing_client: true,
              stage: 'client' as LeadStage,
            };
          }
          return {
            ...l,
            linked_client_id: effectiveClientId,
            stage: l.stage === 'client' ? ('client' as LeadStage) : ('booked' as LeadStage),
          };
        });

        return {
          ...prev,
          settings: isDone
            ? { ...prev.settings, next_receipt_seq: (prev.settings.next_receipt_seq || 1) + 1 }
            : prev.settings,
          streets: nextStreets,
          clients: nextClients,
          vehicles: nextVehicles,
          referrals: nextReferrals,
          leads: nextLeads,
          supplies: isDone
            ? prev.supplies.map((s) =>
                s.active && s.washes_per_unit > 0
                  ? {
                      ...s,
                      quantity: Math.max(0, Number((s.quantity - 1 / s.washes_per_unit).toFixed(4))),
                    }
                  : s,
              )
            : prev.supplies,
          jobs: [job, ...prev.jobs],
          payments: paymentRecord ? [paymentRecord, ...prev.payments] : prev.payments,
          wash_packs: input.use_pack_id
            ? prev.wash_packs.map((wp) => {
                if (wp.id !== input.use_pack_id) return wp;
                const nextRem = Math.max(0, wp.remaining_washes - 1);
                return { ...wp, remaining_washes: nextRem, active: nextRem > 0 };
              })
            : prev.wash_packs,
          recent_client_ids: [
            effectiveClientId,
            ...prev.recent_client_ids.filter((id) => id !== effectiveClientId),
          ].slice(0, 10),
        };
      });

      if (toastText) {
        showToast(toastText, () => {
          commitState((prev) => ({
            ...prev,
            streets: createdLeadStreet
              ? prev.streets.filter((s) => s.id !== createdLeadStreet!.id)
              : prev.streets,
            clients: createdLeadClient
              ? prev.clients.filter((c) => c.id !== createdLeadClient!.id)
              : prev.clients,
            vehicles: createdLeadVehicle
              ? prev.vehicles.filter((v) => v.id !== createdLeadVehicle!.id)
              : prev.vehicles,
            leads: prevLeadSnapshot
              ? prev.leads.map((l) => (l.id === prevLeadSnapshot.id ? prevLeadSnapshot : l))
              : prev.leads,
            jobs: prev.jobs.filter((j) => j.id !== job.id),
            payments: paymentRecord
              ? prev.payments.filter((p) => p.id !== paymentRecord.id)
              : prev.payments,
            wash_packs: input.use_pack_id
              ? prev.wash_packs.map((wp) =>
                  wp.id === input.use_pack_id
                    ? {
                        ...wp,
                        remaining_washes: Math.min(wp.total_washes, wp.remaining_washes + 1),
                        active: true,
                      }
                    : wp,
                )
              : prev.wash_packs,
          }));
        });
      }

      return job;
    },
    [
      commitState,
      showToast,
      state.clients,
      state.helpers,
      state.jobs,
      state.leads,
      state.price_cards,
      state.price_rules,
      state.referrals,
      state.settings,
      state.settings.estate_name,
      state.streets,
      state.vehicles,
    ],
  );

  const updateJob = useCallback(
    (id: string, patch: Partial<Job>) => {
      commitState((prev) => ({
        ...prev,
        jobs: prev.jobs.map((j) => (j.id === id ? { ...j, ...patch } : j)),
      }));
    },
    [commitState],
  );

  const startJob = useCallback(
    (id: string) => {
      const nowIso = new Date().toISOString();
      commitState((prev) => ({
        ...prev,
        jobs: prev.jobs.map((j) =>
          j.id === id
            ? {
                ...j,
                status: 'in_progress',
                actual_start: j.actual_start ?? nowIso,
                timer_running_since: j.timer_running_since ?? nowIso,
              }
            : j,
        ),
      }));
    },
    [commitState],
  );

  const pauseJob = useCallback(
    (id: string) => {
      const nowMs = Date.now();
      commitState((prev) => ({
        ...prev,
        jobs: prev.jobs.map((j) => {
          if (j.id !== id || !j.timer_running_since) return j;
          const elapsed = getElapsedJobMs(j, nowMs);
          return {
            ...j,
            timer_accumulated_ms: elapsed,
            timer_running_since: null,
          };
        }),
      }));
    },
    [commitState],
  );

  const resumeJob = useCallback(
    (id: string) => {
      const nowIso = new Date().toISOString();
      commitState((prev) => ({
        ...prev,
        jobs: prev.jobs.map((j) =>
          j.id === id && !j.timer_running_since
            ? {
                ...j,
                timer_running_since: nowIso,
              }
            : j,
        ),
      }));
    },
    [commitState],
  );

  const updateJobChecklist = useCallback(
    (id: string, patch: Partial<JobChecklist>) => {
      commitState((prev) => ({
        ...prev,
        jobs: prev.jobs.map((j) =>
          j.id === id ? { ...j, checklist: { ...j.checklist, ...patch } } : j,
        ),
      }));
    },
    [commitState],
  );

  const finishJob = useCallback(
    (input: FinishJobInput) => {
      const target = state.jobs.find((j) => j.id === input.job_id);
      if (!target) return null;

      const nowMs = Date.now();
      const nowIso = new Date(nowMs).toISOString();
      const elapsedMs = getElapsedJobMs(target, nowMs);
      const actualMinutes = Math.max(10, Math.round(elapsedMs / 60000) || target.duration_minutes);
      const totalMoney = target.final_price + (input.tip || 0);
      const hourlyAchieved = calculateHourlyRate(totalMoney, actualMinutes);

      // Learning calculation: update category & vehicle averages after 3+ completed jobs (solo vs helper separately)
      const isSolo = !target.helper_present;
      const sameCategoryModeJobs = state.jobs.filter(
        (j) =>
          j.id !== target.id &&
          j.status === 'done' &&
          j.category === target.category &&
          j.helper_present === target.helper_present &&
          j.duration_minutes > 0,
      );
      const allCatDurations = [...sameCategoryModeJobs.map((j) => j.duration_minutes), actualMinutes];

      let learnedNote: string | null = null;
      let updatedSettings = state.settings;
      if (state.settings.learn_from_jobs && allCatDurations.length >= 3) {
        const avg = Math.round(
          allCatDurations.reduce((a, b) => a + b, 0) / allCatDurations.length / 5,
        ) * 5;
        updatedSettings = {
          ...state.settings,
          solo_minutes: isSolo
            ? { ...state.settings.solo_minutes, [target.category]: avg }
            : state.settings.solo_minutes,
          duo_minutes: !isSolo
            ? { ...state.settings.duo_minutes, [target.category]: avg }
            : state.settings.duo_minutes,
        };
        learnedNote = `Updated from your last ${allCatDurations.length} jobs`;
      }

      // Vehicle-level learning after 3 jobs on the same vehicle
      const sameVehicleModeJobs = state.jobs.filter(
        (j) =>
          j.id !== target.id &&
          j.status === 'done' &&
          j.vehicle_id === target.vehicle_id &&
          j.helper_present === target.helper_present,
      );
      const vehDurations = [...sameVehicleModeJobs.map((j) => j.duration_minutes), actualMinutes];
      let updatedVehicles = state.vehicles;
      if (state.settings.learn_from_jobs && vehDurations.length >= 3) {
        const vehAvg = Math.round(vehDurations.reduce((a, b) => a + b, 0) / vehDurations.length / 5) * 5;
        updatedVehicles = state.vehicles.map((v) =>
          v.id === target.vehicle_id
            ? {
                ...v,
                learned_solo_minutes: isSolo ? vehAvg : v.learned_solo_minutes,
                learned_duo_minutes: !isSolo ? vehAvg : v.learned_duo_minutes,
              }
            : v,
        );
      }

      const rebooked = Boolean(input.rebook_option && input.rebook_option !== 'none' && input.rebook_scheduled_start);
      const todayISO = getTodayISO();
      const seq = updatedSettings.next_receipt_seq || 1;
      const receiptNo = target.receipt_number ?? formatReceiptNumber(seq, todayISO);
      const primaryHelper = state.helpers.find((h) => h.active) ?? state.helpers[0] ?? null;
      const targetDay = target.scheduled_start.slice(0, 10);
      const sameDayOtherHelperJobs = target.helper_present
        ? state.jobs.filter(
            (j) =>
              j.id !== target.id &&
              j.helper_present &&
              j.scheduled_start.startsWith(targetDay) &&
              j.status !== 'cancelled' &&
              j.status !== 'rained_off' &&
              j.status !== 'no_show',
          ).length
        : 0;
      const helperPayAmount = target.helper_present
        ? target.helper_pay_amount && target.helper_pay_amount > 0
          ? target.helper_pay_amount
          : computeHelperPayForJob(target.final_price, primaryHelper, sameDayOtherHelperJobs)
        : 0;

      const requestedPaidAmount =
        input.paid_amount !== undefined
          ? Math.min(target.final_price, Math.max(0, input.paid_amount))
          : input.paid
          ? target.final_price
          : 0;
      const isFullyPaid = input.paid && requestedPaidAmount >= target.final_price;
      const recordedPaymentTotal =
        requestedPaidAmount + (requestedPaidAmount > 0 ? input.tip || 0 : 0);

      const finishedJob: Job = {
        ...target,
        status: 'done',
        actual_end: nowIso,
        timer_running_since: null,
        timer_accumulated_ms: elapsedMs,
        duration_minutes: actualMinutes,
        tip: input.tip || 0,
        payment_status: isFullyPaid ? 'paid' : 'unpaid',
        payment_method: input.payment_method,
        paid_date: isFullyPaid ? todayISO : null,
        paid_amount: requestedPaidAmount,
        receipt_number: receiptNo,
        helper_id: target.helper_present ? target.helper_id ?? primaryHelper?.id ?? null : null,
        helper_pay_amount: helperPayAmount,
        helper_paid: target.helper_paid ?? false,
        equipment_used_ids: input.equipment_used_ids ?? target.equipment_used_ids ?? [],
        photos_after: input.photos_after ?? target.photos_after,
        rebooked,
        weather_snapshot: input.weather_snapshot,
        hourly_rate_achieved: hourlyAchieved,
        learned_note: learnedNote,
        rating: input.rating ?? target.rating,
        feedback_tags: input.feedback_tags ?? target.feedback_tags ?? [],
      };

      let createdIssue: ClientIssue | null = null;
      if (input.rating !== null && input.rating !== undefined && input.rating <= 3) {
        createdIssue = {
          id: generateId('iss'),
          client_id: target.client_id,
          job_id: target.id,
          rating: input.rating,
          tags: input.feedback_tags ?? [],
          note: input.issue_note?.trim() ?? '',
          created_date: todayISO,
          follow_up_date: addDaysToISO(todayISO, 2),
          recovery_sent: false,
          resolved_date: null,
          status: 'open',
        };
      }

      let rebookedJob: Job | null = null;
      if (rebooked && input.rebook_scheduled_start) {
        const client = state.clients.find((c) => c.id === target.client_id) ?? null;
        const vehicle = updatedVehicles.find((v) => v.id === target.vehicle_id) ?? null;
        const nextPricing = calculateJobPricing({
          category: target.category,
          jobDateISO: input.rebook_scheduled_start,
          client,
          existingClientJobs: [...state.jobs, finishedJob],
          priceCards: state.price_cards,
          priceRules: state.price_rules,
          settings: updatedSettings,
          caravanLengthBand: vehicle?.caravan_length_band,
          heavySoil: false,
        });
        const nextDur = isSolo
          ? updatedSettings.solo_minutes[target.category]
          : updatedSettings.duo_minutes[target.category];

        rebookedJob = {
          id: generateId('job'),
          client_id: target.client_id,
          vehicle_id: target.vehicle_id,
          scheduled_start: input.rebook_scheduled_start,
          actual_start: null,
          actual_end: null,
          timer_running_since: null,
          timer_accumulated_ms: 0,
          duration_minutes: nextDur,
          status: 'scheduled',
          category: target.category,
          base_price: nextPricing.standardPrice,
          regular_rate_applied: nextPricing.regularRateApplied,
          heavy_soil: false,
          surcharge: 0,
          discount_type: nextPricing.firstWashDiscount > 0 ? 'first_wash' : null,
          discount_amount: nextPricing.firstWashDiscount + nextPricing.regularSavings,
          referral_credit_applied: 0,
          final_price: nextPricing.finalPrice,
          price_override: null,
          price_override_reason: null,
          tip: 0,
          payment_status: 'unpaid',
          payment_method: input.payment_method,
          paid_date: null,
          paid_amount: 0,
          helper_present: target.helper_present,
          weather_snapshot: null,
          checklist: { before_photo: false, tap_and_shade: false, existing_marks: false },
          rating: null,
          notes: target.notes,
          photos_before: [],
          photos_after: [],
          rebooked: false,
          hourly_rate_achieved: null,
          learned_note: null,
          feedback_tags: [],
          is_sample: false,
        };
      }

      const paymentRecord: Payment | null =
        recordedPaymentTotal > 0
          ? {
              id: generateId('pay'),
              job_id: finishedJob.id,
              client_id: finishedJob.client_id,
              amount: recordedPaymentTotal,
              method: input.payment_method,
              reference: input.payment_reference?.trim() || undefined,
              is_partial: !isFullyPaid,
              date: todayISO,
              is_sample: false,
            }
          : null;

      const targetClient = state.clients.find((c) => c.id === target.client_id) ?? null;
      const wasLeadClient = targetClient?.status === 'lead';

      commitState((prev) => ({
        ...prev,
        settings: {
          ...updatedSettings,
          next_receipt_seq: target.receipt_number
            ? updatedSettings.next_receipt_seq || 1
            : (updatedSettings.next_receipt_seq || 1) + 1,
        },
        supplies: prev.supplies.map((s) =>
          s.active && s.washes_per_unit > 0
            ? {
                ...s,
                quantity: Math.max(0, Number((s.quantity - 1 / s.washes_per_unit).toFixed(4))),
              }
            : s,
        ),
        vehicles: updatedVehicles,
        jobs: [
          ...(rebookedJob ? [rebookedJob] : []),
          ...prev.jobs.map((j) => (j.id === finishedJob.id ? finishedJob : j)),
        ],
        payments: paymentRecord ? [paymentRecord, ...prev.payments] : prev.payments,
        issues: createdIssue ? [createdIssue, ...prev.issues] : prev.issues,
      }));

      const promotedSuffix =
        wasLeadClient && targetClient ? ` · ${targetClient.preferred_name} moved to Clients` : '';
      showToast(
        createdIssue
          ? `Wash finished and follow-up issue logged${promotedSuffix}`
          : rebookedJob
          ? `Wash finished and next wash booked${promotedSuffix}`
          : `Wash finished${promotedSuffix}`,
      );
      return { finishedJob, rebookedJob, learnedNote, createdIssue };
    },
    [
      commitState,
      showToast,
      state.clients,
      state.helpers,
      state.jobs,
      state.price_cards,
      state.price_rules,
      state.settings,
      state.vehicles,
    ],
  );

  const rescheduleJob = useCallback(
    (id: string, newScheduledStart: string) => {
      const existing = state.jobs.find((j) => j.id === id);
      if (!existing) return;
      const oldTime = existing.scheduled_start;
      commitState((prev) => ({
        ...prev,
        jobs: prev.jobs.map((j) =>
          j.id === id ? { ...j, scheduled_start: newScheduledStart, status: 'scheduled' } : j,
        ),
      }));
      showToast('Rescheduled', () => {
        commitState((prev) => ({
          ...prev,
          jobs: prev.jobs.map((j) =>
            j.id === id ? { ...j, scheduled_start: oldTime } : j,
          ),
        }));
      });
    },
    [commitState, showToast, state.jobs],
  );

  const markJobPaid = useCallback(
    (
      id: string,
      optsOrMethod?:
        | PaymentMethod
        | { method?: PaymentMethod; amount?: number; reference?: string },
    ) => {
      const job = state.jobs.find((j) => j.id === id);
      if (!job) return;

      const opts =
        typeof optsOrMethod === 'string'
          ? { method: optsOrMethod }
          : optsOrMethod ?? {};

      const payMethod = opts.method ?? job.payment_method ?? 'eft';
      const alreadyPaid = job.paid_amount ?? 0;
      const remaining = Math.max(0, job.final_price - alreadyPaid);
      const payAmount =
        opts.amount !== undefined
          ? Math.min(remaining, Math.max(0, opts.amount))
          : remaining + (alreadyPaid === 0 ? job.tip || 0 : 0);

      if (payAmount <= 0 && remaining > 0) return;

      const newPaidAmount = Math.min(job.final_price, alreadyPaid + Math.min(remaining, payAmount));
      const fullyPaid = newPaidAmount >= job.final_price;
      const todayISO = getTodayISO();

      const paymentRecord: Payment = {
        id: generateId('pay'),
        job_id: job.id,
        client_id: job.client_id,
        amount: payAmount,
        method: payMethod,
        reference: opts.reference?.trim() || undefined,
        is_partial: !fullyPaid,
        date: todayISO,
        is_sample: false,
      };

      const prevSnapshot = { ...job };
      commitState((prev) => ({
        ...prev,
        jobs: prev.jobs.map((j) =>
          j.id === id
            ? {
                ...j,
                payment_status: fullyPaid ? 'paid' : 'unpaid',
                payment_method: payMethod,
                paid_amount: newPaidAmount,
                paid_date: fullyPaid ? todayISO : j.paid_date,
              }
            : j,
        ),
        payments: payAmount > 0 ? [paymentRecord, ...prev.payments] : prev.payments,
      }));
      showToast(fullyPaid ? 'Marked as paid' : `Partial payment (${formatZAR(payAmount)}) logged`, () => {
        commitState((prev) => ({
          ...prev,
          jobs: prev.jobs.map((j) => (j.id === id ? prevSnapshot : j)),
          payments: prev.payments.filter((p) => p.id !== paymentRecord.id),
        }));
      });
    },
    [commitState, showToast, state.jobs],
  );

  const deleteJob = useCallback(
    (id: string) => {
      const existing = state.jobs.find((j) => j.id === id);
      if (!existing) return;
      const relatedPayments = state.payments.filter((p) => p.job_id === id);
      const prevLeadsSnapshot = state.leads;
      commitState((prev) => {
        const nextJobs = prev.jobs.filter((j) => j.id !== id);
        const ownerClient = prev.clients.find((c) => c.id === existing.client_id);
        const stillHasActiveOrDoneJobs = nextJobs.some(
          (j) =>
            j.client_id === existing.client_id &&
            (j.status === 'scheduled' || j.status === 'in_progress' || j.status === 'done'),
        );
        const nextLeads =
          ownerClient?.status === 'lead' && !stillHasActiveOrDoneJobs
            ? prev.leads.map((l) => {
                if (l.linked_client_id !== existing.client_id || l.stage !== 'booked') return l;
                const fallbackStage: LeadStage = l.replied_at
                  ? 'replied'
                  : l.sends.length > 0
                  ? 'texted'
                  : 'not_contacted';
                return { ...l, stage: fallbackStage };
              })
            : prev.leads;

        return {
          ...prev,
          jobs: nextJobs,
          leads: nextLeads,
          payments: prev.payments.filter((p) => p.job_id !== id),
          wash_packs: existing.pack_id
            ? prev.wash_packs.map((wp) =>
                wp.id === existing.pack_id
                  ? {
                      ...wp,
                      remaining_washes: Math.min(wp.total_washes, wp.remaining_washes + 1),
                      active: true,
                    }
                  : wp,
              )
            : prev.wash_packs,
        };
      });
      showToast('Job removed', () => {
        commitState((prev) => ({
          ...prev,
          jobs: [existing, ...prev.jobs],
          leads: prevLeadsSnapshot,
          payments: [...relatedPayments, ...prev.payments],
          wash_packs: existing.pack_id
            ? prev.wash_packs.map((wp) => {
                if (wp.id !== existing.pack_id) return wp;
                const nextRem = Math.max(0, wp.remaining_washes - 1);
                return { ...wp, remaining_washes: nextRem, active: nextRem > 0 };
              })
            : prev.wash_packs,
        }));
      });
    },
    [commitState, showToast, state.jobs, state.leads, state.payments],
  );

  const togglePackedGear = useCallback(
    (item: string) => {
      const today = getTodayISO();
      commitState((prev) => {
        const baseGear = prev.packed_gear_date === today ? prev.packed_gear : [];
        const exists = baseGear.includes(item);
        return {
          ...prev,
          packed_gear_date: today,
          packed_gear: exists ? baseGear.filter((g) => g !== item) : [...baseGear, item],
        };
      });
    },
    [commitState],
  );

  const togglePackListItem = useCallback(
    (item: string) => {
      const today = getTodayISO();
      commitState((prev) => {
        const current =
          prev.settings.pack_list_checked_date === today ? prev.settings.pack_list_checked : [];
        const exists = current.includes(item);
        const nextChecked = exists ? current.filter((x) => x !== item) : [...current, item];
        return {
          ...prev,
          settings: {
            ...prev.settings,
            pack_list_checked_date: today,
            pack_list_checked: nextChecked,
          },
        };
      });
    },
    [commitState],
  );

  const markPackListReady = useCallback(() => {
    const today = getTodayISO();
    commitState((prev) => ({
      ...prev,
      settings: {
        ...prev.settings,
        pack_list_ready_date: today,
      },
    }));
    showToast('Pack list marked ready');
  }, [commitState, showToast]);

  const addPackListBaseItem = useCallback(
    (item: string) => {
      const clean = item.trim();
      if (!clean) return;
      commitState((prev) => {
        if (prev.settings.pack_list_base_items.some((x) => x.toLowerCase() === clean.toLowerCase())) {
          return prev;
        }
        return {
          ...prev,
          settings: {
            ...prev.settings,
            pack_list_base_items: [...prev.settings.pack_list_base_items, clean],
          },
        };
      });
    },
    [commitState],
  );

  const removePackListBaseItem = useCallback(
    (item: string) => {
      commitState((prev) => ({
        ...prev,
        settings: {
          ...prev.settings,
          pack_list_base_items: prev.settings.pack_list_base_items.filter((x) => x !== item),
        },
      }));
    },
    [commitState],
  );

  const dismissMorningBriefing = useCallback(() => {
    const today = getTodayISO();
    commitState((prev) => ({
      ...prev,
      settings: {
        ...prev.settings,
        morning_briefing_seen_date: today,
      },
    }));
  }, [commitState]);

  const reopenMorningBriefing = useCallback(() => {
    commitState((prev) => ({
      ...prev,
      settings: {
        ...prev.settings,
        morning_briefing_seen_date: '',
      },
    }));
  }, [commitState]);

  const applyOptimisedRoute = useCallback(
    (orderedJobs: Job[]) => {
      const snapshots = orderedJobs.map((j) => state.jobs.find((orig) => orig.id === j.id)).filter(Boolean) as Job[];
      commitState((prev) => ({
        ...prev,
        jobs: prev.jobs.map((job) => {
          const idx = orderedJobs.findIndex((o) => o.id === job.id);
          if (idx === -1) return job;
          return {
            ...job,
            scheduled_start: orderedJobs[idx].scheduled_start,
            route_order: idx,
          };
        }),
      }));
      showToast('Route order updated', () => {
        commitState((prev) => ({
          ...prev,
          jobs: prev.jobs.map((job) => {
            const orig = snapshots.find((s) => s.id === job.id);
            return orig ? orig : job;
          }),
        }));
      });
    },
    [commitState, showToast, state.jobs],
  );

  const markJobRainedOff = useCallback(
    (jobId: string) => {
      const existing = state.jobs.find((j) => j.id === jobId);
      if (!existing) return;
      commitState((prev) => ({
        ...prev,
        jobs: prev.jobs.map((j) => (j.id === jobId ? { ...j, status: 'rained_off' } : j)),
      }));
      showToast('Marked as rained off', () => {
        commitState((prev) => ({
          ...prev,
          jobs: prev.jobs.map((j) => (j.id === jobId ? existing : j)),
        }));
      });
    },
    [commitState, showToast, state.jobs],
  );

  const keepJobThroughWeatherAlert = useCallback(
    (jobId: string) => {
      commitState((prev) => ({
        ...prev,
        jobs: prev.jobs.map((j) =>
          j.id === jobId ? { ...j, weather_alert_decision: 'keep' } : j,
        ),
      }));
      showToast('Kept on schedule');
    },
    [commitState, showToast],
  );

  const setActiveRole = useCallback(
    (role: 'owner' | 'staff') => {
      commitState((prev) => ({
        ...prev,
        settings: {
          ...prev.settings,
          active_role: role,
        },
      }));
      showToast(role === 'staff' ? 'Switched to staff view' : 'Switched to owner view');
    },
    [commitState, showToast],
  );

  const resetWeatherThresholds = useCallback(() => {
    commitState((prev) => ({
      ...prev,
      settings: {
        ...prev.settings,
        weather_thresholds: { ...DEFAULT_WEATHER_THRESHOLDS },
      },
    }));
    showToast('Weather thresholds reset to defaults');
  }, [commitState, showToast]);

  const toggleSampleData = useCallback(
    (enabled: boolean) => {
      if (enabled) {
        const sample = createSampleDataset();
        commitState((prev) => {
          const nonSampleStreets = prev.streets.filter((s) => !s.is_sample);
          const nonSampleClients = prev.clients.filter((c) => !c.is_sample);
          const nonSampleVehicles = prev.vehicles.filter((v) => !v.is_sample);
          return {
            ...prev,
            settings: { ...prev.settings, show_sample_data: true },
            streets: [...nonSampleStreets, ...sample.streets],
            clients: [...nonSampleClients, ...sample.clients],
            vehicles: [...nonSampleVehicles, ...sample.vehicles],
          };
        });
        showToast('Sample data added', () => {
          commitState((prev) => ({
            ...prev,
            settings: { ...prev.settings, show_sample_data: false },
            streets: prev.streets.filter((s) => !s.is_sample),
            clients: prev.clients.filter((c) => !c.is_sample),
            vehicles: prev.vehicles.filter((v) => !v.is_sample),
          }));
        });
      } else {
        commitState((prev) => ({
          ...prev,
          settings: { ...prev.settings, show_sample_data: false },
          streets: prev.streets.filter((s) => !s.is_sample),
          clients: prev.clients.filter((c) => !c.is_sample),
          vehicles: prev.vehicles.filter((v) => !v.is_sample),
        }));
        showToast('Sample data hidden');
      }
    },
    [commitState, showToast],
  );

  const setEstateMapData = useCallback(
    async (imageUrl: string | null, configPatch: Partial<EstateMapConfig>) => {
      if (imageUrl) {
        await saveEstateMapImage(imageUrl);
        setEstateMapImage(imageUrl);
      } else {
        await clearEstateMapImage();
        setEstateMapImage(null);
      }
      commitState((prev) => ({
        ...prev,
        estate_map: {
          ...prev.estate_map,
          ...configPatch,
          has_image: Boolean(imageUrl),
        },
      }));
    },
    [commitState],
  );

  const updateEstateMapConfig = useCallback(
    (patch: Partial<EstateMapConfig>) => {
      commitState((prev) => ({
        ...prev,
        estate_map: {
          ...prev.estate_map,
          ...patch,
        },
      }));
    },
    [commitState],
  );

  const downloadFile = (filename: string, content: string, mime: string) => {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const exportAllCSV = useCallback(() => {
    const headers = [
      'Client ID',
      'Full Name',
      'Preferred Name',
      'Phone',
      'Street',
      'Stand Number',
      'Status',
      'Standing Slot',
      'Preferred Day',
      'Preferred Time',
      'Source',
      'Vehicles',
      'Latitude',
      'Longitude',
      'Total Washes',
      'Lifetime Value ZAR',
      'Joined Date',
      'Do Not Contact',
      'Is Sample',
    ];
    const rows = state.clients.map((c) => {
      const clientVehicles = state.vehicles
        .filter((v) => v.client_id === c.id)
        .map((v) => `${v.make} ${v.model} (${v.colour})`)
        .join('; ');
      return [
        c.id,
        c.full_name,
        c.preferred_name,
        c.phone,
        c.street,
        c.stand_number,
        c.status,
        c.standing_slot,
        c.preferred_day ?? '',
        c.preferred_time_window,
        c.source,
        clientVehicles,
        c.latitude ?? '',
        c.longitude ?? '',
        c.total_washes,
        c.lifetime_value,
        c.joined_date,
        c.do_not_contact,
        c.is_sample,
      ];
    });
    const csv = buildCSV(headers, rows);
    downloadFile(`ashers-clients-${getTodayISO()}.csv`, csv, 'text/csv;charset=utf-8');
    showToast('Clients CSV exported');
  }, [showToast, state.clients, state.vehicles]);

  const exportClientJSON = useCallback(
    (clientId: string) => {
      const client = state.clients.find((c) => c.id === clientId);
      if (!client) return;
      const payload = {
        exported_at: new Date().toISOString(),
        client,
        vehicles: state.vehicles.filter((v) => v.client_id === clientId),
        jobs: state.jobs.filter((j) => j.client_id === clientId),
        payments: state.payments.filter((p) => p.client_id === clientId),
      };
      downloadFile(
        `client-${client.preferred_name.toLowerCase().replace(/[^a-z0-9]/g, '-')}.json`,
        JSON.stringify(payload, null, 2),
        'application/json',
      );
      showToast('Client data exported');
    },
    [showToast, state.clients, state.jobs, state.payments, state.vehicles],
  );

  const exportBackupJSON = useCallback(() => {
    const payload = {
      version: 2,
      exported_at: new Date().toISOString(),
      data: state,
    };
    downloadFile(
      `ashers-backup-${getTodayISO()}.json`,
      JSON.stringify(payload, null, 2),
      'application/json',
    );
    showToast('Backup saved');
  }, [showToast, state]);

  const importBackupJSON = useCallback(
    (jsonText: string): { ok: boolean; error?: string } => {
      try {
        const parsed = JSON.parse(jsonText);
        const data = (parsed.data ?? parsed) as Partial<AppDataState>;
        if (!data || !data.settings || !Array.isArray(data.clients)) {
          return { ok: false, error: 'That file is not a valid Asher’s Mobile Detailing backup.' };
        }
        const base = createInitialAppState();
        setState(
          recomputeClientMetrics({
            ...base,
            ...data,
            wash_packs: data.wash_packs ?? [],
            gift_vouchers: data.gift_vouchers ?? [],
            issues: data.issues ?? [],
            testimonials: data.testimonials ?? [],
            message_logs: data.message_logs ?? [],
            expenses: data.expenses ?? [],
            supplies: data.supplies !== undefined ? data.supplies : [...DEFAULT_SUPPLIES],
            equipment_wishlist: data.equipment_wishlist ?? [],
            price_history:
              data.price_history && data.price_history.length > 0
                ? data.price_history
                : [...SEED_PRICE_HISTORY],
            leads: data.leads ?? [],
            outreach_templates:
              data.outreach_templates && data.outreach_templates.length > 0
                ? data.outreach_templates
                : SEED_OUTREACH_TEMPLATES,
            referrals: data.referrals ?? [],
            booking_requests: data.booking_requests ?? [],
            campaigns:
              data.campaigns && data.campaigns.length > 0
                ? data.campaigns
                : SEED_CAMPAIGNS,
            before_after_pairs: data.before_after_pairs ?? [],
            poster_variants:
              data.poster_variants && data.poster_variants.length > 0
                ? data.poster_variants
                : SEED_POSTER_VARIANTS,
            settings: {
              ...DEFAULT_SETTINGS,
              ...data.settings,
              weather_thresholds: {
                ...DEFAULT_WEATHER_THRESHOLDS,
                ...(data.settings?.weather_thresholds ?? {}),
              },
              message_templates: {
                ...DEFAULT_MESSAGE_TEMPLATES,
                ...(data.settings?.message_templates ?? {}),
              },
              money_buckets: {
                ...DEFAULT_MONEY_BUCKETS,
                ...(data.settings?.money_buckets ?? {}),
              },
              reminder_rules: {
                ...DEFAULT_REMINDER_RULES,
                ...(data.settings?.reminder_rules ?? {}),
              },
              growth_settings: {
                ...DEFAULT_GROWTH_SETTINGS,
                ...(data.settings?.growth_settings ?? {}),
              },
              public_holidays:
                data.settings?.public_holidays && data.settings.public_holidays.length > 0
                  ? data.settings.public_holidays
                  : [...DEFAULT_SETTINGS.public_holidays],
              school_holidays:
                data.settings?.school_holidays && data.settings.school_holidays.length > 0
                  ? data.settings.school_holidays
                  : [...DEFAULT_SETTINGS.school_holidays],
              owner_away_dates: data.settings?.owner_away_dates ?? [],
            },
          }),
        );
        showToast('Backup restored');
        return { ok: true };
      } catch {
        return { ok: false, error: 'Could not read that file. Choose a valid JSON backup.' };
      }
    },
    [showToast],
  );

  const resetOnboarding = useCallback(() => {
    updateSettings({ onboarding_completed: false });
  }, [updateSettings]);

  // Phase 4: Standing slots batch confirm
  const confirmStandingSlotBatch = useCallback(
    (clientId: string, slots: { dateISO: string; time: string }[]): number => {
      const client = state.clients.find((c) => c.id === clientId);
      const vehicle = state.vehicles.find((v) => v.client_id === clientId);
      if (!client || slots.length === 0) return 0;

      const resolvedCat = vehicle
        ? resolveVehicleCategory(vehicle.category, state.settings)
        : 'small';
      const dur = state.settings.solo_minutes[resolvedCat] ?? 60;

      const createdJobs: Job[] = [];
      for (const slot of slots) {
        const scheduledStart = `${slot.dateISO}T${slot.time}`;
        const exists = state.jobs.some(
          (j) =>
            j.client_id === clientId &&
            j.scheduled_start.startsWith(slot.dateISO) &&
            j.status !== 'cancelled' &&
            j.status !== 'rained_off' &&
            j.status !== 'no_show',
        );
        if (exists) continue;

        const pricing = calculateJobPricing({
          category: resolvedCat,
          jobDateISO: scheduledStart,
          client,
          existingClientJobs: [...state.jobs, ...createdJobs],
          priceCards: state.price_cards,
          priceRules: state.price_rules,
          settings: state.settings,
          caravanLengthBand: vehicle?.caravan_length_band,
          heavySoil: false,
        });

        createdJobs.push({
          id: generateId('job'),
          client_id: client.id,
          vehicle_id: vehicle?.id ?? '',
          scheduled_start: scheduledStart,
          actual_start: null,
          actual_end: null,
          timer_running_since: null,
          timer_accumulated_ms: 0,
          duration_minutes: dur,
          status: 'scheduled',
          category: resolvedCat,
          base_price: pricing.standardPrice,
          regular_rate_applied: pricing.regularRateApplied,
          heavy_soil: false,
          surcharge: 0,
          discount_type: pricing.firstWashDiscount > 0 ? 'first_wash' : null,
          discount_amount: pricing.firstWashDiscount + pricing.regularSavings,
          referral_credit_applied: 0,
          final_price: pricing.finalPrice,
          price_override: null,
          price_override_reason: null,
          tip: 0,
          payment_status: 'unpaid',
          payment_method: client.usual_payment_method ?? 'eft',
          paid_date: null,
          helper_present: false,
          weather_snapshot: null,
          checklist: { before_photo: false, tap_and_shade: false, existing_marks: false },
          rating: null,
          notes: `Standing slot (${client.standing_slot})`,
          photos_before: [],
          photos_after: [],
          rebooked: false,
          hourly_rate_achieved: null,
          learned_note: null,
          feedback_tags: [],
          is_sample: false,
        });
      }

      if (createdJobs.length > 0) {
        commitState((prev) => ({
          ...prev,
          jobs: [...createdJobs, ...prev.jobs],
        }));
        showToast(`Booked ${createdJobs.length} standing ${createdJobs.length === 1 ? 'wash' : 'washes'}`);
      }
      return createdJobs.length;
    },
    [
      commitState,
      showToast,
      state.clients,
      state.jobs,
      state.price_cards,
      state.price_rules,
      state.settings,
      state.vehicles,
    ],
  );

  const pauseStandingSlot = useCallback(
    (clientId: string, reason: StandingSlotPauseReason) => {
      updateClient(clientId, {
        standing_slot_paused: true,
        standing_slot_pause_reason: reason,
      });
      showToast('Standing slot paused');
    },
    [showToast, updateClient],
  );

  const resumeStandingSlot = useCallback(
    (clientId: string) => {
      updateClient(clientId, {
        standing_slot_paused: false,
        standing_slot_pause_reason: null,
      });
      showToast('Standing slot resumed');
    },
    [showToast, updateClient],
  );

  const sellWashPack = useCallback(
    (clientId: string, pricePaid: number): WashPack => {
      const today = getTodayISO();
      const pack: WashPack = {
        id: generateId('pack'),
        client_id: clientId,
        total_washes: 5,
        remaining_washes: 5,
        price_paid: pricePaid,
        purchased_date: today,
        active: true,
        is_sample: false,
      };
      const pay: Payment = {
        id: generateId('pay'),
        job_id: null,
        client_id: clientId,
        amount: pricePaid,
        method: 'eft',
        date: today,
        is_sample: false,
      };
      commitState((prev) => ({
        ...prev,
        wash_packs: [pack, ...prev.wash_packs],
        payments: [pay, ...prev.payments],
      }));
      showToast('5-wash prepaid pack added');
      return pack;
    },
    [commitState, showToast],
  );

  const createGiftVoucher = useCallback(
    (recipientName: string, value: number, purchaserClientId?: string | null): GiftVoucher => {
      const rand = Math.floor(1000 + Math.random() * 8999);
      const voucher: GiftVoucher = {
        id: generateId('vch'),
        code: `ASHR-${rand}`,
        value,
        recipient_name: recipientName.trim(),
        purchaser_client_id: purchaserClientId ?? null,
        created_date: getTodayISO(),
        redeemed_by_client_id: null,
        redeemed_date: null,
        status: 'active',
      };
      commitState((prev) => ({
        ...prev,
        gift_vouchers: [voucher, ...prev.gift_vouchers],
      }));
      showToast(`Voucher ${voucher.code} created`);
      return voucher;
    },
    [commitState, showToast],
  );

  const redeemGiftVoucher = useCallback(
    (code: string, clientId: string): { ok: boolean; message: string } => {
      const norm = code.trim().toUpperCase();
      const found = state.gift_vouchers.find((v) => v.code.toUpperCase() === norm);
      if (!found) {
        return { ok: false, message: 'No gift voucher matches that code.' };
      }
      if (found.status === 'redeemed') {
        return { ok: false, message: 'That voucher has already been redeemed.' };
      }
      const today = getTodayISO();
      commitState((prev) => ({
        ...prev,
        gift_vouchers: prev.gift_vouchers.map((v) =>
          v.id === found.id
            ? {
                ...v,
                status: 'redeemed',
                redeemed_by_client_id: clientId,
                redeemed_date: today,
              }
            : v,
        ),
        clients: prev.clients.map((c) =>
          c.id === clientId
            ? { ...c, credit_balance: (c.credit_balance ?? 0) + found.value }
            : c,
        ),
      }));
      showToast(`Voucher redeemed (+R${found.value} credit)`);
      return { ok: true, message: `Added R${found.value} credit.` };
    },
    [commitState, showToast, state.gift_vouchers],
  );

  const recordJobFeedback = useCallback(
    (jobId: string, rating: number, tags: string[], note: string): ClientIssue | null => {
      const job = state.jobs.find((j) => j.id === jobId);
      if (!job) return null;
      const today = getTodayISO();
      let createdIssue: ClientIssue | null = null;
      if (rating <= 3) {
        createdIssue = {
          id: generateId('iss'),
          client_id: job.client_id,
          job_id: job.id,
          rating,
          tags,
          note: note.trim(),
          created_date: today,
          follow_up_date: addDaysToISO(today, 2),
          recovery_sent: false,
          resolved_date: null,
          status: 'open',
        };
      }
      commitState((prev) => ({
        ...prev,
        jobs: prev.jobs.map((j) =>
          j.id === jobId ? { ...j, rating, feedback_tags: tags } : j,
        ),
        issues: createdIssue ? [createdIssue, ...prev.issues] : prev.issues,
      }));
      showToast(createdIssue ? 'Issue logged with 2-day follow-up' : 'Rating saved');
      return createdIssue;
    },
    [commitState, showToast, state.jobs],
  );

  const resolveIssue = useCallback(
    (issueId: string) => {
      commitState((prev) => ({
        ...prev,
        issues: prev.issues.map((i) =>
          i.id === issueId ? { ...i, status: 'resolved', resolved_date: getTodayISO() } : i,
        ),
      }));
      showToast('Issue marked resolved');
    },
    [commitState, showToast],
  );

  const markIssueRecoverySent = useCallback(
    (issueId: string) => {
      commitState((prev) => ({
        ...prev,
        issues: prev.issues.map((i) => (i.id === issueId ? { ...i, recovery_sent: true } : i)),
      }));
    },
    [commitState],
  );

  const addTestimonial = useCallback(
    (input: Omit<Testimonial, 'id' | 'created_date'>): Testimonial => {
      const item: Testimonial = {
        ...input,
        id: generateId('tst'),
        created_date: getTodayISO(),
      };
      commitState((prev) => ({
        ...prev,
        testimonials: [item, ...prev.testimonials],
      }));
      showToast('Testimonial saved');
      return item;
    },
    [commitState, showToast],
  );

  const updateTestimonial = useCallback(
    (id: string, patch: Partial<Testimonial>) => {
      commitState((prev) => ({
        ...prev,
        testimonials: prev.testimonials.map((t) => (t.id === id ? { ...t, ...patch } : t)),
      }));
    },
    [commitState],
  );

  const recordReferralAsk = useCallback(
    (clientId: string, outcome: ReferralAskRecord['outcome'] = 'pending') => {
      const today = getTodayISO();
      commitState((prev) => ({
        ...prev,
        clients: prev.clients.map((c) =>
          c.id === clientId
            ? {
                ...c,
                referral_asks: [...(c.referral_asks ?? []), { date: today, outcome }],
              }
            : c,
        ),
      }));
    },
    [commitState],
  );

  const markMilestoneSent = useCallback(
    (clientId: string, tag: string) => {
      commitState((prev) => ({
        ...prev,
        clients: prev.clients.map((c) =>
          c.id === clientId
            ? {
                ...c,
                milestone_sent_tags: Array.from(new Set([...(c.milestone_sent_tags ?? []), tag])),
              }
            : c,
        ),
      }));
    },
    [commitState],
  );

  const logClientMessage = useCallback(
    (clientId: string, templateKey: string, text: string) => {
      const client = state.clients.find((c) => c.id === clientId);
      if (client?.do_not_contact) return;
      const entry: ClientMessageLog = {
        id: generateId('msg'),
        client_id: clientId,
        template_key: templateKey,
        text,
        date: new Date().toISOString(),
      };
      commitState((prev) => ({
        ...prev,
        message_logs: [entry, ...prev.message_logs],
      }));
    },
    [commitState, state.clients],
  );

  // Phase 5 actions
  const recordPaymentReminderSent = useCallback(
    (jobId: string, step: number) => {
      const today = getTodayISO();
      commitState((prev) => ({
        ...prev,
        jobs: prev.jobs.map((j) =>
          j.id === jobId
            ? {
                ...j,
                payment_reminders_sent: [
                  ...(j.payment_reminders_sent ?? []),
                  { date: today, step },
                ],
              }
            : j,
        ),
      }));
    },
    [commitState],
  );

  const cutoffUnpaidClient = useCallback(
    (clientId: string) => {
      const today = getTodayISO();
      commitState((prev) => ({
        ...prev,
        clients: prev.clients.map((c) =>
          c.id === clientId
            ? {
                ...c,
                cut_off: true,
                cut_off_date: today,
                standing_slot: 'none',
                standing_slot_paused: true,
                do_not_contact: true,
              }
            : c,
        ),
      }));
      showToast('Client cut off and standing slot removed');
    },
    [commitState, showToast],
  );

  const addExpense = useCallback(
    (input: Omit<Expense, 'id'>): Expense => {
      const expense: Expense = {
        ...input,
        id: generateId('exp'),
      };
      commitState((prev) => ({
        ...prev,
        expenses: [expense, ...prev.expenses],
        supplies:
          input.restock_supply_id && input.restock_qty && input.restock_qty > 0
            ? prev.supplies.map((s) =>
                s.id === input.restock_supply_id
                  ? { ...s, quantity: Number((s.quantity + input.restock_qty!).toFixed(2)) }
                  : s,
              )
            : prev.supplies,
      }));
      showToast('Expense logged', () => {
        commitState((prev) => ({
          ...prev,
          expenses: prev.expenses.filter((e) => e.id !== expense.id),
        }));
      });
      return expense;
    },
    [commitState, showToast],
  );

  const deleteExpense = useCallback(
    (id: string) => {
      const removed = state.expenses.find((e) => e.id === id);
      if (!removed) return;
      commitState((prev) => ({
        ...prev,
        expenses: prev.expenses.filter((e) => e.id !== id),
      }));
      showToast('Expense removed', () => {
        commitState((prev) => ({
          ...prev,
          expenses: [removed, ...prev.expenses],
        }));
      });
    },
    [commitState, showToast, state.expenses],
  );

  const upsertSupply = useCallback(
    (item: Omit<SupplyItem, 'id'> & { id?: string }) => {
      commitState((prev) => {
        if (item.id && prev.supplies.some((s) => s.id === item.id)) {
          return {
            ...prev,
            supplies: prev.supplies.map((s) =>
              s.id === item.id ? { ...s, ...item, id: item.id } : s,
            ),
          };
        }
        const created: SupplyItem = { ...item, id: item.id ?? generateId('sup') };
        return {
          ...prev,
          supplies: [created, ...prev.supplies],
        };
      });
      showToast('Supply saved');
    },
    [commitState, showToast],
  );

  const deleteSupply = useCallback(
    (id: string) => {
      commitState((prev) => ({
        ...prev,
        supplies: prev.supplies.filter((s) => s.id !== id),
      }));
      showToast('Supply removed');
    },
    [commitState, showToast],
  );

  const addEquipmentWishlist = useCallback(
    (input: Omit<EquipmentWishlistItem, 'id' | 'status' | 'bought_date'>): EquipmentWishlistItem => {
      const item: EquipmentWishlistItem = {
        ...input,
        id: generateId('eq'),
        status: 'wishlist',
        bought_date: null,
      };
      commitState((prev) => ({
        ...prev,
        equipment_wishlist: [item, ...prev.equipment_wishlist],
      }));
      showToast('Added to equipment wishlist');
      return item;
    },
    [commitState, showToast],
  );

  const markEquipmentBought = useCallback(
    (id: string, logAsExpense = true) => {
      const item = state.equipment_wishlist.find((e) => e.id === id);
      if (!item) return;
      const today = getTodayISO();
      const exp: Expense | null = logAsExpense
        ? {
            id: generateId('exp'),
            date: today,
            category: 'equipment',
            amount: item.cost,
            supplier: 'Equipment purchase',
            notes: item.name,
            recurring: false,
            recurring_frequency: null,
          }
        : null;

      commitState((prev) => ({
        ...prev,
        equipment_wishlist: prev.equipment_wishlist.map((e) =>
          e.id === id ? { ...e, status: 'bought', bought_date: today } : e,
        ),
        expenses: exp ? [exp, ...prev.expenses] : prev.expenses,
      }));
      showToast(logAsExpense ? 'Marked bought and logged as expense' : 'Marked bought');
    },
    [commitState, showToast, state.equipment_wishlist],
  );

  const deleteEquipmentItem = useCallback(
    (id: string) => {
      commitState((prev) => ({
        ...prev,
        equipment_wishlist: prev.equipment_wishlist.filter((e) => e.id !== id),
      }));
      showToast('Equipment item removed');
    },
    [commitState, showToast],
  );

  const updateHelper = useCallback(
    (id: string, patch: Partial<Helper>) => {
      commitState((prev) => ({
        ...prev,
        helpers: prev.helpers.map((h) => (h.id === id ? { ...h, ...patch } : h)),
      }));
    },
    [commitState],
  );

  const markHelperJobsPaid = useCallback(
    (helperId: string, jobIds: string[], method: PaymentMethod = 'cash') => {
      const helper = state.helpers.find((h) => h.id === helperId);
      const targetJobs = state.jobs.filter((j) => jobIds.includes(j.id) && !j.helper_paid);
      if (targetJobs.length === 0) return;

      const isPerDay = helper?.pay_type === 'per_day';
      const seenDays = new Set<string>();
      let totalAmount = 0;

      if (isPerDay) {
        for (const j of targetJobs) {
          seenDays.add(j.scheduled_start.slice(0, 10));
        }
        totalAmount = seenDays.size * Math.max(0, Math.round(helper?.pay_value ?? 0));
      } else {
        totalAmount = targetJobs.reduce(
          (s, j) => s + (j.helper_pay_amount ?? computeHelperPayForJob(j.final_price, helper)),
          0,
        );
      }

      const today = getTodayISO();
      const exp: Expense = {
        id: generateId('exp'),
        date: today,
        category: 'helper_pay',
        amount: totalAmount,
        supplier: helper?.name ?? 'Helper',
        notes: isPerDay
          ? `${seenDays.size} wash ${seenDays.size === 1 ? 'day' : 'days'} · ${targetJobs.length} ${targetJobs.length === 1 ? 'wash' : 'washes'} (${method.toUpperCase()})`
          : `${targetJobs.length} ${targetJobs.length === 1 ? 'wash' : 'washes'} (${method.toUpperCase()})`,
        recurring: false,
        recurring_frequency: null,
      };

      const assignedDays = new Set<string>();
      commitState((prev) => ({
        ...prev,
        jobs: prev.jobs.map((j) => {
          if (!jobIds.includes(j.id)) return j;
          let payAmt = j.helper_pay_amount ?? computeHelperPayForJob(j.final_price, helper);
          if (isPerDay) {
            const d = j.scheduled_start.slice(0, 10);
            if (assignedDays.has(d)) {
              payAmt = 0;
            } else {
              assignedDays.add(d);
              payAmt = Math.max(0, Math.round(helper?.pay_value ?? 0));
            }
          }
          return {
            ...j,
            helper_paid: true,
            helper_paid_date: today,
            helper_pay_amount: payAmt,
          };
        }),
        expenses: totalAmount > 0 ? [exp, ...prev.expenses] : prev.expenses,
      }));
      showToast('Helper pay settled');
    },
    [commitState, showToast, state.helpers, state.jobs],
  );

  const markCashBanked = useCallback(
    (amount: number) => {
      if (amount <= 0) return;
      commitState((prev) => ({
        ...prev,
        settings: {
          ...prev.settings,
          cash_banked_total: (prev.settings.cash_banked_total || 0) + amount,
        },
      }));
      showToast('Cash marked as banked');
    },
    [commitState, showToast],
  );

  const exportAccountantTaxCSV = useCallback(
    (taxYearLabel: string, startISO: string, endISO: string) => {
      const csv = buildAccountantTaxCSV({
        taxYearLabel,
        startISO,
        endISO,
        jobs: state.jobs,
        clients: state.clients,
        expenses: state.expenses,
      });
      downloadFile(
        `ashers-tax-${taxYearLabel.replace('/', '-')}.csv`,
        csv,
        'text/csv;charset=utf-8',
      );
      showToast('Accountant CSV exported');
    },
    [showToast, state.clients, state.expenses, state.jobs],
  );

  // Phase 6 Growth Actions
  const addLead = useCallback(
    (input: {
      name: string;
      phone: string;
      street_id: string;
      street?: string;
      stand_number?: string;
      vehicle_note?: string;
      source?: Client['source'];
      consent_source?: string;
      notes?: string;
    }) => {
      const norm = normalisePhone(input.phone);
      const duplicate = state.leads.some((l) => normalisePhone(l.phone) === norm && norm.length >= 9);
      const existingClient =
        state.clients.find((c) => normalisePhone(c.phone) === norm && norm.length >= 9) ?? null;

      if (duplicate) {
        showToast('A lead with that phone number already exists');
        return { lead: null, duplicate: true, existingClient };
      }

      const streetObj = state.streets.find((s) => s.id === input.street_id);
      const today = getTodayISO();
      const lead: Lead = {
        id: generateId('ld'),
        name: input.name.trim(),
        phone: input.phone.trim(),
        street_id: streetObj?.id ?? input.street_id ?? '',
        street: streetObj?.name ?? input.street?.trim() ?? '',
        stand_number: input.stand_number?.trim() ?? '',
        vehicle_note: input.vehicle_note?.trim() ?? '',
        stage: existingClient ? 'client' : 'not_contacted',
        source: input.source ?? 'cold_text',
        consent_source: input.consent_source ?? 'Estate resident / manual entry',
        consent_date: today,
        do_not_contact: Boolean(existingClient?.do_not_contact),
        opted_out: false,
        opted_out_date: null,
        is_existing_client: Boolean(existingClient),
        linked_client_id: existingClient?.id ?? null,
        follow_up_date: null,
        follow_up_sent_count: 0,
        last_sent_at: null,
        last_template_id: null,
        last_variant: null,
        sends: [],
        replied_at: null,
        reply_speed_minutes: null,
        objection: 'none',
        notes: input.notes?.trim() ?? '',
        created_date: today,
      };

      commitState((prev) => ({
        ...prev,
        leads: [lead, ...prev.leads],
      }));
      showToast(
        existingClient
          ? `Lead added · Already a client (${existingClient.preferred_name})`
          : 'Lead added',
      );
      return { lead, duplicate: false, existingClient };
    },
    [commitState, showToast, state.clients, state.leads, state.streets],
  );

  const bulkImportLeads = useCallback(
    (rawText: string) => {
      const result = parseBulkLeads(rawText, state.streets, state.leads, state.clients);
      const today = getTodayISO();
      const created: Lead[] = result.parsed.map((item) => ({
        id: generateId('ld'),
        name: item.name,
        phone: item.phone,
        street_id: item.street_id,
        street: item.street,
        stage: item.is_existing_client ? 'client' : 'not_contacted',
        source: 'cold_text',
        consent_source: 'Bulk import',
        consent_date: today,
        do_not_contact: false,
        opted_out: false,
        opted_out_date: null,
        is_existing_client: item.is_existing_client,
        linked_client_id: item.linked_client_id,
        follow_up_date: null,
        follow_up_sent_count: 0,
        last_sent_at: null,
        last_template_id: null,
        last_variant: null,
        sends: [],
        replied_at: null,
        reply_speed_minutes: null,
        objection: 'none',
        notes: item.is_existing_client ? 'Flagged: already an existing client' : '',
        created_date: today,
      }));

      if (created.length > 0) {
        commitState((prev) => ({
          ...prev,
          leads: [...created, ...prev.leads],
        }));
        showToast(
          `Added ${created.length} ${created.length === 1 ? 'lead' : 'leads'}${
            result.duplicateCount > 0 ? ` · ${result.duplicateCount} duplicates skipped` : ''
          }`,
        );
      } else {
        showToast(
          result.duplicateCount > 0
            ? `All ${result.duplicateCount} rows were duplicates`
            : 'Use format: Name, Phone, Street (one per line)',
        );
      }

      return {
        addedCount: created.length,
        duplicateCount: result.duplicateCount,
        existingClientCount: result.existingClientCount,
        invalidCount: result.invalidCount,
      };
    },
    [commitState, showToast, state.clients, state.leads, state.streets],
  );

  const updateLead = useCallback(
    (id: string, patch: Partial<Lead>) => {
      commitState((prev) => ({
        ...prev,
        leads: prev.leads.map((l) => (l.id === id ? { ...l, ...patch } : l)),
      }));
    },
    [commitState],
  );

  const moveLeadStage = useCallback(
    (id: string, stage: LeadStage) => {
      const today = getTodayISO();
      commitState((prev) => ({
        ...prev,
        leads: prev.leads.map((l) => {
          if (l.id !== id) return l;
          if (stage === 'opted_out') {
            return {
              ...l,
              stage: 'opted_out',
              opted_out: true,
              opted_out_date: today,
              do_not_contact: true,
              follow_up_date: null,
            };
          }
          return { ...l, stage };
        }),
      }));
    },
    [commitState],
  );

  const recordOutreachSent = useCallback(
    (leadId: string, templateId: OutreachTemplateKind, variant: 'A' | 'B') => {
      const { dateISO, hour } = getSAHourMinute();
      const weekday: DayOfWeek = getDayOfWeekFromISO(dateISO);
      const nowIso = new Date().toISOString();
      const followUpDays = state.settings.growth_settings?.follow_up_days ?? 6;
      const isFollowup = templateId === 'followup';

      commitState((prev) => ({
        ...prev,
        leads: prev.leads.map((l) => {
          if (l.id !== leadId) return l;
          const nextFollowUpCount = isFollowup
            ? l.follow_up_sent_count + 1
            : l.follow_up_sent_count;
          const nextFollowUpDate = isFollowup
            ? null
            : computeDefaultFollowUpDate(dateISO, followUpDays);

          return {
            ...l,
            stage: l.stage === 'not_contacted' || l.stage === 'no_reply' ? 'texted' : l.stage,
            last_sent_at: nowIso,
            last_template_id: templateId,
            last_variant: variant,
            follow_up_sent_count: nextFollowUpCount,
            follow_up_date: nextFollowUpDate,
            sends: [
              ...l.sends,
              {
                sent_at: nowIso,
                date: dateISO,
                weekday,
                hour,
                template_id: templateId,
                variant,
                is_followup: isFollowup,
              },
            ],
          };
        }),
        outreach_templates: prev.outreach_templates.map((t) =>
          t.id === templateId ? { ...t, last_variant_used: variant } : t,
        ),
      }));
      showToast(
        isFollowup
          ? 'Follow-up recorded (max 1 follow-up reached)'
          : `Sent recorded · Follow-up set for ${followUpDays} days`,
      );
    },
    [commitState, showToast, state.settings.growth_settings?.follow_up_days],
  );

  const recordLeadReply = useCallback(
    (leadId: string, objection: LeadObjection) => {
      const nowMs = Date.now();
      const nowIso = new Date(nowMs).toISOString();
      const today = getTodayISO();

      commitState((prev) => ({
        ...prev,
        leads: prev.leads.map((l) => {
          if (l.id !== leadId) return l;
          const lastMs = l.last_sent_at ? new Date(l.last_sent_at).getTime() : NaN;
          const speedMins =
            Number.isFinite(lastMs) && nowMs >= lastMs
              ? Math.max(1, Math.round((nowMs - lastMs) / 60000))
              : null;

          const nextStage: LeadStage =
            objection === 'not_interested'
              ? 'opted_out'
              : objection === 'already_has_someone'
              ? 'declined'
              : 'replied';

          return {
            ...l,
            stage: nextStage,
            replied_at: l.replied_at ?? nowIso,
            reply_speed_minutes: l.reply_speed_minutes ?? speedMins,
            objection,
            opted_out: objection === 'not_interested' ? true : l.opted_out,
            opted_out_date: objection === 'not_interested' ? today : l.opted_out_date,
            do_not_contact: objection === 'not_interested' ? true : l.do_not_contact,
            follow_up_date: null,
          };
        }),
      }));
      showToast('Reply & tag saved');
    },
    [commitState, showToast],
  );

  const markLeadOptedOut = useCallback(
    (leadId: string) => {
      const today = getTodayISO();
      commitState((prev) => {
        const target = prev.leads.find((l) => l.id === leadId);
        return {
          ...prev,
          leads: prev.leads.map((l) =>
            l.id === leadId
              ? {
                  ...l,
                  stage: 'opted_out',
                  opted_out: true,
                  opted_out_date: today,
                  do_not_contact: true,
                  follow_up_date: null,
                }
              : l,
          ),
          clients: target?.linked_client_id
            ? prev.clients.map((c) =>
                c.id === target.linked_client_id ? { ...c, do_not_contact: true } : c,
              )
            : prev.clients,
        };
      });
      showToast('Marked opted out — removed from all queues');
    },
    [commitState, showToast],
  );

  const convertLeadToClient = useCallback(
    (leadId: string): Client | null => {
      const lead = state.leads.find((l) => l.id === leadId);
      if (!lead) return null;
      if (lead.linked_client_id) {
        const existing = state.clients.find((c) => c.id === lead.linked_client_id) ?? null;
        if (existing) {
          const todayISO = getTodayISO();
          const promotedClient =
            existing.status === 'lead'
              ? { ...existing, status: 'new' as const, joined_date: todayISO }
              : existing;
          commitState((prev) => ({
            ...prev,
            clients:
              existing.status === 'lead'
                ? prev.clients.map((c) => (c.id === existing.id ? promotedClient : c))
                : prev.clients,
            leads: prev.leads.map((l) =>
              l.id === leadId ? { ...l, stage: 'client', is_existing_client: true } : l,
            ),
          }));
          return promotedClient;
        }
      }
      const matchedStreet =
        state.streets.find(
          (s) => s.id === lead.street_id || s.name.toLowerCase() === lead.street.toLowerCase(),
        ) ?? addStreet(lead.street || state.settings.estate_name);

      const { client } = addClient({
        full_name: lead.name,
        phone: lead.phone,
        street_id: matchedStreet?.id ?? '',
        stand_number: lead.stand_number ?? '',
        source: lead.source,
        consent_source: lead.consent_source || 'WhatsApp reply',
        notes: [lead.vehicle_note, lead.notes].filter(Boolean).join(' · '),
      });

      commitState((prev) => ({
        ...prev,
        leads: prev.leads.map((l) =>
          l.id === leadId
            ? {
                ...l,
                stage: 'client',
                is_existing_client: true,
                linked_client_id: client.id,
              }
            : l,
        ),
      }));
      return client;
    },
    [
      addClient,
      addStreet,
      commitState,
      state.clients,
      state.leads,
      state.settings.estate_name,
      state.streets,
    ],
  );

  const updateOutreachTemplate = useCallback(
    (id: OutreachTemplateKind, patch: Partial<OutreachTemplate>) => {
      commitState((prev) => ({
        ...prev,
        outreach_templates: prev.outreach_templates.map((t) =>
          t.id === id ? { ...t, ...patch } : t,
        ),
      }));
    },
    [commitState],
  );

  const updateGrowthSettings = useCallback(
    (patch: Partial<GrowthSettings>) => {
      commitState((prev) => ({
        ...prev,
        settings: {
          ...prev.settings,
          growth_settings: {
            ...prev.settings.growth_settings,
            ...patch,
          },
        },
      }));
    },
    [commitState],
  );

  const createReferralEntry = useCallback(
    (input: { referrer_client_id: string; referee_name: string; referee_phone?: string }) => {
      const refClient = state.clients.find((c) => c.id === input.referrer_client_id);
      if (!refClient) return null;
      const rec: ReferralRecord = {
        id: generateId('ref'),
        referrer_client_id: refClient.id,
        referee_client_id: null,
        referee_name: input.referee_name.trim(),
        referee_phone: input.referee_phone?.trim(),
        code_used: refClient.referral_code,
        status: 'shared',
        created_date: getTodayISO(),
        booked_date: null,
        credited_date: null,
        credit_amount: state.settings.referral_credit_amount,
        thank_you_sent: false,
      };
      commitState((prev) => ({
        ...prev,
        referrals: [rec, ...prev.referrals],
      }));
      showToast('Referral logged');
      return rec;
    },
    [commitState, showToast, state.clients, state.settings.referral_credit_amount],
  );

  const markReferralThankYouSent = useCallback(
    (referralId: string) => {
      commitState((prev) => ({
        ...prev,
        referrals: prev.referrals.map((r) =>
          r.id === referralId ? { ...r, thank_you_sent: true } : r,
        ),
      }));
    },
    [commitState],
  );

  const submitBookingRequest = useCallback(
    (input: {
      name: string;
      phone: string;
      street: string;
      stand_number: string;
      category: VehicleCategory;
      vehicle_make_model?: string;
      preferred_day: string;
      preferred_time_window: string;
      referral_code?: string;
      estimated_price: number;
      notes?: string;
      do_not_contact_preference?: boolean;
    }): BookingRequest => {
      const norm = normalisePhone(input.phone);
      const recognised =
        state.clients.find((c) => normalisePhone(c.phone) === norm && norm.length >= 9) ?? null;

      const req: BookingRequest = {
        id: generateId('breq'),
        name: input.name.trim(),
        phone: input.phone.trim(),
        street: input.street.trim(),
        stand_number: input.stand_number.trim(),
        category: input.category,
        vehicle_make_model: input.vehicle_make_model?.trim() || undefined,
        preferred_day: input.preferred_day,
        preferred_time_window: input.preferred_time_window,
        referral_code: input.referral_code?.trim().toUpperCase() || undefined,
        estimated_price: input.estimated_price,
        recognised_client_id: recognised?.id ?? null,
        status: 'pending',
        created_at: new Date().toISOString(),
        notes: input.notes?.trim() || undefined,
        do_not_contact_preference: Boolean(input.do_not_contact_preference),
      };

      commitState((prev) => ({
        ...prev,
        booking_requests: [req, ...prev.booking_requests],
      }));
      return req;
    },
    [commitState, state.clients],
  );

  const approveBookingRequest = useCallback(
    (id: string): { client: Client; request: BookingRequest } | null => {
      const req = state.booking_requests.find((r) => r.id === id);
      if (!req) return null;

      let targetClient = req.recognised_client_id
        ? state.clients.find((c) => c.id === req.recognised_client_id) ?? null
        : null;

      if (!targetClient) {
        const norm = normalisePhone(req.phone);
        targetClient =
          state.clients.find((c) => normalisePhone(c.phone) === norm && norm.length >= 9) ?? null;
      }

      if (!targetClient) {
        const streetObj =
          state.streets.find(
            (s) => s.name.toLowerCase() === req.street.toLowerCase(),
          ) ?? addStreet(req.street || state.settings.estate_name);

        const parts = (req.vehicle_make_model || '').trim().split(/\s+/);
        const make = parts[0] || '';
        const model = parts.slice(1).join(' ') || '';

        const created = addClient({
          full_name: req.name,
          phone: req.phone,
          street_id: streetObj?.id ?? '',
          stand_number: req.stand_number,
          source: req.referral_code ? 'referral' : 'poster',
          consent_source: 'Neighbour booking request',
          referral_code_used: req.referral_code,
          notes: req.notes,
          vehicle: {
            make: make || 'Neighbour',
            model: model || 'Vehicle',
            category: req.category,
            colour: 'White',
          },
        });
        targetClient = created.client;
      }

      commitState((prev) => ({
        ...prev,
        booking_requests: prev.booking_requests.map((r) =>
          r.id === id ? { ...r, status: 'approved', recognised_client_id: targetClient!.id } : r,
        ),
      }));
      showToast(`Approved request for ${targetClient.preferred_name}`);
      return { client: targetClient, request: req };
    },
    [
      addClient,
      addStreet,
      commitState,
      showToast,
      state.booking_requests,
      state.clients,
      state.settings.estate_name,
      state.streets,
    ],
  );

  const declineBookingRequest = useCallback(
    (id: string) => {
      commitState((prev) => ({
        ...prev,
        booking_requests: prev.booking_requests.map((r) =>
          r.id === id ? { ...r, status: 'declined' } : r,
        ),
      }));
      showToast('Request declined');
    },
    [commitState, showToast],
  );

  const toggleCampaignChecklistItem = useCallback(
    (campaignId: string, itemId: string) => {
      commitState((prev) => ({
        ...prev,
        campaigns: prev.campaigns.map((cmp) => {
          if (cmp.id !== campaignId) return cmp;
          const nextList = cmp.checklist.map((item) =>
            item.id === itemId ? { ...item, done: !item.done } : item,
          );
          const allDone = nextList.length > 0 && nextList.every((i) => i.done);
          return { ...cmp, checklist: nextList, completed: allDone };
        }),
      }));
    },
    [commitState],
  );

  const updateCampaign = useCallback(
    (id: string, patch: Partial<CampaignItem>) => {
      commitState((prev) => ({
        ...prev,
        campaigns: prev.campaigns.map((c) => (c.id === id ? { ...c, ...patch } : c)),
      }));
    },
    [commitState],
  );

  const addCampaign = useCallback(
    (input: { title: string; date_range: string; phase_tag: string; target: string }) => {
      const cmp: CampaignItem = {
        id: generateId('cmp'),
        title: input.title.trim(),
        date_range: input.date_range.trim(),
        phase_tag: input.phase_tag.trim() || 'Custom',
        checklist: [{ id: generateId('chk'), label: 'Prepare poster or message', done: false }],
        target: input.target.trim(),
        results: '',
        completed: false,
      };
      commitState((prev) => ({
        ...prev,
        campaigns: [cmp, ...prev.campaigns],
      }));
      showToast('Campaign added');
      return cmp;
    },
    [commitState, showToast],
  );

  const addBeforeAfterPair = useCallback(
    (input: Omit<BeforeAfterPair, 'id' | 'created_date'>): BeforeAfterPair => {
      const pair: BeforeAfterPair = {
        ...input,
        id: generateId('ba'),
        created_date: getTodayISO(),
      };
      commitState((prev) => ({
        ...prev,
        before_after_pairs: [pair, ...prev.before_after_pairs],
      }));
      showToast('Before & after saved');
      return pair;
    },
    [commitState, showToast],
  );

  const updateBeforeAfterPair = useCallback(
    (id: string, patch: Partial<BeforeAfterPair>) => {
      commitState((prev) => ({
        ...prev,
        before_after_pairs: prev.before_after_pairs.map((p) =>
          p.id === id ? { ...p, ...patch } : p,
        ),
      }));
    },
    [commitState],
  );

  const deleteBeforeAfterPair = useCallback(
    (id: string) => {
      commitState((prev) => ({
        ...prev,
        before_after_pairs: prev.before_after_pairs.filter((p) => p.id !== id),
      }));
      showToast('Removed from gallery');
    },
    [commitState, showToast],
  );

  const updatePosterVariant = useCallback(
    (id: string, copy: string) => {
      commitState((prev) => ({
        ...prev,
        poster_variants: prev.poster_variants.map((p) => (p.id === id ? { ...p, copy } : p)),
      }));
    },
    [commitState],
  );

  const addManualWin = useCallback(
    (text: string) => {
      const mw: ManualWin = {
        id: generateId('mw'),
        date: getTodayISO(),
        text: text.trim(),
      };
      commitState((prev) => ({
        ...prev,
        manual_wins: [mw, ...prev.manual_wins],
      }));
      showToast('Win saved to feed');
    },
    [commitState, showToast],
  );

  const saveWeeklyReview = useCallback(
    (review: WeeklyReview, commitments: string[]) => {
      commitState((prev) => ({
        ...prev,
        weekly_reviews: [review, ...prev.weekly_reviews],
        settings: {
          ...prev.settings,
          weekly_commitments: {
            week_start: review.week_start,
            items: commitments.filter(Boolean),
          },
        },
      }));
      showToast('Weekly review saved successfully');
    },
    [commitState, showToast],
  );

  return (
    <AppContext.Provider
      value={{
        state,
        estateMapImage,
        weather,
        weatherLoading,
        refreshWeather,
        setWeatherPreviewMode,
        toast,
        dismissToast,
        showToast,
        updateSettings,
        addStreet,
        updateStreet,
        removeStreet,
        addClient,
        updateClient,
        mergeClients,
        deleteClientPermanently,
        addVehicleToClient,
        updatePriceCard,
        updatePriceRule,
        addCatalogueItem,
        createJob,
        updateJob,
        startJob,
        pauseJob,
        resumeJob,
        updateJobChecklist,
        finishJob,
        rescheduleJob,
        markJobPaid,
        deleteJob,
        togglePackedGear,
        togglePackListItem,
        markPackListReady,
        addPackListBaseItem,
        removePackListBaseItem,
        dismissMorningBriefing,
        reopenMorningBriefing,
        applyOptimisedRoute,
        markJobRainedOff,
        keepJobThroughWeatherAlert,
        setActiveRole,
        resetWeatherThresholds,
        toggleSampleData,
        setEstateMapData,
        updateEstateMapConfig,
        exportAllCSV,
        exportClientJSON,
        exportBackupJSON,
        importBackupJSON,
        resetOnboarding,
        confirmStandingSlotBatch,
        pauseStandingSlot,
        resumeStandingSlot,
        sellWashPack,
        createGiftVoucher,
        redeemGiftVoucher,
        recordJobFeedback,
        resolveIssue,
        markIssueRecoverySent,
        addTestimonial,
        updateTestimonial,
        recordReferralAsk,
        markMilestoneSent,
        logClientMessage,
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
        addManualWin,
        saveWeeklyReview,
        addLead,
        bulkImportLeads,
        updateLead,
        moveLeadStage,
        recordOutreachSent,
        recordLeadReply,
        markLeadOptedOut,
        convertLeadToClient,
        updateOutreachTemplate,
        updateGrowthSettings,
        createReferralEntry,
        markReferralThankYouSent,
        submitBookingRequest,
        approveBookingRequest,
        declineBookingRequest,
        toggleCampaignChecklistItem,
        updateCampaign,
        addCampaign,
        addBeforeAfterPair,
        updateBeforeAfterPair,
        deleteBeforeAfterPair,
        updatePosterVariant,
      }}
    >
      {children}
    </AppContext.Provider>
  );
};

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
