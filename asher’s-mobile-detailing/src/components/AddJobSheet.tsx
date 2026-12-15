import React, { useEffect, useMemo, useState } from 'react';
import { ChevronDown, ChevronUp, Flame, Info, MapPin } from 'lucide-react';
import { useApp } from '../store/AppContext';
import type {
  Client,
  Lead,
  PaymentMethod,
  Settings,
  Vehicle,
  VehicleCatalogueItem,
  VehicleCategory,
} from '../types/domain';
import { findBestTimes, getHeatSmartNudge } from '../utils/bestTime';
import { calculateVehicleDirtScore } from '../utils/dirt';
import {
  addDaysToISO,
  addMinutesToHHMM,
  formatFriendlyDate,
  formatMinutes,
  formatZAR,
  getTodayISO,
} from '../utils/format';
import { triggerHaptic } from '../utils/haptics';
import { isClientNearby } from '../utils/location';
import {
  calculateHourlyRate,
  calculateJobPricing,
  CATEGORY_LABELS,
  CATEGORY_ORDER,
  getExpectedDurationMinutes,
  resolveVehicleCategory,
} from '../utils/pricing';
import { buildWeatherSnapshot } from '../utils/weather';
import { evaluateHourWeather, getHeatDurationMultiplier } from '../utils/weatherAdvice';
import {
  BottomSheet,
  Button,
  DateWheelPicker,
  DurationWheelPicker,
  MoneyInput,
  SearchableSelect,
  SegmentedControl,
  SelectableChips,
  Switch,
  TimeWheelPicker,
} from './ui';

import type { SearchSelectOption } from './ui';

interface AddJobSheetProps {
  open: boolean;
  onClose: () => void;
  initialMode?: 'book' | 'log';
  initialClientId?: string | null;
  initialLeadId?: string | null;
  rescheduleJobId?: string | null;
}

function inferCategoryFromLeadNote(
  note: string | undefined,
  catalogue: VehicleCatalogueItem[],
  settings: Settings,
): VehicleCategory {
  const raw = (note ?? '').trim().toLowerCase();
  if (!raw) return 'small';
  for (const item of catalogue) {
    const model = item.model.toLowerCase();
    const makeModel = `${item.make} ${item.model}`.toLowerCase();
    if (raw.includes(makeModel) || (model.length >= 3 && raw.includes(model))) {
      return resolveVehicleCategory(item.category, settings);
    }
  }
  if (raw.includes('caravan') || raw.includes('jurgens')) return 'caravan';
  if (raw.includes('staria') || raw.includes('kombi') || raw.includes('transporter') || raw.includes('quantum') || raw.includes('bus') || raw.includes('van')) return 'micro_bus';
  if (raw.includes('bakkie') || raw.includes('ranger') || raw.includes('hilux') || raw.includes('d-max') || raw.includes('amarok') || raw.includes('navara') || raw.includes('triton')) return 'bakkie';
  if (raw.includes('suv') || raw.includes('fortuner') || raw.includes('everest') || raw.includes('prado') || raw.includes('rav4') || raw.includes('tiguan') || raw.includes('t-roc') || raw.includes('corolla cross') || raw.includes('tucson') || raw.includes('sportage') || raw.includes('x-trail') || raw.includes('x3') || raw.includes('x5') || raw.includes('q5') || raw.includes('xc60')) return 'suv';
  if (raw.includes('golf') || raw.includes('hatch') || raw.includes('civic') || raw.includes('mazda 3') || raw.includes('a3')) return resolveVehicleCategory('big_hatchback', settings);
  return 'small';
}

const NOTE_CHIPS = [
  'Dog in yard',
  'Gate locked',
  'Extra on tyres',
  'Tap at the side',
];

const OVERRIDE_REASONS = [
  'Agreed quote',
  'Multi-car discount',
  'Quick rinse',
  'Goodwill',
];

