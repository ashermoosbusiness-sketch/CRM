export type VehicleCategory =
  | 'small'
  | 'big_hatchback'
  | 'bakkie'
  | 'suv'
  | 'micro_bus'
  | 'caravan';

export type CatalogueCategory = VehicleCategory | 'compact_crossover';

export type CaravanLengthBand = 'under_4_5m' | '4_5_to_6m' | 'over_6m';
export type BakkieCabType = 'single' | 'extended' | 'double';

export type ClientStatus = 'lead' | 'new' | 'active' | 'regular' | 'at_risk' | 'lapsed';
export type StandingSlot = 'none' | 'weekly' | 'fortnightly' | 'monthly';
export type LocationSource = 'gps' | 'map_pin' | 'pasted_link' | 'none';
export type PaymentMethod = 'eft' | 'cash' | 'other' | 'unknown';
export type ClientSource =
  | 'poster'
  | 'estate_group'
  | 'cold_text'
  | 'referral'
  | 'seen_washing'
  | 'other';

export type DayOfWeek = 'mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat' | 'sun';

export type JobStatus =
  | 'scheduled'
  | 'in_progress'
  | 'done'
  | 'cancelled'
  | 'rained_off'
  | 'no_show';

export interface BankDetails {
  bank_name: string;
  account_holder: string;
  account_number: string;
  branch_code: string;
  account_type: string;
}

export interface WeatherThresholds {
  // Feels-like bands
  cold_below_c: number; // < 8
  frost_temp_c: number; // <= 2 before 08:00
  cool_max_c: number; // 8..17
  comfortable_max_c: number; // 18..27
  warm_max_c: number; // 28..31
  hot_max_c: number; // 32..34
  very_hot_max_c: number; // 35..37 (38+ extreme)
  // Heat capacity & duration multipliers
  hot_max_jobs_reduction: number; // 1
  very_hot_max_jobs: number; // 2
  extreme_max_jobs: number; // 1
  heat_mult_32_pct: number; // +10%
  heat_mult_36_pct: number; // +20%
  // UV thresholds
  uv_sunscreen: number; // 3
  uv_hat: number; // 6
  uv_long_sleeves: number; // 8
  uv_avoid_midday: number; // 11
  // Rain thresholds
  rain_watch_pct: number; // 40
  rain_likely_pct: number; // 60
  rain_reschedule_pct: number; // 80
  rain_heavy_mm: number; // 1.0
  // Wind & humidity
  wind_dust_kmh: number; // 30
  wind_gust_kmh: number; // 45
  wind_stop_kmh: number; // 50
  humidity_alert_pct: number; // 75
  humidity_feels_c: number; // 28
  // Legacy summary fields kept synced
  max_rain_probability: number;
  heat_alert_c: number;
  high_uv_alert: number;
  wind_gust_alert_kmh: number;
}

export interface MessageTemplates {
  rebook: string;
  win_back: string;
  thank_you: string;
  review_request: string;
  referral_ask: string;
  on_my_way: string;
  running_late: string;
  rain_reschedule: string;
  heat_reschedule: string;
  reminder_day_1: string;
  reminder_day_4: string;
  reminder_day_8: string;
  reminder_day_15: string;
}

export interface MoneyBucketsConfig {
  expenses_pct: number;
  savings_pct: number;
  owner_pay_pct: number;
  equipment_pct: number;
  tax_pct: number;
  buffer_pct: number;
}

export interface PaymentReminderRules {
  first_hours: number;
  second_hours: number;
  repeat_daily_after: boolean;
  cutoff_after_count: number;
}

export interface SchoolHolidayRange {
  id: string;
  label: string;
  start: string; // YYYY-MM-DD
  end: string; // YYYY-MM-DD
}

export type BriefingDeliveryMethod = 'in_app' | 'notification' | 'email';

