import type {
  CaravanLengthBand,
  CatalogueCategory,
  Client,
  Job,
  PriceCard,
  PriceRule,
  Settings,
  Vehicle,
  VehicleCategory,
} from '../types/domain';

export const CATEGORY_LABELS: Record<VehicleCategory, string> = {
  small: 'Small',
  big_hatchback: 'Big hatchback',
  bakkie: 'Bakkie',
  suv: 'SUV',
  micro_bus: 'Micro-bus',
  caravan: 'Caravan',
};

export const CATEGORY_ORDER: VehicleCategory[] = [
  'small',
  'big_hatchback',
  'bakkie',
  'suv',
  'micro_bus',
  'caravan',
];

export const CARAVAN_LENGTH_LABELS: Record<CaravanLengthBand, string> = {
  under_4_5m: 'Under 4.5 m',
  '4_5_to_6m': '4.5 to 6 m',
  over_6m: 'Over 6 m',
};

export function resolveVehicleCategory(
  rawCategory: CatalogueCategory,
  settings: Pick<Settings, 'compact_crossover_category'>,
): VehicleCategory {
  if (rawCategory === 'compact_crossover') {
    return settings.compact_crossover_category;
  }
  return rawCategory;
}

export function getEffectivePriceCards(
  priceCards: PriceCard[],
  dateISO: string,
): PriceCard[] {
  const day = dateISO.slice(0, 10);
  const matching = priceCards.filter((card) => {
    const afterStart = day >= card.effective_from;
    const beforeEnd = !card.effective_to || day <= card.effective_to;
    return afterStart && beforeEnd;
  });
  if (matching.length > 0) return matching;

  const sorted = [...priceCards].sort((a, b) =>
    b.effective_from.localeCompare(a.effective_from),
  );
  const latestStart = sorted[0]?.effective_from;
  return sorted.filter((c) => c.effective_from === latestStart);
}

export function getPriceForCategory(
  category: VehicleCategory,
  priceCards: PriceCard[],
  settings: Pick<Settings, 'caravan_length_modifiers'>,
  dateISO = '2027-01-01',
  caravanLengthBand?: CaravanLengthBand,
): { standard: number; regular: number; cardLabel: string } {
  const activeCards = getEffectivePriceCards(priceCards, dateISO);
  const card = activeCards.find((c) => c.category === category);
  const baseStandard = card?.standard_price ?? 200;
  const baseRegular = card?.regular_price ?? baseStandard;
  const modifier =
    category === 'caravan' && caravanLengthBand
      ? settings.caravan_length_modifiers[caravanLengthBand] ?? 0
      : 0;

  return {
    standard: baseStandard + modifier,
    regular: baseRegular + modifier,
    cardLabel: card?.label ?? '2027 price card',
  };
}

export interface JobPricingInput {
  category: VehicleCategory;
  jobDateISO: string; // YYYY-MM-DD or YYYY-MM-DDTHH:mm
  client: Pick<Client, 'id' | 'standing_slot' | 'total_washes' | 'credit_balance'> | null;
  existingClientJobs: Pick<Job, 'id' | 'client_id' | 'status' | 'discount_type'>[];
  priceCards: PriceCard[];
  priceRules: PriceRule[];
  settings: Pick<Settings, 'caravan_length_modifiers' | 'credit_cap_percent' | 'referral_credit_amount'>;
  caravanLengthBand?: CaravanLengthBand;
  heavySoil: boolean;
  applyReferralCredit?: boolean;
  sameVisitDiscount?: number;
  useWashPack?: boolean;
  priceOverride?: number | null;
}

export interface PriceLineItem {
  label: string;
  amount: number; // positive for base/surcharge, negative for discounts
  reason?: string;
}

export interface JobPricingResult {
  cardLabel: string;
  standardPrice: number;
  regularPrice: number;
  regularRateApplied: boolean;
  regularSavings: number;
  heavySoilSurcharge: number;
  firstWashDiscount: number;
  firstWashReason: string | null;
  sameVisitDiscount: number;
  referralCreditDiscount: number;
  creditCapFloor: number;
  calculatedTotal: number;
  finalPrice: number;
  usedPack: boolean;
  lineItems: PriceLineItem[];
}