export const AddJobSheet: React.FC<AddJobSheetProps> = ({
  open,
  onClose,
  initialMode = 'book',
  initialClientId = null,
  initialLeadId = null,
  rescheduleJobId = null,
}) => {
  const { state, weather, createJob, rescheduleJob, addVehicleToClient } = useApp();
  const isStaff = state.settings.active_role === 'staff';

  const [mode, setMode] = useState<'book' | 'log'>(initialMode);
  const [clientId, setClientId] = useState<string>(initialClientId ?? '');
  const [vehicleId, setVehicleId] = useState<string>('');
  const [categoryOverride, setCategoryOverride] = useState<VehicleCategory | null>(null);
  const [showCatOverride, setShowCatOverride] = useState(false);

  // Quick inline add vehicle
  const [addingVehicle, setAddingVehicle] = useState(false);
  const [newVehMake, setNewVehMake] = useState('');
  const [newVehModel, setNewVehModel] = useState('');
  const [newVehCat, setNewVehCat] = useState<VehicleCategory>('small');
  const [pendingLeadVehicle, setPendingLeadVehicle] = useState<{
    make: string;
    model: string;
    category: VehicleCategory;
  } | null>(null);

  // Date & Time
  const todayISO = getTodayISO();
  const [selectedDate, setSelectedDate] = useState(todayISO);
  const [selectedTime, setSelectedTime] = useState('08:00');
  const [selectedWhenChip, setSelectedWhenChip] = useState<string>('slot_0');
  const [showWheelWhen, setShowWheelWhen] = useState(false);

  // Options
  const [heavySoil, setHeavySoil] = useState(false);
  const [helperPresent, setHelperPresent] = useState(false);
  const [applyReferral, setApplyReferral] = useState(false);
  const [usePack, setUsePack] = useState(false);
  const [applySecondCar, setApplySecondCar] = useState(false);

  // Breakdown & Override
  const [showBreakdown, setShowBreakdown] = useState(false);
  const [editingOverride, setEditingOverride] = useState(false);
  const [overridePrice, setOverridePrice] = useState<number | null>(null);
  const [overrideReason, setOverrideReason] = useState<string>('Agreed quote');

  // Duration
  const [durationOverride, setDurationOverride] = useState<number | null>(null);
  const [showDurationWheel, setShowDurationWheel] = useState(false);

  // Notes & Log options
  const [selectedNoteChips, setSelectedNoteChips] = useState<string[]>([]);
  const [extraNote, setExtraNote] = useState('');
  const [logPaid, setLogPaid] = useState(true);
  const [logPayMethod, setLogPayMethod] = useState<PaymentMethod>('eft');
  const [logPayRef, setLogPayRef] = useState('');

  // Reschedule mode support
  const reschedulingJob = useMemo(
    () => (rescheduleJobId ? state.jobs.find((j) => j.id === rescheduleJobId) ?? null : null),
    [rescheduleJobId, state.jobs],
  );

  useEffect(() => {
    if (!open) return;
    setMode(initialMode);
    setShowBreakdown(false);
    setEditingOverride(false);
    setOverridePrice(null);
    setDurationOverride(null);
    setShowDurationWheel(false);
    setShowWheelWhen(false);
    setShowCatOverride(false);
    setAddingVehicle(false);
    setPendingLeadVehicle(null);
    setNewVehMake('');
    setNewVehModel('');
    setSelectedNoteChips([]);
    setExtraNote('');
    setLogPayRef('');

    if (reschedulingJob) {
      setClientId(reschedulingJob.client_id);
      setVehicleId(reschedulingJob.vehicle_id);
      setSelectedDate(reschedulingJob.scheduled_start.slice(0, 10));
      setSelectedTime(reschedulingJob.scheduled_start.slice(11, 16) || '08:00');
      setShowWheelWhen(true);
      setSelectedWhenChip('pick');
      return;
    }

    if (initialLeadId) {
      const targetLead = state.leads.find((l) => l.id === initialLeadId);
      if (
        targetLead?.linked_client_id &&
        state.clients.some((c) => c.id === targetLead.linked_client_id)
      ) {
        setClientId(targetLead.linked_client_id);
      } else {
        setClientId(`lead:${initialLeadId}`);
      }
      return;
    }

    if (initialClientId) {
      setClientId(initialClientId);
    } else {
      setClientId('');
      setVehicleId('');
    }
  }, [open, initialMode, initialClientId, initialLeadId, reschedulingJob, state.clients, state.leads]);

  const isVirtualLeadSelection = clientId.startsWith('lead:');
  const selectedLead: Lead | null = useMemo(
    () =>
      isVirtualLeadSelection
        ? state.leads.find((l) => l.id === clientId.slice(5)) ?? null
        : null,
    [clientId, isVirtualLeadSelection, state.leads],
  );

  const selectedClient: Client | null = useMemo(
    () =>
      !isVirtualLeadSelection
        ? state.clients.find((c) => c.id === clientId) ?? null
        : null,
    [clientId, isVirtualLeadSelection, state.clients],
  );

  const effectiveClient: Client | null = useMemo(() => {
    if (selectedClient) return selectedClient;
    if (!selectedLead) return null;
    const matchedStreet = state.streets.find(
      (s) =>
        (selectedLead.street_id && s.id === selectedLead.street_id) ||
        (selectedLead.street && s.name.toLowerCase() === selectedLead.street.toLowerCase()),
    );
    const preferred = selectedLead.name.trim().split(/\s+/)[0] || selectedLead.name.trim();
    return {
      id: clientId,
      full_name: selectedLead.name,
      preferred_name: preferred,
      phone: selectedLead.phone,
      street_id: matchedStreet?.id ?? selectedLead.street_id ?? '',
      street: matchedStreet?.name ?? selectedLead.street ?? '',
      stand_number: selectedLead.stand_number ?? '',
      latitude: null,
      longitude: null,
      location_source: 'none',
      status: 'lead',
      standing_slot: 'none',
      preferred_day: null,
      preferred_time_window: '',
      usual_payment_method: 'eft',
      source: selectedLead.source,
      referred_by: null,
      referral_code: '',
      joined_date: selectedLead.created_date || todayISO,
      do_not_contact: selectedLead.do_not_contact,
      consent_source: selectedLead.consent_source,
      consent_date: selectedLead.consent_date,
      tap_location_note: '',
      shade_available: false,
      dog_present: false,
      notes: [selectedLead.vehicle_note, selectedLead.notes].filter(Boolean).join(' · '),
      tags: [],
      is_sample: false,
      total_washes: 0,
      last_wash_date: null,
      lifetime_value: 0,
      average_interval_days: null,
    };
  }, [clientId, selectedClient, selectedLead, state.streets, todayISO]);

  const clientVehicles: Vehicle[] = useMemo(() => {
    if (selectedClient) {
      return state.vehicles.filter((v) => v.client_id === selectedClient.id);
    }
    if (selectedLead && pendingLeadVehicle) {
      return [
        {
          id: 'pending_lead_veh',
          client_id: clientId,
          make: pendingLeadVehicle.make,
          model: pendingLeadVehicle.model,
          category: pendingLeadVehicle.category,
          colour: 'White',
          photo: null,
          typical_dirt: 2,
          learned_solo_minutes: null,
          learned_duo_minutes: null,
          is_sample: false,
        },
      ];
    }
    return [];
  }, [clientId, pendingLeadVehicle, selectedClient, selectedLead, state.vehicles]);

  const selectedVehicle = useMemo(
    () => clientVehicles.find((v) => v.id === vehicleId) ?? clientVehicles[0] ?? null,
    [clientVehicles, vehicleId],
  );

  const resolvedCategory: VehicleCategory = useMemo(() => {
    if (categoryOverride) return categoryOverride;
    if (selectedVehicle) {
      return resolveVehicleCategory(selectedVehicle.category, state.settings);
    }
    if (selectedLead?.vehicle_note) {
      return inferCategoryFromLeadNote(
        selectedLead.vehicle_note,
        state.vehicle_catalogue,
        state.settings,
      );
    }
    return 'small';
  }, [categoryOverride, selectedLead?.vehicle_note, selectedVehicle, state.settings, state.vehicle_catalogue]);

  // Dirt Forecast
  const dirtForecast = useMemo(
    () => calculateVehicleDirtScore(selectedVehicle, effectiveClient, weather, todayISO),
    [effectiveClient, selectedVehicle, todayISO, weather],
  );

  // Active prepaid 5-wash pack for selected client
  const activePack = useMemo(
    () =>
      selectedClient
        ? state.wash_packs.find(
            (wp) => wp.client_id === selectedClient.id && wp.active && wp.remaining_washes > 0,
          ) ?? null
        : null,
    [selectedClient, state.wash_packs],
  );

  // Same-day / household second-car detection
  const hasSameVisitCar = useMemo(() => {
    if (!effectiveClient || mode !== 'book') return false;
    const sameDayJobs = state.jobs.filter(
      (j) =>
        j.scheduled_start.startsWith(selectedDate) &&
        j.status !== 'cancelled' &&
        j.status !== 'rained_off' &&
        j.status !== 'no_show',
    );
    return sameDayJobs.some((j) => {
      if (selectedClient && j.client_id === selectedClient.id) return true;
      const other = state.clients.find((c) => c.id === j.client_id);
      if (!other) return false;
      if (effectiveClient.household_id && other.household_id === effectiveClient.household_id) {
        return true;
      }
      return Boolean(
        effectiveClient.street_id &&
          effectiveClient.stand_number &&
          other.street_id === effectiveClient.street_id &&
          other.stand_number.trim().toLowerCase() ===
            effectiveClient.stand_number.trim().toLowerCase(),
      );
    });
  }, [effectiveClient, mode, selectedClient, selectedDate, state.clients, state.jobs]);

  const isTenthStampWash = Boolean(
    selectedClient && (selectedClient.total_washes + 1) % 10 === 0,
  );

  const hasPendingReferralFirstWash = useMemo(() => {
    if (!selectedClient?.referred_by) return false;
    return !state.referrals.some(
      (r) =>
        r.referrer_client_id === selectedClient.referred_by &&
        r.referee_client_id === selectedClient.id &&
        (r.status === 'credited' || r.status === 'capped'),
    );
  }, [selectedClient, state.referrals]);

  // Auto-fill & reset client-specific overrides when client/lead changes
  useEffect(() => {
    if (!effectiveClient || reschedulingJob) return;
    setPendingLeadVehicle(null);
    if (selectedClient) {
      const vehs = state.vehicles.filter((v) => v.client_id === selectedClient.id);
      if (vehs.length > 0) {
        setVehicleId(vehs[0].id);
        setCategoryOverride(null);
        setShowCatOverride(false);
      } else {
        setVehicleId('');
        setShowCatOverride(true);
      }
    } else if (selectedLead) {
      setVehicleId('');
      setCategoryOverride(null);
      setShowCatOverride(true);
      const inferred = inferCategoryFromLeadNote(
        selectedLead.vehicle_note,
        state.vehicle_catalogue,
        state.settings,
      );
      setNewVehCat(inferred);
    }
    setLogPayMethod(effectiveClient.usual_payment_method || 'eft');
    setDurationOverride(null);
    setOverridePrice(null);
    setEditingOverride(false);
    const autoRef = Boolean(
      selectedClient?.referred_by &&
        !state.referrals.some(
          (r) =>
            r.referrer_client_id === selectedClient.referred_by &&
            r.referee_client_id === selectedClient.id &&
            (r.status === 'credited' || r.status === 'capped'),
        ),
    );
    setApplyReferral(autoRef);
    setUsePack(false);
    setApplySecondCar(false);
  }, [
    clientId,
    effectiveClient,
    reschedulingJob,
    selectedClient,
    selectedLead,
    state.referrals,
    state.settings,
    state.vehicle_catalogue,
    state.vehicles,
  ]);

  // Preset heavy soil from Dirt Forecast when client/vehicle changes
  useEffect(() => {
    if (!effectiveClient || reschedulingJob) return;
    const df = calculateVehicleDirtScore(selectedVehicle, effectiveClient, weather, todayISO);
    setHeavySoil(df.presetHeavySoil);
  }, [clientId, vehicleId, reschedulingJob, effectiveClient, selectedVehicle, todayISO, weather]);

  // Base duration before weather/dirt multipliers
  const baseExpectedDuration = useMemo(
    () =>
      getExpectedDurationMinutes(
        resolvedCategory,
        !helperPresent,
        state.settings,
        selectedVehicle ?? undefined,
      ),
    [helperPresent, resolvedCategory, selectedVehicle, state.settings],
  );

  // Selected hour forecast & Heat Duration Multiplier
  const selectedHourPoint = useMemo(() => {
    if (!weather || weather.hourly.length === 0) return null;
    const prefix = `${selectedDate}T${selectedTime.slice(0, 2)}`;
    return weather.hourly.find((h) => h.time.startsWith(prefix)) ?? null;
  }, [selectedDate, selectedTime, weather]);

  const selectedHourEval = useMemo(() => {
    if (!selectedHourPoint) return null;
    return evaluateHourWeather(selectedHourPoint, state.settings, [], resolvedCategory);
  }, [resolvedCategory, selectedHourPoint, state.settings]);

  const heatMultiplierInfo = useMemo(
    () =>
      getHeatDurationMultiplier(
        selectedHourPoint?.apparent_temperature,
        state.settings,
        state.jobs,
      ),
    [selectedHourPoint?.apparent_temperature, state.jobs, state.settings],
  );

  const predictedDuration = useMemo(() => {
    if (durationOverride !== null) return durationOverride;
    let mins = baseExpectedDuration;
    if (mode === 'book' && heatMultiplierInfo.multiplier > 1) {
      mins = mins * heatMultiplierInfo.multiplier;
    }
    if (dirtForecast.presetHeavySoil && heavySoil) {
      mins = mins * (1 + dirtForecast.durationBonusPct / 100);
    }
    return Math.max(15, Math.round(mins / 5) * 5);
  }, [
    baseExpectedDuration,
    dirtForecast.durationBonusPct,
    dirtForecast.presetHeavySoil,
    durationOverride,
    heatMultiplierInfo.multiplier,
    heavySoil,
    mode,
  ]);

  // Smart time suggestions powered by Best-Time Finder
  const smartSuggestions = useMemo(() => {
    if (mode === 'log') {
      return [
        {
          key: 'log_morning',
          label: 'This morning',
          reason: '08:30 today',
          date: todayISO,
          time: '08:30',
        },
        {
          key: 'log_yesterday',
          label: 'Yesterday',
          reason: '09:00 yesterday',
          date: addDaysToISO(todayISO, -1),
          time: '09:00',
        },
      ];
    }

    const best = findBestTimes({
      client: effectiveClient,
      category: resolvedCategory,
      durationMinutes: baseExpectedDuration,
      weather,
      jobs: state.jobs,
      clients: state.clients,
      estateMap: state.estate_map,
      streets: state.streets,
      settings: state.settings,
      daysAhead: 7,
    });

    return best.map((slot, idx) => ({
      key: `slot_${idx}`,
      label: slot.label,
      reason: slot.reason,
      date: slot.dateISO,
      time: slot.time,
    }));
  }, [
    baseExpectedDuration,
    effectiveClient,
    mode,
    resolvedCategory,
    state.clients,
    state.estate_map,
    state.jobs,
    state.settings,
    state.streets,
    todayISO,
    weather,
  ]);

  // Preselect first smart suggestion when client selected
  useEffect(() => {
    if (!open || reschedulingJob || showWheelWhen) return;
    if (smartSuggestions[0]) {
      setSelectedWhenChip(smartSuggestions[0].key);
      setSelectedDate(smartSuggestions[0].date);
      setSelectedTime(smartSuggestions[0].time);
    }
  }, [clientId, mode, open, reschedulingJob, showWheelWhen, smartSuggestions]);

  // Heat-smart nudge if current selection is Careful or Avoid
  const heatNudge = useMemo(() => {
    if (mode !== 'book' && !reschedulingJob) return null;
    return getHeatSmartNudge({
      chosenDate: selectedDate,
      chosenTime: selectedTime,
      category: resolvedCategory,
      weather,
      settings: state.settings,
    });
  }, [mode, reschedulingJob, resolvedCategory, selectedDate, selectedTime, state.settings, weather]);

  // Nearby bookings on the chosen day
  const nearbyBookings = useMemo(() => {
    if (!effectiveClient || mode !== 'book') return [];
    const dayJobs = state.jobs
      .filter(
        (j) =>
          j.scheduled_start.startsWith(selectedDate) &&
          j.status !== 'cancelled' &&
          j.status !== 'rained_off' &&
          j.status !== 'no_show' &&
          j.client_id !== effectiveClient.id,
      )
      .sort((a, b) => a.scheduled_start.localeCompare(b.scheduled_start));

    const results: {
      jobId: string;
      clientName: string;
      street: string;
      time: string;
      endTime: string;
      walkMinutes: number;
      source: string;
      beforeTime: string;
      afterTime: string;
    }[] = [];

    for (const dj of dayJobs) {
      const other = state.clients.find((c) => c.id === dj.client_id);
      if (!other) continue;
      const { nearby, distance } = isClientNearby(
        effectiveClient,
        other,
        state.estate_map,
        state.streets,
        state.settings,
      );
      if (!nearby) continue;
      const start = dj.scheduled_start.slice(11, 16);
      const endTime = addMinutesToHHMM(
        start,
        dj.duration_minutes + state.settings.setup_minutes + state.settings.pack_down_minutes,
      );
      const afterTime = addMinutesToHHMM(endTime, state.settings.travel_buffer_minutes);
      const beforeOffset =
        predictedDuration +
        state.settings.setup_minutes +
        state.settings.pack_down_minutes +
        state.settings.travel_buffer_minutes;
      const [sh, sm] = start.split(':').map(Number);
      const beforeMinsTotal = Math.max(7 * 60, (sh || 8) * 60 + (sm || 0) - beforeOffset);
      const beforeTime = `${String(Math.floor(beforeMinsTotal / 60)).padStart(2, '0')}:${String(
        Math.round((beforeMinsTotal % 60) / 5) * 5 % 60,
      ).padStart(2, '0')}`;

      results.push({
        jobId: dj.id,
        clientName: other.preferred_name,
        street: other.street,
        time: start,
        endTime,
        walkMinutes: distance.walkMinutes,
        source: distance.source,
        beforeTime,
        afterTime,
      });
    }
    return results;
  }, [
    effectiveClient,
    mode,
    predictedDuration,
    selectedDate,
    state.clients,
    state.estate_map,
    state.jobs,
    state.settings,
    state.streets,
  ]);

  const scheduledStartISO = `${selectedDate}T${selectedTime}`;

  const pricing = useMemo(
    () =>
      calculateJobPricing({
        category: resolvedCategory,
        jobDateISO: scheduledStartISO,
        client: effectiveClient,
        existingClientJobs: state.jobs,
        priceCards: state.price_cards,
        priceRules: state.price_rules,
        settings: state.settings,
        caravanLengthBand: selectedVehicle?.caravan_length_band,
        heavySoil,
        applyReferralCredit: applyReferral,
        sameVisitDiscount: applySecondCar ? state.settings.second_car_same_visit_discount : 0,
        useWashPack: Boolean(usePack && activePack),
        priceOverride: overridePrice,
      }),
    [
      activePack,
      applyReferral,
      applySecondCar,
      effectiveClient,
      heavySoil,
      overridePrice,
      resolvedCategory,
      scheduledStartISO,
      selectedVehicle?.caravan_length_band,
      state.jobs,
      state.price_cards,
      state.price_rules,
      state.settings,
      usePack,
    ],
  );

  const expectedHourly = useMemo(
    () => calculateHourlyRate(pricing.finalPrice, predictedDuration),
    [predictedDuration, pricing.finalPrice],
  );

  const hourlyColor =
    expectedHourly >= state.settings.hourly_floor
      ? 'text-[#34C759]'
      : expectedHourly >= state.settings.hourly_floor * 0.8
      ? 'text-[#FF9500]'
      : 'text-[#FF3B30]';

  const unlinkedLeads = useMemo(
    () =>
      state.leads.filter(
        (l) =>
          !l.linked_client_id &&
          !l.is_existing_client &&
          !l.opted_out &&
          !l.do_not_contact &&
          l.stage !== 'opted_out' &&
          l.stage !== 'client',
      ),
    [state.leads],
  );

  const { clientOptions, filterTabs } = useMemo(() => {
    const existingClientOpts: SearchSelectOption[] = [];
    const leadClientOpts: SearchSelectOption[] = [];

    for (const c of state.clients) {
      const veh = state.vehicles.find((v) => v.client_id === c.id);
      const isLeadClient = c.status === 'lead';
      const opt: SearchSelectOption = {
        value: c.id,
        label: c.full_name,
        subtitle: `${c.street}${c.stand_number ? ` #${c.stand_number}` : ''}${
          veh ? ` · ${veh.make} ${veh.model}` : ''
        }`,
        group: isLeadClient ? 'leads' : 'clients',
        ...(isLeadClient ? { badge: 'Lead', badgeTone: 'orange' as const } : {}),
      };
      if (isLeadClient) leadClientOpts.push(opt);
      else existingClientOpts.push(opt);
    }

    const growthLeadOpts: SearchSelectOption[] = unlinkedLeads.map((l) => {
      const details = [
        `${l.street}${l.stand_number ? ` #${l.stand_number}` : ''}`,
        l.vehicle_note || null,
      ]
        .filter(Boolean)
        .join(' · ');
      return {
        value: `lead:${l.id}`,
        label: l.name,
        subtitle: details || 'Growth lead',
        badge: 'Lead',
        badgeTone: 'orange',
        group: 'leads',
      };
    });

    const totalLeadsCount = leadClientOpts.length + growthLeadOpts.length;
    const tabs =
      totalLeadsCount > 0
        ? [
            { key: 'all', label: 'All' },
            { key: 'clients', label: `Clients (${existingClientOpts.length})` },
            { key: 'leads', label: `Leads (${totalLeadsCount})` },
          ]
        : undefined;

    return {
      clientOptions: [...existingClientOpts, ...leadClientOpts, ...growthLeadOpts],
      filterTabs: tabs,
    };
  }, [state.clients, state.vehicles, unlinkedLeads]);

  const handleSaveQuickVehicle = () => {
    if (!effectiveClient || !newVehMake.trim() || !newVehModel.trim()) return;
    if (selectedClient) {
      const added = addVehicleToClient(selectedClient.id, {
        make: newVehMake.trim(),
        model: newVehModel.trim(),
        category: newVehCat,
        colour: 'White',
        typical_dirt: 2,
        photo: null,
        learned_duo_minutes: null,
        learned_solo_minutes: null,
      });
      setVehicleId(added.id);
    } else if (selectedLead) {
      setPendingLeadVehicle({
        make: newVehMake.trim(),
        model: newVehModel.trim(),
        category: newVehCat,
      });
      setVehicleId('pending_lead_veh');
    }
    setCategoryOverride(null);
    setAddingVehicle(false);
    setNewVehMake('');
    setNewVehModel('');
  };

  const handlePrimarySubmit = () => {
    if (reschedulingJob) {
      rescheduleJob(reschedulingJob.id, scheduledStartISO);
      onClose();
      return;
    }

    if (!effectiveClient) return;
    const combinedNotes = [...selectedNoteChips, extraNote.trim()].filter(Boolean).join(' · ');
    const isLeadBooking = effectiveClient.status === 'lead';

    const currentHourWeather =
      weather?.hourly.find((h) => h.time.startsWith(`${todayISO}T`)) ?? weather?.hourly[0] ?? null;

    if (mode === 'log') {
      createJob(
        {
          client_id: selectedClient?.id ?? '',
          lead_id: selectedLead?.id ?? null,
          lead_vehicle: selectedLead ? pendingLeadVehicle : null,
          vehicle_id: selectedClient ? selectedVehicle?.id ?? '' : '',
          scheduled_start: scheduledStartISO,
          category: resolvedCategory,
          duration_minutes: predictedDuration,
          heavy_soil: heavySoil,
          helper_present: helperPresent,
          apply_referral_credit: applyReferral,
          same_visit_discount: applySecondCar ? state.settings.second_car_same_visit_discount : 0,
          use_pack_id: usePack && activePack ? activePack.id : null,
          stamp_reward_note: isTenthStampWash ? state.settings.stamp_10_reward : null,
          price_override: overridePrice,
          price_override_reason: overridePrice !== null ? overrideReason : null,
          notes: combinedNotes,
          already_done: true,
          paid: logPaid,
          payment_method: logPayMethod,
          payment_reference: logPayRef.trim() || undefined,
          weather_snapshot: buildWeatherSnapshot(currentHourWeather),
        },
        isLeadBooking
          ? `Logged wash · ${effectiveClient.preferred_name} moved to Clients`
          : `Logged wash for ${effectiveClient.preferred_name}`,
      );
      triggerHaptic('success');
      onClose();
      return;
    }

    const friendlyWhen = `${formatFriendlyDate(selectedDate)} ${selectedTime}`;
    createJob(
      {
        client_id: selectedClient?.id ?? '',
        lead_id: selectedLead?.id ?? null,
        lead_vehicle: selectedLead ? pendingLeadVehicle : null,
        vehicle_id: selectedClient ? selectedVehicle?.id ?? '' : '',
        scheduled_start: scheduledStartISO,
        category: resolvedCategory,
        duration_minutes: predictedDuration,
        heavy_soil: heavySoil,
        helper_present: helperPresent,
        apply_referral_credit: applyReferral,
        same_visit_discount: applySecondCar ? state.settings.second_car_same_visit_discount : 0,
        use_pack_id: usePack && activePack ? activePack.id : null,
        stamp_reward_note: isTenthStampWash ? state.settings.stamp_10_reward : null,
        price_override: overridePrice,
        price_override_reason: overridePrice !== null ? overrideReason : null,
        notes: combinedNotes,
      },
      `Booked for ${friendlyWhen}`,
    );
    triggerHaptic('success');
    onClose();
  };

  if (reschedulingJob) {
    return (
      <BottomSheet
        open={open}
        onClose={onClose}
        title="Reschedule wash"
        height="medium"
        footer={
          <Button variant="primary" fullWidth onClick={handlePrimarySubmit}>
            Save new time
          </Button>
        }
      >
        <div className="space-y-4">
          {smartSuggestions.length > 0 && (
            <div className="space-y-1.5">
              <div className="text-[13px] font-medium text-[var(--text-secondary)]">
                Best weather slots
              </div>
              <div className="flex flex-wrap gap-2">
                {smartSuggestions.map((sug) => {
                  const active = selectedDate === sug.date && selectedTime === sug.time;
                  return (
                    <button
                      key={sug.key}
                      type="button"
                      onClick={() => {
                        setSelectedDate(sug.date);
                        setSelectedTime(sug.time);
                      }}
                      className={`px-3 py-1.5 rounded-[10px] text-left ${
                        active
                          ? 'bg-[#007AFF] text-white'
                          : 'bg-[var(--bg-secondary)] text-[var(--text-primary)]'
                      }`}
                    >
                      <div className="text-[14px] font-semibold">{sug.label}</div>
                      <div className={`text-[11px] ${active ? 'text-white/85' : 'text-[var(--text-secondary)]'}`}>
                        {sug.reason}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {heatNudge && (
            <div className="p-3 rounded-[12px] bg-[#FF9500]/12 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-[14px] text-[#C97000] dark:text-[#FF9F0A] font-medium">
                <Flame className="w-4 h-4 shrink-0" />
                <span>{heatNudge.reason}</span>
              </div>
              <Button
                variant="tinted"
                className="!h-[34px] !px-3 !text-[13px] shrink-0"
                onClick={() => {
                  setSelectedDate(heatNudge.betterDate);
                  setSelectedTime(heatNudge.betterTime);
                }}
              >
                Move
              </Button>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <DateWheelPicker label="Date" value={selectedDate} onChange={setSelectedDate} />
            <TimeWheelPicker label="Time" value={selectedTime} onChange={setSelectedTime} />
          </div>
        </div>
      </BottomSheet>
    );
  }

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title={mode === 'book' ? 'Book wash' : 'Log a wash'}
      height="large"
      footer={
        <Button
          variant="primary"
          fullWidth
          disabled={!effectiveClient}
          onClick={handlePrimarySubmit}
        >
          {mode === 'book' ? 'Book wash' : 'Save wash'}
        </Button>
      }
    >
      <div className="space-y-5">
        <SegmentedControl
          value={mode}
          onChange={setMode}
          options={[
            { value: 'book', label: 'Book wash' },
            { value: 'log', label: 'Log a wash I did' },
          ]}
        />

        {/* 1. Client or Lead */}
        <div className="space-y-2">
          <SearchableSelect
            label="Client or lead"
            placeholder="Choose client or lead"
            options={clientOptions}
            filterTabs={filterTabs}
            value={clientId}
            recents={state.recent_client_ids}
            onChange={(id) => {
              setClientId(id);
              setCategoryOverride(null);
            }}
          />
          {!clientId && state.clients.length === 0 && unlinkedLeads.length === 0 && (
            <p className="text-[13px] text-[var(--text-secondary)] px-1">
              Add a client or lead first, or enable sample data in More → Data.
            </p>
          )}
          {effectiveClient?.status === 'lead' && (
            <div className="px-3.5 py-2.5 rounded-[12px] bg-[#FF9500]/12 text-[13px] text-[#C97000] dark:text-[#FF9F0A]">
              {mode === 'book'
                ? 'Lead — booking stays in Schedule and moves them to Clients once the wash is completed.'
                : 'Lead — saving this completed wash will move them to your Clients tab.'}
            </div>
          )}
        </div>

        {effectiveClient && (
          <>
            {/* 2. Vehicle */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[14px] font-medium text-[var(--text-secondary)]">
                  Vehicle
                </span>
                <button
                  type="button"
                  onClick={() => setAddingVehicle((v) => !v)}
                  className="text-[14px] font-medium text-[#007AFF]"
                >
                  {addingVehicle ? 'Cancel' : 'Add vehicle'}
                </button>
              </div>
              {selectedLead?.vehicle_note && !pendingLeadVehicle && !addingVehicle && (
                <p className="text-[13px] text-[var(--text-secondary)]">
                  Lead note: {selectedLead.vehicle_note}
                </p>
              )}

              {addingVehicle ? (
                <div className="p-3 rounded-[14px] bg-[var(--bg-secondary)] space-y-2.5">
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="text"
                      value={newVehMake}
                      onChange={(e) => setNewVehMake(e.target.value)}
                      placeholder="Make"
                      className="h-[42px] px-3 rounded-[10px] bg-[var(--bg-surface)] text-[15px]"
                    />
                    <input
                      type="text"
                      value={newVehModel}
                      onChange={(e) => setNewVehModel(e.target.value)}
                      placeholder="Model"
                      className="h-[42px] px-3 rounded-[10px] bg-[var(--bg-surface)] text-[15px]"
                    />
                  </div>
                  <SelectableChips
                    options={CATEGORY_ORDER.map((c) => ({ value: c, label: CATEGORY_LABELS[c] }))}
                    value={newVehCat}
                    onChange={setNewVehCat}
                  />
                  <Button variant="tinted" fullWidth onClick={handleSaveQuickVehicle}>
                    Save vehicle
                  </Button>
                </div>
              ) : (
                <>
                  {clientVehicles.length > 0 && (
                    <SelectableChips
                      options={clientVehicles.map((v) => ({
                        value: v.id,
                        label: `${v.make} ${v.model}`,
                        sublabel: CATEGORY_LABELS[resolveVehicleCategory(v.category, state.settings)],
                      }))}
                      value={selectedVehicle?.id ?? ''}
                      onChange={(id) => {
                        setVehicleId(id);
                        setCategoryOverride(null);
                      }}
                    />
                  )}

                  <button
                    type="button"
                    onClick={() => setShowCatOverride((v) => !v)}
                    className="text-[13px] text-[var(--text-secondary)] hover:text-[#007AFF] px-0.5"
                  >
                    Category: <strong className="text-[var(--text-primary)]">{CATEGORY_LABELS[resolvedCategory]}</strong> (tap to override)
                  </button>

                  {showCatOverride && (
                    <SelectableChips
                      options={CATEGORY_ORDER.map((c) => ({
                        value: c,
                        label: CATEGORY_LABELS[c],
                      }))}
                      value={resolvedCategory}
                      onChange={(c) => setCategoryOverride(c)}
                    />
                  )}
                </>
              )}
            </div>

            {/* 3. When (Best-Time Finder chips + wheels + Heat-smart nudge + Nearby bookings) */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-[14px] font-medium text-[var(--text-secondary)]">When</span>
                {selectedHourEval && mode === 'book' && (
                  <span
                    className={`text-[12px] font-medium tabular-nums ${
                      selectedHourEval.verdict === 'avoid'
                        ? 'text-[#FF3B30]'
                        : selectedHourEval.verdict === 'careful'
                        ? 'text-[#FF9500]'
                        : 'text-[#34C759]'
                    }`}
                  >
                    {selectedHourEval.feelsLike}° feels like ·{' '}
                    {selectedHourEval.verdict === 'good'
                      ? 'Good'
                      : selectedHourEval.verdict === 'careful'
                      ? 'Careful'
                      : 'Avoid'}
                  </span>
                )}
              </div>

              <div className="flex flex-wrap gap-2">
                {smartSuggestions.map((sug) => {
                  const active = selectedWhenChip === sug.key && !showWheelWhen;
                  return (
                    <button
                      key={sug.key}
                      type="button"
                      onClick={() => {
                        triggerHaptic('light');
                        setSelectedWhenChip(sug.key);
                        setSelectedDate(sug.date);
                        setSelectedTime(sug.time);
                        setShowWheelWhen(false);
                      }}
                      className={`min-h-[48px] px-3.5 py-2 rounded-[12px] text-left transition-colors ${
                        active
                          ? 'bg-[#007AFF] text-white'
                          : 'bg-[var(--bg-secondary)] text-[var(--text-primary)]'
                      }`}
                    >
                      <div className="text-[15px] font-semibold leading-[19px]">{sug.label}</div>
                      <div
                        className={`text-[12px] leading-[16px] ${
                          active ? 'text-white/85' : 'text-[var(--text-secondary)]'
                        }`}
                      >
                        {sug.reason}
                      </div>
                    </button>
                  );
                })}

                <button
                  type="button"
                  onClick={() => {
                    triggerHaptic('light');
                    setSelectedWhenChip('pick');
                    setShowWheelWhen((v) => !v);
                  }}
                  className={`min-h-[48px] px-3.5 py-2 rounded-[12px] text-left transition-colors ${
                    showWheelWhen
                      ? 'bg-[#007AFF] text-white'
                      : 'bg-[var(--bg-secondary)] text-[var(--text-primary)]'
                  }`}
                >
                  <div className="text-[15px] font-semibold leading-[19px]">Pick a time</div>
                  <div
                    className={`text-[12px] leading-[16px] ${
                      showWheelWhen ? 'text-white/85' : 'text-[var(--text-secondary)]'
                    }`}
                  >
                    {formatFriendlyDate(selectedDate)} {selectedTime}
                  </div>
                </button>
              </div>

              {showWheelWhen && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                  <DateWheelPicker
                    label="Date"
                    value={selectedDate}
                    onChange={setSelectedDate}
                    daysBack={mode === 'log' ? 14 : 0}
                  />
                  <TimeWheelPicker
                    label="Time (5 min)"
                    value={selectedTime}
                    onChange={setSelectedTime}
                  />
                </div>
              )}

              {/* Heat-smart nudge */}
              {heatNudge && (
                <div className="p-3 rounded-[12px] bg-[#FF9500]/12 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2 text-[14px] text-[#C97000] dark:text-[#FF9F0A] font-medium">
                    <Flame className="w-4 h-4 shrink-0" />
                    <span>{heatNudge.reason}</span>
                  </div>
                  <Button
                    variant="tinted"
                    className="!h-[34px] !px-3 !text-[13px] shrink-0"
                    onClick={() => {
                      triggerHaptic('light');
                      setSelectedDate(heatNudge.betterDate);
                      setSelectedTime(heatNudge.betterTime);
                      setShowWheelWhen(true);
                      setSelectedWhenChip('pick');
                    }}
                  >
                    Move
                  </Button>
                </div>
              )}

              {/* Nearby bookings panel */}
              {nearbyBookings.length > 0 && (
                <div className="p-3 rounded-[12px] bg-[#007AFF]/8 space-y-2">
                  <div className="text-[13px] font-medium text-[#007AFF] inline-flex items-center gap-1.5">
                    <MapPin className="w-3.5 h-3.5" />
                    <span>Nearby on {formatFriendlyDate(selectedDate)}</span>
                  </div>
                  {nearbyBookings.map((nb) => (
                    <div
                      key={nb.jobId}
                      className="flex flex-wrap items-center justify-between gap-2 text-[13px]"
                    >
                      <span className="text-[var(--text-primary)]">
                        <strong>{nb.clientName}</strong> at {nb.time} ({nb.walkMinutes} min walk · {nb.source})
                      </span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedTime(nb.beforeTime);
                            setShowWheelWhen(true);
                            setSelectedWhenChip('pick');
                          }}
                          className="px-2.5 py-1 rounded-[8px] bg-[var(--bg-surface)] text-[#007AFF] font-medium"
                        >
                          Before ({nb.beforeTime})
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedTime(nb.afterTime);
                            setShowWheelWhen(true);
                            setSelectedWhenChip('pick');
                          }}
                          className="px-2.5 py-1 rounded-[8px] bg-[var(--bg-surface)] text-[#007AFF] font-medium"
                        >
                          After ({nb.afterTime})
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* 4. Options + Dirt Forecast */}
            <div className="rounded-[14px] bg-[var(--bg-surface)] hairline-all divide-y-[0.5px] divide-[var(--separator)] overflow-hidden">
              <div className="px-4 py-3 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-[16px] text-[var(--text-primary)]">
                    Heavy soil {!isStaff ? '(+R50)' : ''}
                  </div>
                  <div
                    className={`text-[13px] ${
                      dirtForecast.presetHeavySoil ? 'text-[#FF9500]' : 'text-[var(--text-secondary)]'
                    }`}
                  >
                    {dirtForecast.reason}
                  </div>
                </div>
                <Switch checked={heavySoil} onChange={setHeavySoil} label="Heavy soil" />
              </div>

              <div className="px-4 py-3 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-[16px] text-[var(--text-primary)]">Helper coming</div>
                  <div className="text-[13px] text-[var(--text-secondary)]">
                    {helperPresent ? 'Duo timing applied' : 'Solo timing applied'}
                  </div>
                </div>
                <Switch
                  checked={helperPresent}
                  onChange={(v) => {
                    setHelperPresent(v);
                    setDurationOverride(null);
                  }}
                  label="Helper coming"
                />
              </div>

              {!isStaff && (
                <div className="px-4 py-3 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-[16px] text-[var(--text-primary)]">Referral credit</div>
                    <div className="text-[13px] text-[var(--text-secondary)]">
                      {hasPendingReferralFirstWash
                        ? `New referral: R${state.settings.referral_credit_amount} off + R${state.settings.referral_credit_amount} credit to referrer`
                        : (effectiveClient.credit_balance ?? 0) > 0
                        ? `${formatZAR(effectiveClient.credit_balance ?? 0)} credit available (50% cap)`
                        : `Up to R${state.settings.referral_credit_amount} off (50% cap)`}
                    </div>
                  </div>
                  <Switch
                    checked={applyReferral}
                    onChange={setApplyReferral}
                    label="Referral credit"
                  />
                </div>
              )}

              {!isStaff && activePack && (
                <div className="px-4 py-3 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-[16px] text-[var(--text-primary)]">Use 5-wash pack</div>
                    <div className="text-[13px] text-[#007AFF]">
                      {activePack.remaining_washes} prepaid {activePack.remaining_washes === 1 ? 'wash' : 'washes'} remaining
                    </div>
                  </div>
                  <Switch
                    checked={usePack}
                    onChange={setUsePack}
                    label="Use 5-wash pack"
                  />
                </div>
              )}

              {!isStaff && hasSameVisitCar && (
                <div className="px-4 py-3 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <div className="text-[16px] text-[var(--text-primary)]">
                      Second-car same-visit (-{formatZAR(state.settings.second_car_same_visit_discount)})
                    </div>
                    <div className="text-[13px] text-[var(--text-secondary)]">
                      Same stand booked on {formatFriendlyDate(selectedDate)}
                    </div>
                  </div>
                  <Switch
                    checked={applySecondCar}
                    onChange={setApplySecondCar}
                    label="Second-car same-visit discount"
                  />
                </div>
              )}
            </div>

            {isTenthStampWash && !isStaff && (
              <div className="px-4 py-3 rounded-[14px] bg-[#34C759]/12 text-[14px] text-[#248A3D] dark:text-[#34C759]">
                10th wash milestone — stamp card complete! Free reward: {state.settings.stamp_10_reward}
              </div>
            )}

            {/* 5. Price (hidden in Staff view) & 6. Duration (with heat/dirt multiplier) */}
            <div className="rounded-[14px] bg-[var(--bg-surface)] hairline-all divide-y-[0.5px] divide-[var(--separator)] overflow-hidden">
              {!isStaff && (
                <>
                  <button
                    type="button"
                    onClick={() => setShowBreakdown((v) => !v)}
                    className="w-full px-4 py-3 flex items-center justify-between text-left"
                  >
                    <div>
                      <div className="text-[16px] text-[var(--text-primary)]">Price</div>
                      <div className="text-[13px] text-[var(--text-secondary)]">
                        {pricing.cardLabel}
                        {pricing.firstWashDiscount > 0 ? ' · First-wash applied' : ''}
                        {overridePrice !== null ? ` · Override (${overrideReason})` : ''}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-[19px] font-semibold tabular-nums text-[var(--text-primary)]">
                        {formatZAR(pricing.finalPrice)}
                      </span>
                      {showBreakdown ? (
                        <ChevronUp className="w-4 h-4 text-[var(--text-tertiary)]" />
                      ) : (
                        <ChevronDown className="w-4 h-4 text-[var(--text-tertiary)]" />
                      )}
                    </div>
                  </button>

                  {showBreakdown && (
                    <div className="px-4 py-3 bg-[var(--bg-secondary)]/50 space-y-2.5">
                      {pricing.lineItems.map((item, idx) => (
                        <div key={idx} className="flex items-center justify-between text-[14px]">
                          <div>
                            <span className="text-[var(--text-primary)]">{item.label}</span>
                            {item.reason && (
                              <span className="ml-1.5 text-[12px] text-[var(--text-secondary)]">
                                · {item.reason}
                              </span>
                            )}
                          </div>
                          <span
                            className={`tabular-nums font-medium ${
                              item.amount < 0 ? 'text-[#34C759]' : 'text-[var(--text-primary)]'
                            }`}
                          >
                            {item.amount < 0
                              ? `-${formatZAR(Math.abs(item.amount))}`
                              : formatZAR(item.amount)}
                          </span>
                        </div>
                      ))}

                      <div className="pt-2 hairline-t flex items-center justify-between">
                        <button
                          type="button"
                          onClick={() => {
                            if (editingOverride) {
                              setEditingOverride(false);
                              setOverridePrice(null);
                            } else {
                              setEditingOverride(true);
                              setOverridePrice(pricing.calculatedTotal);
                            }
                          }}
                          className="text-[14px] font-medium text-[#007AFF]"
                        >
                          {editingOverride ? 'Clear override' : 'Override price'}
                        </button>
                      </div>

                      {editingOverride && overridePrice !== null && (
                        <div className="space-y-2 pt-1">
                          <MoneyInput
                            label="Custom price"
                            value={overridePrice}
                            onChange={setOverridePrice}
                          />
                          <SelectableChips
                            options={OVERRIDE_REASONS.map((r) => ({ value: r, label: r }))}
                            value={overrideReason}
                            onChange={setOverrideReason}
                          />
                        </div>
                      )}
                    </div>
                  )}
                </>
              )}

              {/* Duration */}
              <button
                type="button"
                onClick={() => setShowDurationWheel((v) => !v)}
                className="w-full px-4 py-3 flex items-center justify-between text-left"
              >
                <div>
                  <div className="text-[16px] text-[var(--text-primary)]">Duration</div>
                  <div className="text-[13px] text-[var(--text-secondary)]">
                    {helperPresent ? 'With helper' : 'Solo'}
                    {mode === 'book' && heatMultiplierInfo.reason
                      ? ` · ${heatMultiplierInfo.reason}`
                      : ''}
                    {dirtForecast.presetHeavySoil && heavySoil ? ' · +15% soil' : ''}
                    {' · tap to adjust'}
                  </div>
                </div>
                <span className="text-[16px] font-semibold tabular-nums text-[#007AFF]">
                  {formatMinutes(predictedDuration)}
                </span>
              </button>

              {showDurationWheel && (
                <div className="p-3 bg-[var(--bg-secondary)]/50">
                  <DurationWheelPicker
                    value={predictedDuration}
                    onChange={(m) => setDurationOverride(m)}
                  />
                </div>
              )}

              {/* Expected Pay (hidden in Staff view) */}
              {!isStaff && (
                <div className="px-4 py-3 flex items-center justify-between">
                  <div className="flex items-center gap-1.5">
                    <span className="text-[16px] text-[var(--text-primary)]">Expected pay</span>
                    <Info className="w-3.5 h-3.5 text-[var(--text-tertiary)]" />
                  </div>
                  <div className="text-right">
                    <span className={`text-[17px] font-semibold tabular-nums ${hourlyColor}`}>
                      {formatZAR(expectedHourly)}/h
                    </span>
                    <div className="text-[12px] text-[var(--text-secondary)] tabular-nums">
                      Floor {formatZAR(state.settings.hourly_floor)}/h
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Log mode payment */}
            {mode === 'log' && !isStaff && (
              <div className="rounded-[14px] bg-[var(--bg-surface)] hairline-all p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-[16px] text-[var(--text-primary)]">Paid</span>
                  <Switch checked={logPaid} onChange={setLogPaid} label="Paid" />
                </div>
                {logPaid && (
                  <>
                    <SelectableChips
                      options={[
                        { value: 'eft', label: 'EFT' },
                        { value: 'cash', label: 'Cash' },
                        { value: 'other', label: 'Other' },
                      ]}
                      value={logPayMethod}
                      onChange={setLogPayMethod}
                    />
                    <input
                      type="text"
                      value={logPayRef}
                      onChange={(e) => setLogPayRef(e.target.value)}
                      placeholder="Reference (optional)"
                      className="w-full h-[40px] px-3 rounded-[10px] bg-[var(--bg-secondary)] text-[14px] text-[var(--text-primary)] placeholder:text-[var(--text-tertiary)]"
                    />
                  </>
                )}
              </div>
            )}

            {/* Notes */}
            <div className="space-y-2">
              <div className="text-[14px] font-medium text-[var(--text-secondary)]">Notes</div>
              <SelectableChips
                mode="multi"
                options={NOTE_CHIPS.map((n) => ({ value: n, label: n }))}
                value={selectedNoteChips}
                onChange={setSelectedNoteChips}
              />
              <input
                type="text"
                value={extraNote}
                onChange={(e) => setExtraNote(e.target.value)}
                placeholder="Optional note"
                className="w-full h-[44px] px-3.5 rounded-[12px] bg-[var(--bg-secondary)] text-[15px] text-[var(--text-primary)] placeholder:text-[var(--text-tertiary)]"
              />
            </div>
          </>
        )}
      </div>
    </BottomSheet>
  );
};