export interface Settings {
  business_name: string;
  tagline: string;
  whatsapp_number: string;
  estate_name: string;
  estate_latitude: number | null;
  estate_longitude: number | null;
  working_days: DayOfWeek[];
  day_start: string; // HH:mm
  day_end: string; // HH:mm
  heat_break_start: string; // default 11:00
  heat_break_end: string; // default 15:00
  max_jobs_per_day: number;
  setup_minutes: number;
  pack_down_minutes: number;
  travel_buffer_minutes: number;
  solo_multiplier: number;
  duo_minutes: Record<VehicleCategory, number>;
  solo_minutes: Record<VehicleCategory, number>;
  learn_from_jobs: boolean;
  hourly_floor: number;
  monthly_take_home_target: number;
  compact_crossover_category: 'small' | 'suv';
  nearby_distance_m: number;
  credit_cap_percent: number;
  referral_credit_amount: number;
  caravan_length_modifiers: Record<CaravanLengthBand, number>;
  show_sample_data: boolean;
  bank_details: BankDetails;
  weather_thresholds: WeatherThresholds;
  morning_briefing_time: string;
  morning_briefing_delivery: BriefingDeliveryMethod;
  morning_briefing_seen_date: string;
  pack_list_base_items: string[];
  pack_list_checked_date: string;
  pack_list_checked: string[];
  pack_list_ready_date: string;
  message_templates: MessageTemplates;
  active_role: 'owner' | 'staff';
  staff_can_see_phones: boolean;
  onboarding_completed: boolean;
  // Phase 4 settings
  once_off_due_days: number;
  prepaid_pack_5_price: number;
  stamp_10_reward: string;
  second_car_same_visit_discount: number;
  public_holidays: string[];
  school_holidays: SchoolHolidayRange[];
  owner_away_dates: string[];
  // Phase 5 settings
  money_buckets: MoneyBucketsConfig;
  next_receipt_seq: number;
  cash_banked_total: number;
  reminder_rules: PaymentReminderRules;
  // Phase 6 settings
  growth_settings: GrowthSettings;
  // Phase 8 settings
  staff_score_enabled: boolean;
  rest_day_dates: string[]; // YYYY-MM-DD (max 2 per Mon-Sun week protect streaks)
  daily_habits: Record<string, DailyHabitState>;
  goal_ladder: GoalLadderItem[];
  if_then_rules: IfThenRule[];
  weekly_commitments: {
    week_start: string;
    items: string[];
  };
  accountability_partner: AccountabilityPartner | null;
  seen_badge_ids: string[];
}

export interface DailyHabitState {
  date: string; // YYYY-MM-DD
  care_water_plan: boolean;
  care_hat_sunscreen: boolean;
  care_break_taken: boolean;
  growth_photo_or_post: boolean;
  growth_outreach_done?: boolean;
  growth_followup_done?: boolean;
  mvd_active: boolean;
  rain_mode_active: boolean;
  rain_admin_done: string[];
}

export interface GoalLadderItem {
  id: string;
  timeframe: 'q1_2027' | 'mid_year' | 'second_half' | 'custom';
  timeframe_label: string;
  title: string;
  target_date: string; // YYYY-MM-DD
  metric_key:
    | 'standing_regulars'
    | 'top3_concentration_max'
    | 'referral_share_pct'
    | 'paid_on_completion_pct'
    | 'solo_take_home_target'
    | 'custom';
  target_value: number;
  current_override?: number;
  unit: string;
  next_step: string;
}

export type IfThenRuleKey =
  | 'rain_day_admin'
  | 'thursday_under_60'
  | 'overdue_ladder'
  | 'single_client_40'
  | 'no_outreach_3d'
  | 'heat_hydration_9am';

export interface IfThenRule {
  id: string;
  key: IfThenRuleKey;
  condition_label: string;
  action_label: string;
  enabled: boolean;
  threshold_amount?: number;
}

export interface WeeklyReview {
  id: string;
  week_start: string;
  week_end: string;
  created_at: string;
  revenue: number;
  prev_revenue: number;
  jobs_count: number;
  prev_jobs_count: number;
  r_per_hour: number;
  prev_r_per_hour: number;
  new_clients: number;
  prev_new_clients: number;
  paid_pct: number;
  prev_paid_pct: number;
  streaks_snapshot: {
    jobs_logged: number;
    same_day_invoice: number;
    outreach: number;
    weeks_on_target: number;
  };
  wins: [string, string, string];
  problem: string;
  priorities: [string, string, string];
  energy_score: 1 | 2 | 3 | 4 | 5;
  shared_to_partner: boolean;
}