/**
 * Single source of truth for job pricing across the entire app.
 * Order:
 * 1. Price card effective on the job date and category
 * 2. Regular price if the client has a standing slot
 * 3. Plus caravan length modifier (if caravan)
 * 4. Plus heavy-soil surcharge (if selected)
 * 5. Minus first-wash discount (first job only and while the rule is active)
 * 6. Minus same-visit household second-car discount (if applicable)
 * 7. Minus referral credit up to the credit cap (50% floor)
 * 8. If paid via active 5-wash pack, wash price is R0 (only heavy soil if extra, or R0)
 */
export function calculateJobPricing(input: JobPricingInput): JobPricingResult {
  const dateOnly = input.jobDateISO.slice(0, 10);
  const cardPrices = getPriceForCategory(
    input.category,
    input.priceCards,
    input.settings,
    dateOnly,
    input.caravanLengthBand,
  );

  const hasStandingSlot = Boolean(input.client && input.client.standing_slot !== 'none');
  const baseRate = hasStandingSlot ? cardPrices.regular : cardPrices.standard;
  const regularSavings = hasStandingSlot
    ? Math.max(0, cardPrices.standard - cardPrices.regular)
    : 0;

  const lineItems: PriceLineItem[] = [
    {
      label: `Base (${CATEGORY_LABELS[input.category]})`,
      amount: cardPrices.standard,
      reason: cardPrices.cardLabel,
    },
  ];

  if (regularSavings > 0 && input.client) {
    lineItems.push({
      label: `Regular rate (${input.client.standing_slot})`,
      amount: -regularSavings,
      reason: 'Standing slot client',
    });
  }

  // Heavy soil surcharge
  const heavyRule = input.priceRules.find((r) => r.code === 'heavy_soil');
  const heavySoilSurcharge =
    input.heavySoil && (heavyRule?.active ?? true) ? heavyRule?.amount ?? 50 : 0;

  if (heavySoilSurcharge > 0) {
    lineItems.push({
      label: 'Heavy soil',
      amount: heavySoilSurcharge,
      reason: 'Agreed before starting',
    });
  }

  // First wash discount (first job only & while rule active within effective dates)
  const firstRule = input.priceRules.find((r) => r.code === 'first_wash');
  const priorNonCancelledJobs = input.client
    ? input.existingClientJobs.filter(
        (j) =>
          j.client_id === input.client!.id &&
          j.status !== 'cancelled' &&
          j.status !== 'rained_off' &&
          j.status !== 'no_show',
      )
    : [];
  const hasHadFirstWashAlready =
    (input.client?.total_washes ?? 0) > 0 ||
    priorNonCancelledJobs.length > 0 ||
    priorNonCancelledJobs.some((j) => j.discount_type === 'first_wash');

  const ruleDateValid =
    firstRule &&
    firstRule.active &&
    (!firstRule.effective_from || dateOnly >= firstRule.effective_from) &&
    (!firstRule.effective_to || dateOnly <= firstRule.effective_to);

  let firstWashDiscount = 0;
  let firstWashReason: string | null = null;
  if (input.client && ruleDateValid && !hasHadFirstWashAlready) {
    firstWashDiscount = firstRule!.amount;
    firstWashReason = 'First wash in Jan 2027';
    lineItems.push({
      label: 'First wash welcome',
      amount: -firstWashDiscount,
      reason: firstWashReason,
    });
  }

  // Same-visit household second car discount
  const sameVisitDiscount = Math.max(0, input.sameVisitDiscount ?? 0);
  if (sameVisitDiscount > 0) {
    lineItems.push({
      label: 'Second-car same visit',
      amount: -sameVisitDiscount,
      reason: 'Household bundle',
    });
  }

  // Credit cap floor (never take wash below 50% of its price)
  const washBaseBeforeDiscounts = baseRate + heavySoilSurcharge;
  const creditCapFloor = Math.round(
    (baseRate * (100 - (input.settings.credit_cap_percent ?? 50))) / 100,
  );

  // Referral credit (up to cap)
  const refRule = input.priceRules.find((r) => r.code === 'referral_credit');
  let referralCreditDiscount = 0;
  if (input.applyReferralCredit && (refRule?.active ?? true)) {
    const rawCredit = refRule?.amount ?? input.settings.referral_credit_amount ?? 30;
    const afterPrev = washBaseBeforeDiscounts - firstWashDiscount - sameVisitDiscount;
    const maxAllowedCredit = Math.max(0, afterPrev - creditCapFloor);
    referralCreditDiscount = Math.min(rawCredit, maxAllowedCredit);
    if (referralCreditDiscount > 0) {
      lineItems.push({
        label: 'Referral credit',
        amount: -referralCreditDiscount,
        reason: `Capped at ${input.settings.credit_cap_percent}% minimum`,
      });
    }
  }

  if (input.useWashPack) {
    lineItems.push({
      label: 'Prepaid 5-wash pack',
      amount: -baseRate,
      reason: '1 wash redeemed from pack',
    });
    const packExtraTotal = Math.max(0, heavySoilSurcharge);
    const finalPrice =
      input.priceOverride !== null && input.priceOverride !== undefined
        ? Math.max(0, Math.round(input.priceOverride))
        : packExtraTotal;
    return {
      cardLabel: cardPrices.cardLabel,
      standardPrice: cardPrices.standard,
      regularPrice: cardPrices.regular,
      regularRateApplied: hasStandingSlot,
      regularSavings,
      heavySoilSurcharge,
      firstWashDiscount: 0,
      firstWashReason: null,
      sameVisitDiscount: 0,
      referralCreditDiscount: 0,
      creditCapFloor: 0,
      calculatedTotal: packExtraTotal,
      finalPrice,
      usedPack: true,
      lineItems,
    };
  }

  const calculatedTotal = Math.max(
    creditCapFloor,
    washBaseBeforeDiscounts - firstWashDiscount - sameVisitDiscount - referralCreditDiscount,
  );

  const finalPrice =
    input.priceOverride !== null && input.priceOverride !== undefined
      ? Math.max(0, Math.round(input.priceOverride))
      : calculatedTotal;

  return {
    cardLabel: cardPrices.cardLabel,
    standardPrice: cardPrices.standard,
    regularPrice: cardPrices.regular,
    regularRateApplied: hasStandingSlot,
    regularSavings,
    heavySoilSurcharge,
    firstWashDiscount,
    firstWashReason,
    sameVisitDiscount,
    referralCreditDiscount,
    creditCapFloor,
    calculatedTotal,
    finalPrice,
    usedPack: false,
    lineItems,
  };
}

export function getExpectedDurationMinutes(
  category: VehicleCategory,
  isSolo: boolean,
  settings: Pick<Settings, 'duo_minutes' | 'solo_minutes' | 'solo_multiplier' | 'learn_from_jobs'>,
  vehicle?: Pick<Vehicle, 'learned_solo_minutes' | 'learned_duo_minutes'>,
): number {
  if (settings.learn_from_jobs && vehicle) {
    if (isSolo && vehicle.learned_solo_minutes) return vehicle.learned_solo_minutes;
    if (!isSolo && vehicle.learned_duo_minutes) return vehicle.learned_duo_minutes;
  }
  if (isSolo) {
    return (
      settings.solo_minutes[category] ??
      Math.round((settings.duo_minutes[category] ?? 60) * settings.solo_multiplier)
    );
  }
  return settings.duo_minutes[category] ?? 60;
}

export function calculateHourlyRate(price: number, durationMinutes: number): number {
  if (durationMinutes <= 0) return 0;
  return Math.round((price / durationMinutes) * 60);
}