export interface AccountabilityPartner {
  name: string;
  email: string;
  paused: boolean;
  added_date: string;
  last_sent_date: string | null;
  share_token: string;
}

export interface MonthlyReflection {
  id: string;
  month_ym: string; // YYYY-MM
  created_at: string;
  start_doing: string;
  stop_doing: string;
  continue_doing: string;
  client_question: string;
}

export interface QuarterlyPriceReview {
  id: string;
  quarter_label: string; // e.g. Q1 2027
  reviewed_at: string;
  rate_by_category: Partial<Record<VehicleCategory, number>>;
  churn_pct: number;
  referral_count: number;
  decision_note: string;
}

export interface ManualWin {
  id: string;
  date: string;
  text: string;
}

export type LeadStage =
  | 'not_contacted'
  | 'texted'
  | 'replied'
  | 'booked'
  | 'client'
  | 'no_reply'
  | 'declined'
  | 'opted_out';

export type LeadObjection =
  | 'none'
  | 'price'
  | 'already_has_someone'
  | 'not_interested'
  | 'timing'
  | 'other';

export type OutreachTemplateKind = 'intro' | 'followup' | 'launch_offer';

export interface OutreachTemplate {
  id: OutreachTemplateKind;
  label: string;
  variant_a: string;
  variant_b: string;
  last_variant_used: 'A' | 'B';
}

export interface OutreachSendLog {
  sent_at: string; // ISO timestamp
  date: string; // YYYY-MM-DD
  weekday: DayOfWeek;
  hour: number; // 0..23
  template_id: OutreachTemplateKind;
  variant: 'A' | 'B';
  is_followup: boolean;
}

export interface Lead {
  id: string;
  name: string;
  phone: string;
  street_id: string;
  street: string;
  stand_number?: string;
  vehicle_note?: string;
  stage: LeadStage;
  source: ClientSource;
  consent_source: string;
  consent_date: string;
  do_not_contact: boolean;
  opted_out: boolean;
  opted_out_date?: string | null;
  is_existing_client?: boolean;
  linked_client_id?: string | null;
  follow_up_date?: string | null;
  follow_up_sent_count: number;
  last_sent_at?: string | null;
  last_template_id?: OutreachTemplateKind | null;
  last_variant?: 'A' | 'B' | null;
  sends: OutreachSendLog[];
  replied_at?: string | null;
  reply_speed_minutes?: number | null;
  objection?: LeadObjection;
  notes: string;
  created_date: string;
  is_sample?: boolean;
}

export type ReferralStatus = 'shared' | 'booked' | 'credited' | 'capped';

export interface ReferralRecord {
  id: string;
  referrer_client_id: string;
  referee_client_id?: string | null;
  referee_name: string;
  referee_phone?: string;
  code_used: string;
  status: ReferralStatus;
  created_date: string;
  booked_date?: string | null;
  credited_date?: string | null;
  credit_amount: number;
  thank_you_sent?: boolean;
}

export type BookingRequestStatus = 'pending' | 'approved' | 'declined';

export interface BookingRequest {
  id: string;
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
  recognised_client_id?: string | null;
  status: BookingRequestStatus;
  created_at: string;
  notes?: string;
  do_not_contact_preference?: boolean;
}

export interface CampaignChecklistItem {
  id: string;
  label: string;
  done: boolean;
}

export interface CampaignItem {
  id: string;
  title: string;
  date_range: string;
  phase_tag: string;
  checklist: CampaignChecklistItem[];
  target: string;
  results: string;
  completed: boolean;
}

export interface BeforeAfterPair {
  id: string;
  job_id?: string | null;
  title: string;
  before_photo: string;
  after_photo: string;
  consent_granted: boolean;
  plates_blurred: boolean;
  created_date: string;
}

export interface PosterVariant {
  id: string;
  title: string;
  format: 'poster' | 'status_9_16' | 'group_post';
  copy: string;
}

export interface GrowthSettings {
  daily_send_cap: number;
  send_window_days: DayOfWeek[];
  send_window_start: string;
  send_window_end: string;
  follow_up_days: number;
  quiet_hours_start: number;
  quiet_hours_end: number;
  referral_monthly_cap: number;
}

export interface Street {
  id: string;
  name: string;
  stands_count?: number;
  neighbours?: string[]; // Street IDs
  is_sample?: boolean;
}

export type StandingSlotPauseReason = 'holiday' | 'car_away' | 'money';

export interface ReferralAskRecord {
  date: string; // YYYY-MM-DD
  outcome: 'pending' | 'referred' | 'declined';
}

export interface Client {
  id: string;
  full_name: string;
  preferred_name: string;
  phone: string;
  street_id: string;
  street: string;
  stand_number: string;
  latitude: number | null;
  longitude: number | null;
  location_accuracy_m?: number | null;
  location_source: LocationSource;
  status: ClientStatus;
  standing_slot: StandingSlot;
  preferred_day: DayOfWeek | null;
  preferred_time_window: string;
  usual_payment_method: PaymentMethod;
  source: ClientSource;
  referred_by: string | null;
  referral_code: string;
  joined_date: string; // ISO YYYY-MM-DD
  do_not_contact: boolean;
  consent_source: string;
  consent_date?: string; // YYYY-MM-DD
  tap_location_note: string;
  shade_available: boolean;
  dog_present: boolean;
  notes: string;
  tags: string[];
  is_sample: boolean;
  // Phase 4 retention fields
  birthday?: string | null; // YYYY-MM-DD or MM-DD
  standing_slot_paused?: boolean;
  standing_slot_pause_reason?: StandingSlotPauseReason | null;
  standing_slot_skip_dates?: string[];
  credit_balance?: number;
  household_id?: string | null;
  referral_asks?: ReferralAskRecord[];
  milestone_sent_tags?: string[];
  // Phase 5 retention cutoff
  cut_off?: boolean;
  cut_off_date?: string | null;
  // Computed fields (updated by recalculation on every change)
  total_washes: number;
  last_wash_date: string | null;
  lifetime_value: number;
  average_interval_days: number | null;
}

export interface VehicleCatalogueItem {
  id: string;
  make: string;
  model: string;
  category: CatalogueCategory;
  default_duration_minutes: number;
  typical_dirt: 1 | 2 | 3 | 4 | 5;
  is_hatchback?: boolean;
}

export interface Vehicle {
  id: string;
  client_id: string;
  make: string;
  model: string;
  category: CatalogueCategory;
  colour: string;
  cab_type?: BakkieCabType;
  caravan_length_band?: CaravanLengthBand;
  photo?: string | null;
  typical_dirt: 1 | 2 | 3 | 4 | 5;
  learned_solo_minutes?: number | null;
  learned_duo_minutes?: number | null;
  is_sample: boolean;
}

export interface PriceCard {
  id: string;
  category: VehicleCategory;
  standard_price: number;
  regular_price: number;
  effective_from: string; // YYYY-MM-DD
  effective_to: string | null; // YYYY-MM-DD or null
  label: string;
}

export interface PriceRule {
  id: string;
  code: 'heavy_soil' | 'first_wash' | 'referral_credit';
  label: string;
  description: string;
  amount: number;
  is_surcharge: boolean;
  active: boolean;
  effective_from: string | null;
  effective_to: string | null;
  max_per_month?: number;
}

export interface WeatherSnapshot {
  temperature: number;
  feels_like: number;
  condition: string;
  uv: number;
  rain_probability: number;
}

export interface HourlyWeatherPoint {
  time: string; // ISO local e.g. 2026-12-14T13:00
  temperature: number;
  apparent_temperature: number;
  humidity: number;
  precipitation_probability: number;
  precipitation: number;
  weather_code: number;
  cloud_cover: number;
  wind_speed: number;
  wind_direction: number;
  wind_gusts: number;
  uv_index: number;
}

export interface DailyWeatherPoint {
  date: string; // YYYY-MM-DD
  sunrise: string; // ISO local
  sunset: string; // ISO local
  uv_index_max: number;
  temp_max: number;
  temp_min: number;
  precipitation_probability_max: number;
  weather_code: number;
}

export type WeatherPreviewMode =
  | 'live'
  | 'clear_day'
  | 'overcast'
  | 'rain'
  | 'night'
  | 'hot_36'
  | 'thunderstorm';

export interface WeatherForecast {
  fetched_at: string; // ISO UTC
  latitude: number;
  longitude: number;
  hourly: HourlyWeatherPoint[];
  daily: DailyWeatherPoint[];
  is_stale?: boolean;
}

export interface JobChecklist {
  before_photo: boolean;
  tap_and_shade: boolean;
  existing_marks: boolean;
}

export interface BookingVehicleEntry {
  id: string;
  vehicle_id: string;
  category: VehicleCategory;
  label: string;
  heavy_soil: boolean;
  base_price: number;
  final_price: number;
  duration_minutes: number;
}

export interface Job {
  id: string;
  client_id: string;
  vehicle_id: string;
  vehicles_in_booking?: BookingVehicleEntry[];
  scheduled_start: string; // YYYY-MM-DDTHH:mm
  actual_start: string | null; // ISO timestamp when started
  actual_end: string | null; // ISO timestamp when finished
  timer_running_since: string | null; // ISO timestamp of current active run segment
  timer_accumulated_ms: number; // ms accumulated before current run segment
  duration_minutes: number;
  status: JobStatus;
  category: VehicleCategory;
  base_price: number;
  regular_rate_applied: boolean;
  heavy_soil: boolean;
  surcharge: number;
  discount_type: string | null;
  discount_amount: number;
  referral_credit_applied: number;
  final_price: number;
  price_override: number | null;
  price_override_reason: string | null;
  tip: number;
  payment_status: 'unpaid' | 'paid' | 'waived';
  payment_method: PaymentMethod;
  paid_date: string | null;
  helper_present: boolean;
  weather_snapshot: WeatherSnapshot | null;
  checklist: JobChecklist;
  rating: number | null;
  notes: string;
  photos_before: string[];
  photos_after: string[];
  rebooked: boolean;
  hourly_rate_achieved: number | null;
  learned_note: string | null;
  weather_alert_decision?: 'keep' | null;
  route_order?: number | null;
  // Phase 4 job fields
  feedback_tags?: string[];
  pack_id?: string | null;
  same_visit_discount?: number;
  stamp_reward_note?: string | null;
  // Phase 5 money fields
  receipt_number?: string | null;
  paid_amount?: number;
  helper_id?: string | null;
  helper_pay_amount?: number;
  helper_paid?: boolean;
  helper_paid_date?: string | null;
  equipment_used_ids?: string[];
  payment_reminders_sent?: { date: string; step: number }[];
  is_sample: boolean;
}

export interface WashPack {
  id: string;
  client_id: string;
  total_washes: number;
  remaining_washes: number;
  price_paid: number;
  purchased_date: string;
  active: boolean;
  is_sample?: boolean;
}

export interface GiftVoucher {
  id: string;
  code: string;
  value: number;
  recipient_name: string;
  purchaser_client_id?: string | null;
  created_date: string;
  redeemed_by_client_id?: string | null;
  redeemed_date?: string | null;
  status: 'active' | 'redeemed';
}

export interface ClientIssue {
  id: string;
  client_id: string;
  job_id: string;
  rating: number;
  tags: string[];
  note: string;
  created_date: string;
  follow_up_date: string; // YYYY-MM-DD (+2 days)
  recovery_sent: boolean;
  resolved_date: string | null;
  status: 'open' | 'resolved';
}

export interface Testimonial {
  id: string;
  client_id: string;
  job_id?: string | null;
  quote: string;
  permission_granted: boolean;
  scope: ('poster' | 'status' | 'group')[];
  photo_consent: boolean;
  created_date: string;
}

export interface ClientMessageLog {
  id: string;
  client_id: string;
  template_key: string;
  text: string;
  date: string; // YYYY-MM-DDTHH:mm or ISO
}

export interface Payment {
  id: string;
  job_id: string | null;
  client_id: string;
  amount: number;
  method: PaymentMethod;
  reference?: string;
  is_partial?: boolean;
  date: string;
  is_sample: boolean;
}

export interface Helper {
  id: string;
  name: string;
  pay_rule: string;
  pay_type: 'percentage' | 'flat' | 'per_day';
  pay_value: number;
  active: boolean;
  can_see_phones?: boolean;
}

export type ExpenseCategory =
  | 'soap_chemicals'
  | 'cloths_tools'
  | 'equipment'
  | 'fuel_transport'
  | 'marketing_printing'
  | 'helper_pay'
  | 'phone_data'
  | 'other';

export interface Expense {
  id: string;
  date: string; // YYYY-MM-DD
  category: ExpenseCategory;
  amount: number;
  supplier: string;
  notes: string;
  receipt_photo?: string | null;
  recurring: boolean;
  recurring_frequency?: 'weekly' | 'monthly' | null;
  restock_supply_id?: string | null;
  restock_qty?: number | null;
  is_sample?: boolean;
}

export interface SupplyItem {
  id: string;
  name: string;
  unit: string;
  quantity: number;
  reorder_level: number;
  unit_cost: number;
  washes_per_unit: number;
  active: boolean;
}

export interface EquipmentWishlistItem {
  id: string;
  name: string;
  cost: number;
  minutes_saved_per_job: number;
  price_premium_unlocked: number;
  status: 'wishlist' | 'bought';
  bought_date?: string | null;
}

export interface PriceChangeLog {
  id: string;
  effective_date: string;
  category: VehicleCategory;
  old_standard: number;
  new_standard: number;
  old_regular: number;
  new_regular: number;
  note?: string;
}

export interface EstateMapPin {
  id: string;
  client_id?: string;
  label: string;
  x: number; // normalized 0..1
  y: number; // normalized 0..1
}

export interface EstateMapConfig {
  has_image: boolean;
  image_name: string;
  width: number;
  height: number;
  scale_point_a: { x: number; y: number } | null;
  scale_point_b: { x: number; y: number } | null;
  scale_meters: number | null;
  meters_per_unit: number | null;
  pins: EstateMapPin[];
}

export interface AppDataState {
  settings: Settings;
  streets: Street[];
  clients: Client[];
  vehicle_catalogue: VehicleCatalogueItem[];
  vehicles: Vehicle[];
  price_cards: PriceCard[];
  price_rules: PriceRule[];
  jobs: Job[];
  payments: Payment[];
  helpers: Helper[];
  estate_map: EstateMapConfig;
  recent_makes: string[];
  recent_models: string[];
  recent_client_ids: string[];
  packed_gear_date: string;
  packed_gear: string[];
  weather_preview_mode: WeatherPreviewMode;
  // Phase 4 collections
  wash_packs: WashPack[];
  gift_vouchers: GiftVoucher[];
  issues: ClientIssue[];
  testimonials: Testimonial[];
  message_logs: ClientMessageLog[];
  // Phase 5 collections
  expenses: Expense[];
  supplies: SupplyItem[];
  equipment_wishlist: EquipmentWishlistItem[];
  price_history: PriceChangeLog[];
  // Phase 6 collections
  leads: Lead[];
  outreach_templates: OutreachTemplate[];
  referrals: ReferralRecord[];
  booking_requests: BookingRequest[];
  campaigns: CampaignItem[];
  before_after_pairs: BeforeAfterPair[];
  poster_variants: PosterVariant[];
  // Phase 8 collections
  weekly_reviews: WeeklyReview[];
  monthly_reflections: MonthlyReflection[];
  quarterly_reviews: QuarterlyPriceReview[];
  manual_wins: ManualWin[];
}
