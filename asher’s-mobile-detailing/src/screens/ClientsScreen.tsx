import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Award,
  CalendarCheck,
  CalendarPlus,
  Car,
  Check,
  CheckCircle2,
  Copy,
  Download,
  FileText,
  Gift,
  HeartHandshake,
  Link2,
  MapPin,
  MessageCircle,
  Navigation,
  Package,
  PauseCircle,
  Phone,
  PlayCircle,
  Plus,
  Printer,
  Quote,
  Search,
  Sparkles,
  Star,
  Ticket,
  Trash2,
  UserPlus,
  Users,
} from 'lucide-react';
import { EstateMapCanvas } from '../components/EstateMapCanvas';
import { ReceiptSheet } from '../components/ReceiptSheet';
import { VoucherCardSheet } from '../components/VoucherCardSheet';
import { WhatsAppPreviewSheet } from '../components/WhatsAppPreviewSheet';
import {
  Avatar,
  BottomSheet,
  Button,
  EmptyState,
  InsetGroup,
  InsetRow,
  MoneyInput,
  PageHeader,
  PullToRefresh,
  SegmentedControl,
  SelectableChips,
  Stat,
  StatusBadge,
  Switch,
  TimeWheelPicker,
} from '../components/ui';
import type { StatusTone } from '../components/ui';
import { VEHICLE_COLOURS } from '../data/seed';
import { useApp } from '../store/AppContext';
import type {
  Client,
  ClientStatus,
  DayOfWeek,
  GiftVoucher,
  Job,
  StandingSlot,
  StandingSlotPauseReason,
  Testimonial,
  VehicleCategory,
} from '../types/domain';
import {
  DAY_LABELS,
  DAYS_ORDERED,
  formatFriendlyDate,
  formatMinutes,
  formatZAR,
  fuzzyScore,
  getTodayISO,
  parseMapCoordinates,
} from '../utils/format';
import { triggerHaptic } from '../utils/haptics';
import {
  CATEGORY_LABELS,
  CATEGORY_ORDER,
  getExpectedDurationMinutes,
  getPriceForCategory,
  resolveVehicleCategory,
} from '../utils/pricing';
import {
  canAskReferral,
  computeClientDueStatus,
  daysBetweenISO,
  detectDuplicateClients,
  evaluateChurnRisk,
  evaluateRelationshipHealth,
  fillMessageTemplate,
  findHouseholds,
  generateStandingSlotDates,
  getClientMilestones,
} from '../utils/retention';

import type { GrowthSubTab } from './GrowthScreen';

interface ClientsScreenProps {
  onOpenAddClient: () => void;
  onBookWashForClient: (clientId: string) => void;
  onLogWashForClient: (clientId: string) => void;
  onOpenGrowth?: (tab?: GrowthSubTab) => void;
}

type ClientViewTab = 'all' | 'due' | 'winback' | 'issues' | 'wall' | 'vouchers';
type SmartChip =
  | 'all'
  | 'regulars'
  | 'new'
  | 'due_week'
  | 'at_risk'
  | 'lapsed'
  | 'overdue_pay'
  | 'vip'
  | 'credits'
  | 'no_slot';
type SortOption = 'next_due' | 'last_wash' | 'ltv' | 'street';

const STATUS_META: Record<ClientStatus, { label: string; tone: StatusTone }> = {
  regular: { label: 'Regular', tone: 'green' },
  active: { label: 'Active', tone: 'blue' },
  new: { label: 'New', tone: 'blue' },
  lead: { label: 'Lead', tone: 'neutral' },
  at_risk: { label: 'At risk', tone: 'orange' },
  lapsed: { label: 'Lapsed', tone: 'red' },
};

const FACTOR_DOT_COLOR: Record<'good' | 'warn' | 'bad', string> = {
  good: 'bg-[#34C759]',
  warn: 'bg-[#FF9500]',
  bad: 'bg-[#FF3B30]',
};

export const ClientsScreen: React.FC<ClientsScreenProps> = ({
  onOpenAddClient,
  onBookWashForClient,
  onLogWashForClient,
  onOpenGrowth,
}) => {
  const {
    state,
    weather,
    estateMapImage,
    updateClient,
    mergeClients,
    deleteClientPermanently,
    addVehicleToClient,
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
    recordReferralAsk,
    markMilestoneSent,
    exportClientJSON,
    exportAllCSV,
    showToast,
  } = useApp();

  const todayISO = getTodayISO();
  const isStaff = state.settings.active_role === 'staff';
  const canSeePhones = !isStaff || state.settings.staff_can_see_phones;

  const [viewTab, setViewTab] = useState<ClientViewTab>('all');
  const [query, setQuery] = useState('');
  const [smartChip, setSmartChip] = useState<SmartChip>('all');
  const [sortBy, setSortBy] = useState<SortOption>('next_due');
  const [groupByStreet, setGroupByStreet] = useState(false);
  const [selectedClientId, setSelectedClientId] = useState<string | null>(null);

  // Profile / modals state
  const [showMapModal, setShowMapModal] = useState(false);
  const [mapLinkInput, setMapLinkInput] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [gpsExplainClient, setGpsExplainClient] = useState<Client | null>(null);
  const [receiptJob, setReceiptJob] = useState<Job | null>(null);
  const [voucherInput, setVoucherInput] = useState('');
  const [pauseMenuOpen, setPauseMenuOpen] = useState(false);
  const [editingNotes, setEditingNotes] = useState(false);
  const [tapDraft, setTapDraft] = useState('');
  const [notesDraft, setNotesDraft] = useState('');
  const [birthdayDraft, setBirthdayDraft] = useState('');

  // Add vehicle modal on profile
  const [addVehOpen, setAddVehOpen] = useState(false);
  const [vehMake, setVehMake] = useState('');
  const [vehModel, setVehModel] = useState('');
  const [vehCat, setVehCat] = useState<VehicleCategory>('small');
  const [vehColour, setVehColour] = useState('White');

  // Duplicate merge modal
  const [mergeSheetOpen, setMergeSheetOpen] = useState(false);

  // Testimonial add modal
  const [addQuoteOpen, setAddQuoteOpen] = useState(false);
  const [quoteClientId, setQuoteClientId] = useState('');
  const [quoteText, setQuoteText] = useState('');
  const [quoteScopes, setQuoteScopes] = useState<Testimonial['scope']>(['group']);
  const [quotePhotoOk, setQuotePhotoOk] = useState(false);

  // Voucher create & card modal
  const [createVoucherOpen, setCreateVoucherOpen] = useState(false);
  const [voucherRecipient, setVoucherRecipient] = useState('');
  const [voucherValue, setVoucherValue] = useState(250);
  const [previewVoucher, setPreviewVoucher] = useState<GiftVoucher | null>(null);

  // Manual issue/rating modal
  const [rateJobSheetOpen, setRateJobSheetOpen] = useState(false);
  const [rateJobId, setRateJobId] = useState('');
  const [rateScore, setRateScore] = useState(5);
  const [rateNote, setRateNote] = useState('');

  // Reusable WhatsApp preview modal
  const [waPreview, setWaPreview] = useState<{
    open: boolean;
    client: Client | null;
    templateKey: string;
    title: string;
    text: string;
    onSent?: () => void;
  }>({
    open: false,
    client: null,
    templateKey: 'rebook',
    title: 'Message preview',
    text: '',
  });

  const openWaDraft = (
    client: Client,
    templateKey: string,
    title: string,
    text: string,
    onSent?: () => void,
  ) => {
    if (client.do_not_contact) {
      showToast('Do not contact is enabled for this client');
      return;
    }
    setWaPreview({ open: true, client, templateKey, title, text, onSent });
  };

  const selectedClient = useMemo(
    () => state.clients.find((c) => c.id === selectedClientId) ?? null,
    [selectedClientId, state.clients],
  );

  const activeClients = useMemo(
    () => state.clients.filter((c) => c.status !== 'lead'),
    [state.clients],
  );

  // Compute due info, churn risk, VIP cutoff (top 20% LTV), unpaid job map
  const retentionData = useMemo(() => {
    const sortedByLtv = [...activeClients]
      .filter((c) => c.lifetime_value > 0)
      .sort((a, b) => b.lifetime_value - a.lifetime_value);
    const vipCount = Math.max(1, Math.ceil(sortedByLtv.length * 0.2));
    const vipIds = new Set(sortedByLtv.slice(0, vipCount).map((c) => c.id));

    const unpaidClientIds = new Set(
      state.jobs
        .filter((j) => j.status === 'done' && j.payment_status === 'unpaid')
        .map((j) => j.client_id),
    );

    const dueMap = new Map<string, ReturnType<typeof computeClientDueStatus>>();
    const churnMap = new Map<string, ReturnType<typeof evaluateChurnRisk>>();

    for (const c of activeClients) {
      const veh = state.vehicles.find((v) => v.client_id === c.id) ?? null;
      dueMap.set(
        c.id,
        computeClientDueStatus(c, veh, weather, state.jobs, state.settings, todayISO),
      );
      churnMap.set(c.id, evaluateChurnRisk(c, state.jobs, state.settings, todayISO));
    }

    return { vipIds, unpaidClientIds, dueMap, churnMap };
  }, [activeClients, state.jobs, state.settings, state.vehicles, todayISO, weather]);

  const dueList = useMemo(() => {
    return activeClients
      .map((c) => {
        const due = retentionData.dueMap.get(c.id)!;
        const veh = state.vehicles.find((v) => v.client_id === c.id) ?? null;
        return { client: c, due, vehicle: veh };
      })
      .filter(({ due }) => due.isDue || due.isOnceOffNudge)
      .sort((a, b) => b.due.rankScore - a.due.rankScore);
  }, [activeClients, retentionData.dueMap, state.vehicles]);

  const winBackList = useMemo(() => {
    return activeClients
      .map((c) => ({
        client: c,
        churn: retentionData.churnMap.get(c.id)!,
        vehicle: state.vehicles.find((v) => v.client_id === c.id) ?? null,
      }))
      .filter(({ churn }) => churn.isLapsed || churn.atRisk)
      .sort((a, b) => {
        if (a.churn.isLapsed !== b.churn.isLapsed) return a.churn.isLapsed ? -1 : 1;
        return (a.client.last_wash_date ?? '').localeCompare(b.client.last_wash_date ?? '');
      });
  }, [activeClients, retentionData.churnMap, state.vehicles]);

  const openIssues = useMemo(
    () =>
      [...state.issues].sort((a, b) => {
        if (a.status !== b.status) return a.status === 'open' ? -1 : 1;
        return a.follow_up_date.localeCompare(b.follow_up_date);
      }),
    [state.issues],
  );

  const duplicatePairs = useMemo(
    () => detectDuplicateClients(activeClients),
    [activeClients],
  );

  const households = useMemo(
    () => findHouseholds(activeClients, state.vehicles),
    [activeClients, state.vehicles],
  );

  const filteredClients = useMemo(() => {
    const q = query.trim();
    return activeClients
      .filter((c) => {
        const due = retentionData.dueMap.get(c.id);
        const churn = retentionData.churnMap.get(c.id);
        const joinedDays = c.joined_date ? daysBetweenISO(c.joined_date, todayISO) : 999;

        switch (smartChip) {
          case 'regulars':
            return c.standing_slot !== 'none' || c.status === 'regular';
          case 'new':
            return joinedDays <= 30 || c.status === 'new';
          case 'due_week':
            return Boolean(due?.isDueThisWeek);
          case 'at_risk':
            return Boolean(churn?.atRisk && !churn.isLapsed);
          case 'lapsed':
            return Boolean(churn?.isLapsed);
          case 'overdue_pay':
            return retentionData.unpaidClientIds.has(c.id);
          case 'vip':
            return retentionData.vipIds.has(c.id);
          case 'credits':
            return (c.credit_balance ?? 0) > 0;
          case 'no_slot':
            return c.standing_slot === 'none' && c.status !== 'lead';
          case 'all':
          default:
            return true;
        }
      })
      .map((c) => {
        const clientVehicles = state.vehicles.filter((v) => v.client_id === c.id);
        const vehText = clientVehicles.map((v) => `${v.make} ${v.model} ${v.colour}`).join(' ');
        const searchable = `${c.full_name} ${c.preferred_name} ${c.street} ${c.stand_number} ${c.phone} ${vehText}`;
        return {
          client: c,
          score: q ? fuzzyScore(q, searchable) : 1,
        };
      })
      .filter((item) => item.score >= 0)
      .sort((a, b) => {
        if (q) return b.score - a.score;
        if (sortBy === 'ltv') return b.client.lifetime_value - a.client.lifetime_value;
        if (sortBy === 'last_wash') {
          return (b.client.last_wash_date ?? '').localeCompare(a.client.last_wash_date ?? '');
        }
        if (sortBy === 'street') {
          const stCmp = a.client.street.localeCompare(b.client.street);
          return stCmp !== 0 ? stCmp : a.client.full_name.localeCompare(b.client.full_name);
        }
        // next_due
        const da = retentionData.dueMap.get(a.client.id)?.nextDueDate ?? '9999-12-31';
        const db = retentionData.dueMap.get(b.client.id)?.nextDueDate ?? '9999-12-31';
        return da.localeCompare(db);
      })
      .map((item) => item.client);
  }, [
    activeClients,
    query,
    retentionData,
    smartChip,
    sortBy,
    state.vehicles,
    todayISO,
  ]);

  const groupedByStreet = useMemo(() => {
    const groups = new Map<string, Client[]>();
    for (const c of filteredClients) {
      const key = c.street || 'Unassigned street';
      const arr = groups.get(key) ?? [];
      arr.push(c);
      groups.set(key, arr);
    }
    return Array.from(groups.entries()).sort((a, b) => a[0].localeCompare(b[0]));
  }, [filteredClients]);

  const handleSaveGPS = (client: Client) => {
    setGpsExplainClient(null);
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      showToast('Location is unavailable in this browser');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const acc = Math.round(pos.coords.accuracy || 0);
        updateClient(client.id, {
          latitude: Number(pos.coords.latitude.toFixed(6)),
          longitude: Number(pos.coords.longitude.toFixed(6)),
          location_accuracy_m: acc,
          location_source: 'gps',
        });
        showToast(
          acc > 50
            ? `Saved (${acc} m) — step outside and try again for under 50 m`
            : `House location saved (${acc} m)`,
        );
      },
      () => {
        showToast('Allow location permission or paste a map link');
      },
      { enableHighAccuracy: true, timeout: 10000 },
    );
  };

  const handleParseLink = (client: Client) => {
    const coords = parseMapCoordinates(mapLinkInput);
    if (!coords) {
      showToast('Paste a Google Maps or Apple Maps link with coordinates');
      return;
    }
    updateClient(client.id, {
      latitude: Number(coords.lat.toFixed(6)),
      longitude: Number(coords.lng.toFixed(6)),
      location_source: 'pasted_link',
    });
    setMapLinkInput('');
    showToast('Coordinates saved');
  };

  const buildRebookDraft = (client: Client) => {
    const veh = state.vehicles.find((v) => v.client_id === client.id);
    const cat = veh ? resolveVehicleCategory(veh.category, state.settings) : 'small';
    const price = getPriceForCategory(cat, state.price_cards, state.settings, todayISO);
    const amount = client.standing_slot !== 'none' ? price.regular : price.standard;
    return fillMessageTemplate(state.settings.message_templates.rebook, {
      first_name: client.preferred_name,
      vehicle: veh ? `${veh.make} ${veh.model}` : 'your car',
      day: client.preferred_day ? DAY_LABELS[client.preferred_day].full : 'Saturday',
      time: client.preferred_time_window || '08:00',
      price: formatZAR(amount),
    });
  };

  const buildWinBackDraft = (client: Client) => {
    const veh = state.vehicles.find((v) => v.client_id === client.id);
    return fillMessageTemplate(state.settings.message_templates.win_back, {
      first_name: client.preferred_name,
      vehicle: veh ? `${veh.make} ${veh.model}` : 'your car',
      day: client.preferred_day ? DAY_LABELS[client.preferred_day].full : 'this week',
      time: client.preferred_time_window || '08:00',
    });
  };

  // ==========================================================
  // CLIENT PROFILE SUB-PAGE
  // ==========================================================
  if (selectedClient) {
    const clientVehicles = state.vehicles.filter((v) => v.client_id === selectedClient.id);
    const primaryVehicle = clientVehicles[0] ?? null;
    const statusInfo = STATUS_META[selectedClient.status];
    const health = evaluateRelationshipHealth(selectedClient, state.jobs, state.settings, todayISO);
    const dueInfo = retentionData.dueMap.get(selectedClient.id);
    const referralGate = canAskReferral(selectedClient, todayISO);

    const standingSlots = generateStandingSlotDates(
      selectedClient,
      state.settings,
      state.jobs,
      todayISO,
      8,
    );
    const readySlots = standingSlots.filter((s) => s.status === 'ready');

    const activePack =
      state.wash_packs.find(
        (wp) => wp.client_id === selectedClient.id && wp.active && wp.remaining_washes > 0,
      ) ?? null;

    const clientHousehold = households.find((hh) =>
      hh.clients.some((m) => m.id === selectedClient.id),
    );
    const milestones = getClientMilestones(selectedClient, state.jobs, state.settings, todayISO);

    const clientJobs = state.jobs
      .filter((j) => j.client_id === selectedClient.id)
      .sort((a, b) => b.scheduled_start.localeCompare(a.scheduled_start));
    const latestDoneJob = clientJobs.find((j) => j.status === 'done') ?? null;

    const clientMessages = state.message_logs.filter((m) => m.client_id === selectedClient.id);
    const clientPayments = state.payments.filter((p) => p.client_id === selectedClient.id);

    const timelineItems = [
      ...clientJobs.map((j) => {
        const v = state.vehicles.find((vh) => vh.id === j.vehicle_id);
        return {
          id: `job_${j.id}`,
          date: j.scheduled_start.slice(0, 10),
          kind: 'job' as const,
          title: `${v ? `${v.make} ${v.model}` : CATEGORY_LABELS[j.category]} · ${
            j.status === 'done'
              ? formatZAR(j.final_price + (j.tip || 0))
              : j.status.replace('_', ' ')
          }`,
          subtitle: `${formatFriendlyDate(j.scheduled_start.slice(0, 10))} at ${j.scheduled_start.slice(
            11,
            16,
          )}${j.rating ? ` · Rated ${j.rating}/5` : ''}${
            j.feedback_tags?.length ? ` (${j.feedback_tags.join(', ')})` : ''
          }`,
          photos: [...(j.photos_before ?? []), ...(j.photos_after ?? [])],
        };
      }),
      ...clientPayments
        .filter((p) => !p.job_id)
        .map((p) => ({
          id: `pay_${p.id}`,
          date: p.date,
          kind: 'payment' as const,
          title: `Pack or direct payment · ${formatZAR(p.amount)}`,
          subtitle: `${p.date} · ${p.method.toUpperCase()}`,
          photos: [] as string[],
        })),
      ...clientMessages.map((m) => ({
        id: `msg_${m.id}`,
        date: m.date.slice(0, 10),
        kind: 'message' as const,
        title: `WhatsApp draft (${m.template_key.replace('_', ' ')})`,
        subtitle: m.text,
        photos: [] as string[],
      })),
    ].sort((a, b) => b.date.localeCompare(a.date));

    const stampCount =
      selectedClient.total_washes > 0 && selectedClient.total_washes % 10 === 0
        ? 10
        : selectedClient.total_washes % 10;

    return (
      <div className="min-h-[100dvh] bg-[var(--bg-grouped)] pb-28 md:pb-12 animate-ios-slide">
        <PageHeader
          title={selectedClient.full_name}
          backLabel="Clients"
          onBack={() => {
            setSelectedClientId(null);
            setConfirmDelete(false);
            setEditingNotes(false);
          }}
        />

        <div className="px-4 max-w-[960px] mx-auto space-y-6">
          {/* Header Card */}
          <div className="bg-[var(--bg-surface)] rounded-[16px] hairline-all p-4 space-y-4">
            <div className="flex items-center gap-3.5">
              <Avatar name={selectedClient.full_name} size={52} />
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <StatusBadge label={statusInfo.label} tone={statusInfo.tone} />
                  {selectedClient.standing_slot !== 'none' && (
                    <span className="text-[12px] font-medium text-[#007AFF]">
                      {selectedClient.standing_slot_paused
                        ? `Slot paused${
                            selectedClient.standing_slot_pause_reason
                              ? ` (${selectedClient.standing_slot_pause_reason})`
                              : ''
                          }`
                        : `${selectedClient.standing_slot} slot`}
                    </span>
                  )}
                  {selectedClient.do_not_contact && (
                    <span className="text-[12px] font-medium text-[#D70015] dark:text-[#FF453A]">
                      Do not contact
                    </span>
                  )}
                </div>
                <div className="text-[15px] text-[var(--text-secondary)] mt-1">
                  {selectedClient.street}
                  {selectedClient.stand_number ? ` · Stand ${selectedClient.stand_number}` : ''}
                </div>
              </div>
            </div>

            {/* Quick-Action Bar — STRICTLY hides all message actions if do_not_contact */}
            <div className="flex flex-wrap gap-2">
              <Button
                variant="primary"
                className="!h-[42px] !px-3.5 !text-[14px]"
                icon={<CalendarPlus className="w-4 h-4" />}
                onClick={() => onBookWashForClient(selectedClient.id)}
              >
                Book wash
              </Button>
              <Button
                variant="tinted"
                className="!h-[42px] !px-3.5 !text-[14px]"
                icon={<CheckCircle2 className="w-4 h-4" />}
                onClick={() => onLogWashForClient(selectedClient.id)}
              >
                Log wash
              </Button>
              {canSeePhones && selectedClient.phone && (
                <a
                  href={`tel:${selectedClient.phone.replace(/\s+/g, '')}`}
                  className="h-[42px] px-3.5 rounded-[12px] bg-[#007AFF]/12 text-[#007AFF] text-[14px] font-semibold inline-flex items-center gap-1.5"
                >
                  <Phone className="w-4 h-4" />
                  <span>Call</span>
                </a>
              )}
              {!selectedClient.do_not_contact && canSeePhones && selectedClient.phone && (
                <>
                  <Button
                    variant="tinted"
                    className="!h-[42px] !px-3.5 !text-[14px]"
                    icon={<MessageCircle className="w-4 h-4" />}
                    onClick={() =>
                      openWaDraft(
                        selectedClient,
                        'custom',
                        `WhatsApp ${selectedClient.preferred_name}`,
                        `Hi ${selectedClient.preferred_name}, it’s Asher from ${state.settings.business_name}. `,
                      )
                    }
                  >
                    WhatsApp
                  </Button>
                  {latestDoneJob && (
                    <Button
                      variant="tinted"
                      className="!h-[42px] !px-3.5 !text-[14px]"
                      icon={<FileText className="w-4 h-4" />}
                      onClick={() => setReceiptJob(latestDoneJob)}
                    >
                      Send receipt
                    </Button>
                  )}
                  <Button
                    variant="tinted"
                    className="!h-[42px] !px-3.5 !text-[14px]"
                    icon={<Star className="w-4 h-4" />}
                    onClick={() =>
                      openWaDraft(
                        selectedClient,
                        'review_request',
                        'Ask for review',
                        fillMessageTemplate(state.settings.message_templates.review_request, {
                          first_name: selectedClient.preferred_name,
                          vehicle: primaryVehicle
                            ? `${primaryVehicle.make} ${primaryVehicle.model}`
                            : 'your car',
                        }),
                      )
                    }
                  >
                    Ask for review
                  </Button>
                  <Button
                    variant="tinted"
                    className="!h-[42px] !px-3.5 !text-[14px]"
                    icon={<UserPlus className="w-4 h-4" />}
                    onClick={() => {
                      if (!referralGate.allowed) {
                        showToast(referralGate.explanation);
                        return;
                      }
                      openWaDraft(
                        selectedClient,
                        'referral_ask',
                        'Ask for referral',
                        fillMessageTemplate(state.settings.message_templates.referral_ask, {
                          first_name: selectedClient.preferred_name,
                        }),
                        () => recordReferralAsk(selectedClient.id, 'pending'),
                      );
                    }}
                  >
                    Ask for referral
                  </Button>
                </>
              )}
            </div>

            {!selectedClient.do_not_contact && !referralGate.allowed && (
              <div className="px-3 py-2 rounded-[10px] bg-[var(--bg-secondary)] text-[12px] text-[var(--text-secondary)]">
                Referral cooldown: {referralGate.explanation}
              </div>
            )}
          </div>

          {/* Summary Metrics */}
          <InsetGroup header="Summary">
            <div className="p-4 grid grid-cols-2 sm:grid-cols-5 gap-4 bg-[var(--bg-surface)]">
              <Stat value={formatZAR(selectedClient.lifetime_value)} label="Lifetime value" />
              <Stat value={selectedClient.total_washes} label="Total washes" />
              <Stat
                value={
                  selectedClient.average_interval_days
                    ? `${selectedClient.average_interval_days} d`
                    : '—'
                }
                label="Avg interval"
              />
              <Stat
                value={dueInfo ? formatFriendlyDate(dueInfo.nextDueDate) : '—'}
                label="Next due"
              />
              <Stat
                value={formatZAR(selectedClient.credit_balance ?? 0)}
                label="Credit balance"
              />
            </div>
          </InsetGroup>

          {!isStaff && (
            <InsetGroup
              header="Referral code and share link"
              footer="R30 off their first wash + R30 credit for this client once washed (max 3/month)."
            >
              <div className="p-4 bg-[var(--bg-surface)] flex flex-wrap items-center justify-between gap-2.5">
                <div>
                  <div className="text-[12px] text-[var(--text-secondary)]">Unique code</div>
                  <div className="text-[18px] font-bold tabular-nums text-[var(--text-primary)] tracking-wide">
                    {selectedClient.referral_code}
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button
                    variant="tinted"
                    className="!h-[38px] !px-3 !text-[13px]"
                    icon={<Copy className="w-4 h-4" />}
                    onClick={async () => {
                      const base =
                        typeof window !== 'undefined'
                          ? `${window.location.origin}${window.location.pathname}`
                          : '';
                      const link = `${base}?book=1&ref=${encodeURIComponent(selectedClient.referral_code)}`;
                      const text = `Hi Asher, ${selectedClient.full_name} referred me, code ${selectedClient.referral_code} — book link: ${link}`;
                      try {
                        await navigator.clipboard.writeText(text);
                        showToast('Referral message & link copied');
                      } catch {
                        showToast(`Code: ${selectedClient.referral_code}`);
                      }
                    }}
                  >
                    Copy invite link
                  </Button>
                  {onOpenGrowth && (
                    <Button
                      variant="plain"
                      className="!h-[38px] !px-2.5 !text-[13px]"
                      onClick={() => onOpenGrowth('referrals')}
                    >
                      Ledger
                    </Button>
                  )}
                </div>
              </div>
            </InsetGroup>
          )}

          {/* Relationship Health */}
          <InsetGroup header="Relationship health">
            <div className="p-4 bg-[var(--bg-surface)] space-y-3">
              <div className="flex items-center justify-between gap-2">
                <StatusBadge
                  label={health.label}
                  tone={health.tone === 'green' ? 'green' : health.tone === 'orange' ? 'orange' : 'red'}
                />
                <span className="text-[13px] text-[var(--text-secondary)] text-right">
                  {health.reason}
                </span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1">
                {(
                  [
                    { label: 'Recency', val: health.factors.recency },
                    { label: 'Frequency', val: health.factors.frequency },
                    { label: 'Payment speed', val: health.factors.payment },
                    { label: 'Rating', val: health.factors.rating },
                  ] as const
                ).map((f) => (
                  <div
                    key={f.label}
                    className="px-3 py-2 rounded-[10px] bg-[var(--bg-secondary)] flex items-center justify-between text-[13px]"
                  >
                    <span className="text-[var(--text-secondary)]">{f.label}</span>
                    <span className={`w-2.5 h-2.5 rounded-full ${FACTOR_DOT_COLOR[f.val]}`} />
                  </div>
                ))}
              </div>
            </div>
          </InsetGroup>

          {/* Preferences & Property */}
          <InsetGroup header="Preferences and access">
            <div className="p-4 bg-[var(--bg-surface)] space-y-3">
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() =>
                    updateClient(selectedClient.id, {
                      shade_available: !selectedClient.shade_available,
                    })
                  }
                  className={`min-h-[38px] px-3.5 rounded-[10px] text-[14px] font-medium transition-colors ${
                    selectedClient.shade_available
                      ? 'bg-[#34C759]/15 text-[#248A3D] dark:text-[#34C759]'
                      : 'bg-[var(--bg-secondary)] text-[var(--text-secondary)]'
                  }`}
                >
                  {selectedClient.shade_available ? 'Shade available' : 'No shade noted'}
                </button>
                <button
                  type="button"
                  onClick={() =>
                    updateClient(selectedClient.id, {
                      dog_present: !selectedClient.dog_present,
                    })
                  }
                  className={`min-h-[38px] px-3.5 rounded-[10px] text-[14px] font-medium transition-colors ${
                    selectedClient.dog_present
                      ? 'bg-[#FF9500]/15 text-[#C97000] dark:text-[#FF9F0A]'
                      : 'bg-[var(--bg-secondary)] text-[var(--text-secondary)]'
                  }`}
                >
                  {selectedClient.dog_present ? 'Dog in yard' : 'No dog'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (!editingNotes) {
                      setTapDraft(selectedClient.tap_location_note || '');
                      setNotesDraft(selectedClient.notes || '');
                    }
                    setEditingNotes((v) => !v);
                  }}
                  className="min-h-[38px] px-3.5 rounded-[10px] text-[14px] font-medium bg-[#007AFF]/12 text-[#007AFF]"
                >
                  {selectedClient.tap_location_note
                    ? `Tap: ${selectedClient.tap_location_note}`
                    : 'Set tap & notes'}
                </button>
              </div>

              {selectedClient.notes && !editingNotes && (
                <p className="text-[14px] text-[var(--text-secondary)]">{selectedClient.notes}</p>
              )}

              {editingNotes && (
                <div className="space-y-2.5 pt-1">
                  <input
                    type="text"
                    value={tapDraft}
                    onChange={(e) => setTapDraft(e.target.value)}
                    placeholder="Tap location (e.g. tap at the side gate)"
                    className="w-full h-[42px] px-3 rounded-[10px] bg-[var(--bg-secondary)] text-[14px]"
                  />
                  <input
                    type="text"
                    value={notesDraft}
                    onChange={(e) => setNotesDraft(e.target.value)}
                    placeholder="Property or preference notes"
                    className="w-full h-[42px] px-3 rounded-[10px] bg-[var(--bg-secondary)] text-[14px]"
                  />
                  <Button
                    variant="primary"
                    className="!h-[40px]"
                    onClick={() => {
                      updateClient(selectedClient.id, {
                        tap_location_note: tapDraft.trim(),
                        notes: notesDraft.trim(),
                      });
                      setEditingNotes(false);
                      showToast('Preferences updated');
                    }}
                  >
                    Save notes
                  </Button>
                </div>
              )}
            </div>
          </InsetGroup>

          {/* Standing Slot Manager (8 weeks ahead + Confirm next 4 + Pause/Resume) */}
          <InsetGroup
            header="Standing slot"
            footer="Skips SA public holidays, school holidays and away dates configured in More."
          >
            <div className="p-4 bg-[var(--bg-surface)] space-y-4">
              <SegmentedControl
                value={selectedClient.standing_slot}
                onChange={(slot: StandingSlot) =>
                  updateClient(selectedClient.id, {
                    standing_slot: slot,
                    preferred_day: slot === 'none' ? null : selectedClient.preferred_day ?? 'sat',
                    preferred_time_window:
                      slot === 'none' ? '' : selectedClient.preferred_time_window || '08:00',
                    standing_slot_paused: false,
                    standing_slot_pause_reason: null,
                  })
                }
                options={[
                  { value: 'none', label: 'None' },
                  { value: 'weekly', label: 'Weekly' },
                  { value: 'fortnightly', label: '2 weeks' },
                  { value: 'monthly', label: 'Monthly' },
                ]}
              />

              {selectedClient.standing_slot !== 'none' && (
                <>
                  <div className="space-y-3">
                    <SelectableChips
                      options={DAYS_ORDERED.map((d) => ({ value: d, label: DAY_LABELS[d].short }))}
                      value={(selectedClient.preferred_day ?? 'sat') as DayOfWeek}
                      onChange={(day) => updateClient(selectedClient.id, { preferred_day: day })}
                    />
                    <TimeWheelPicker
                      label="Preferred time"
                      value={selectedClient.preferred_time_window || '08:00'}
                      onChange={(time) =>
                        updateClient(selectedClient.id, { preferred_time_window: time })
                      }
                    />
                  </div>

                  {/* Pause / Resume controls */}
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    {selectedClient.standing_slot_paused ? (
                      <Button
                        variant="tinted"
                        className="!h-[38px] !px-3.5 !text-[14px]"
                        icon={<PlayCircle className="w-4 h-4" />}
                        onClick={() => resumeStandingSlot(selectedClient.id)}
                      >
                        Resume slot
                      </Button>
                    ) : (
                      <Button
                        variant="tinted"
                        className="!h-[38px] !px-3.5 !text-[14px]"
                        icon={<PauseCircle className="w-4 h-4" />}
                        onClick={() => setPauseMenuOpen((v) => !v)}
                      >
                        Pause slot
                      </Button>
                    )}

                    {readySlots.length > 0 && !selectedClient.standing_slot_paused && (
                      <Button
                        variant="primary"
                        className="!h-[38px] !px-3.5 !text-[14px]"
                        icon={<CalendarCheck className="w-4 h-4" />}
                        onClick={() =>
                          confirmStandingSlotBatch(selectedClient.id, readySlots.slice(0, 4))
                        }
                      >
                        Confirm next {Math.min(4, readySlots.length)}
                      </Button>
                    )}
                  </div>

                  {pauseMenuOpen && !selectedClient.standing_slot_paused && (
                    <div className="p-3 rounded-[12px] bg-[var(--bg-secondary)] space-y-2">
                      <div className="text-[13px] text-[var(--text-secondary)]">Pause reason</div>
                      <div className="flex flex-wrap gap-2">
                        {(
                          [
                            { key: 'holiday', label: 'Holiday' },
                            { key: 'car_away', label: 'Car away' },
                            { key: 'money', label: 'Money' },
                          ] as { key: StandingSlotPauseReason; label: string }[]
                        ).map((r) => (
                          <Button
                            key={r.key}
                            variant="tinted"
                            className="!h-[36px] !px-3 !text-[13px]"
                            onClick={() => {
                              pauseStandingSlot(selectedClient.id, r.key);
                              setPauseMenuOpen(false);
                            }}
                          >
                            {r.label}
                          </Button>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* 8-week generated preview */}
                  <div className="space-y-1.5 pt-1">
                    <div className="text-[13px] font-medium text-[var(--text-secondary)]">
                      Next 8 weeks
                    </div>
                    <div className="divide-y-[0.5px] divide-[var(--separator)] rounded-[12px] hairline-all overflow-hidden">
                      {standingSlots.map((slot) => (
                        <div
                          key={slot.dateISO}
                          className="px-3 py-2 flex items-center justify-between text-[14px]"
                        >
                          <span className="text-[var(--text-primary)] tabular-nums">
                            {formatFriendlyDate(slot.dateISO)} · {slot.time}
                          </span>
                          <span
                            className={`text-[12px] font-medium ${
                              slot.status === 'booked'
                                ? 'text-[#34C759]'
                                : slot.status === 'skipped'
                                ? 'text-[#FF9500]'
                                : 'text-[#007AFF]'
                            }`}
                          >
                            {slot.status === 'booked'
                              ? 'Booked'
                              : slot.status === 'skipped'
                              ? `Skipped (${slot.skipReason})`
                              : 'Ready'}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                </>
              )}
            </div>
          </InsetGroup>

          {/* Prepaid 5-Wash Pack, 10-Wash Stamp Card & Gift Voucher Redeem */}
          <InsetGroup header="Packs, stamp card and vouchers">
            <div className="p-4 bg-[var(--bg-surface)] space-y-4">
              {/* 10-wash stamp card */}
              <div className="space-y-2">
                <div className="flex items-center justify-between text-[14px]">
                  <span className="font-medium text-[var(--text-primary)] inline-flex items-center gap-1.5">
                    <Award className="w-4 h-4 text-[#007AFF]" />
                    <span>10-wash stamp card</span>
                  </span>
                  <span className="tabular-nums text-[var(--text-secondary)]">
                    {stampCount} / 10
                  </span>
                </div>
                <div className="grid grid-cols-10 gap-1.5">
                  {Array.from({ length: 10 }, (_, idx) => {
                    const filled = idx < stampCount;
                    return (
                      <div
                        key={idx}
                        className={`h-7 rounded-[7px] flex items-center justify-center text-[11px] font-semibold ${
                          filled
                            ? 'bg-[#007AFF] text-white'
                            : 'bg-[var(--bg-secondary)] text-[var(--text-tertiary)]'
                        }`}
                      >
                        {filled ? <Check className="w-3.5 h-3.5" /> : idx + 1}
                      </div>
                    );
                  })}
                </div>
                <div className="text-[12px] text-[var(--text-secondary)]">
                  Reward at 10: {state.settings.stamp_10_reward}
                </div>
              </div>

              {/* 5-wash prepaid pack */}
              <div className="pt-2 hairline-t flex items-center justify-between gap-3">
                <div>
                  <div className="text-[15px] font-medium text-[var(--text-primary)] inline-flex items-center gap-1.5">
                    <Package className="w-4 h-4 text-[#34C759]" />
                    <span>5-wash prepaid pack</span>
                  </div>
                  <div className="text-[13px] text-[var(--text-secondary)]">
                    {activePack
                      ? `${activePack.remaining_washes} of ${activePack.total_washes} washes left`
                      : `R${state.settings.prepaid_pack_5_price} for 5 washes`}
                  </div>
                </div>
                <Button
                  variant="tinted"
                  className="!h-[36px] !px-3 !text-[14px] shrink-0"
                  onClick={() =>
                    sellWashPack(selectedClient.id, state.settings.prepaid_pack_5_price)
                  }
                >
                  {activePack ? 'Add pack' : 'Sell 5-pack'}
                </Button>
              </div>

              {/* Redeem voucher code */}
              <div className="pt-2 hairline-t flex gap-2">
                <input
                  type="text"
                  value={voucherInput}
                  onChange={(e) => setVoucherInput(e.target.value)}
                  placeholder="Voucher code (e.g. ASHR-1234)"
                  className="flex-1 h-[40px] px-3 rounded-[10px] bg-[var(--bg-secondary)] text-[14px] uppercase"
                />
                <Button
                  variant="tinted"
                  className="!h-[40px] !px-3 !text-[14px]"
                  onClick={() => {
                    const res = redeemGiftVoucher(voucherInput, selectedClient.id);
                    if (res.ok) setVoucherInput('');
                    else showToast(res.message);
                  }}
                >
                  Redeem
                </Button>
              </div>
            </div>
          </InsetGroup>

          {/* Second-car household nudge & Milestones */}
          {(clientHousehold?.needsSecondCarNudge || milestones.length > 0) && (
            <InsetGroup header="Opportunities and milestones">
              {clientHousehold?.needsSecondCarNudge && (
                <InsetRow
                  leadingIcon={<Car className="w-4 h-4" />}
                  leadingIconBg="#007AFF"
                  title={`Household has ${clientHousehold.vehicles.length} vehicles`}
                  subtitle={`Offer ${formatZAR(
                    state.settings.second_car_same_visit_discount,
                  )} off when washed on the same visit`}
                  rightControl={
                    !selectedClient.do_not_contact && canSeePhones && selectedClient.phone ? (
                      <Button
                        variant="tinted"
                        className="!h-[34px] !px-3 !text-[13px]"
                        onClick={() =>
                          openWaDraft(
                            selectedClient,
                            'second_car',
                            'Second-car nudge',
                            `Hi ${selectedClient.preferred_name}, whenever I’m already washing at your gate I can do your second vehicle on the same visit for R${state.settings.second_car_same_visit_discount} off. Want me to add it next time?`,
                          )
                        }
                      >
                        Draft
                      </Button>
                    ) : undefined
                  }
                />
              )}

              {milestones.map((m) => (
                <InsetRow
                  key={m.tag}
                  leadingIcon={<Sparkles className="w-4 h-4" />}
                  leadingIconBg="#FF9500"
                  title={m.title}
                  subtitle={m.subtitle}
                  rightControl={
                    <div className="flex items-center gap-1.5">
                      {!selectedClient.do_not_contact && canSeePhones && selectedClient.phone && (
                        <Button
                          variant="tinted"
                          className="!h-[34px] !px-2.5 !text-[13px]"
                          onClick={() => {
                            const tpl = state.settings.message_templates[m.suggestedTemplateKey];
                            const txt = fillMessageTemplate(tpl, {
                              first_name: selectedClient.preferred_name,
                              vehicle: primaryVehicle
                                ? `${primaryVehicle.make} ${primaryVehicle.model}`
                                : 'your car',
                            });
                            openWaDraft(
                              selectedClient,
                              m.suggestedTemplateKey,
                              m.title,
                              txt,
                              () => markMilestoneSent(selectedClient.id, m.tag),
                            );
                          }}
                        >
                          Draft
                        </Button>
                      )}
                      <Button
                        variant="plain"
                        className="!h-[34px] !px-2 !text-[13px]"
                        onClick={() => markMilestoneSent(selectedClient.id, m.tag)}
                      >
                        Dismiss
                      </Button>
                    </div>
                  }
                />
              ))}
            </InsetGroup>
          )}

          {/* Location */}
          <InsetGroup header="Location">
            <InsetRow
              title="Status"
              trailingValue={
                selectedClient.location_source === 'gps'
                  ? `GPS${
                      selectedClient.location_accuracy_m
                        ? ` (${selectedClient.location_accuracy_m} m)`
                        : ''
                    }`
                  : selectedClient.location_source === 'map_pin'
                  ? 'Map pin'
                  : selectedClient.location_source === 'pasted_link'
                  ? 'Map link'
                  : 'Not set'
              }
            />
            {selectedClient.latitude !== null && selectedClient.longitude !== null && (
              <InsetRow
                title="Coordinates"
                trailingValue={`${selectedClient.latitude}, ${selectedClient.longitude}`}
              />
            )}
            <div className="p-3.5 space-y-2.5 bg-[var(--bg-surface)]">
              <div className="grid grid-cols-2 gap-2">
                <Button
                  variant="tinted"
                  icon={<Navigation className="w-4 h-4" />}
                  onClick={() => setGpsExplainClient(selectedClient)}
                >
                  Save GPS
                </Button>
                <Button
                  variant="tinted"
                  icon={<MapPin className="w-4 h-4" />}
                  onClick={() => setShowMapModal(true)}
                >
                  {estateMapImage ? 'Pin on map' : 'Estate map'}
                </Button>
              </div>
              <div className="flex gap-2">
                <div className="relative flex-1">
                  <Link2 className="w-4 h-4 text-[var(--text-tertiary)] absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={mapLinkInput}
                    onChange={(e) => setMapLinkInput(e.target.value)}
                    placeholder="Paste Maps link or lat, lng"
                    className="w-full h-[40px] pl-9 pr-3 rounded-[10px] bg-[var(--bg-secondary)] text-[14px]"
                  />
                </div>
                <Button variant="tinted" onClick={() => handleParseLink(selectedClient)}>
                  Save
                </Button>
              </div>
            </div>
          </InsetGroup>

          {/* Vehicles */}
          <InsetGroup header="Vehicles">
            {clientVehicles.length === 0 ? (
              <InsetRow title="No vehicle saved" />
            ) : (
              clientVehicles.map((v) => {
                const cat = resolveVehicleCategory(v.category, state.settings);
                const price = getPriceForCategory(cat, state.price_cards, state.settings, '2027-01-01');
                const mins = getExpectedDurationMinutes(cat, false, state.settings, v);
                return (
                  <InsetRow
                    key={v.id}
                    leadingIcon={<Car className="w-4 h-4" />}
                    leadingIconBg="#007AFF"
                    title={`${v.make} ${v.model}`}
                    subtitle={`${CATEGORY_LABELS[cat]} · ${v.colour} · ${formatMinutes(mins)}`}
                    trailingValue={!isStaff ? formatZAR(price.standard) : undefined}
                  />
                );
              })
            )}
            <InsetRow
              leadingIcon={<Plus className="w-4 h-4 text-[#007AFF]" />}
              leadingIconBg="transparent"
              title="Add another vehicle"
              chevron
              onClick={() => setAddVehOpen(true)}
            />
          </InsetGroup>

          {/* Unified Timeline */}
          <InsetGroup header="Timeline">
            {timelineItems.length === 0 ? (
              <InsetRow title="No washes or messages logged yet" />
            ) : (
              timelineItems.slice(0, 15).map((item) => (
                <div key={item.id} className="px-4 py-3 bg-[var(--bg-surface)] space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[15px] font-medium text-[var(--text-primary)]">
                      {item.title}
                    </span>
                    <span className="text-[12px] text-[var(--text-tertiary)] tabular-nums shrink-0">
                      {item.date}
                    </span>
                  </div>
                  <p className="text-[13px] text-[var(--text-secondary)] line-clamp-2">
                    {item.subtitle}
                  </p>
                  {item.photos.length > 0 && (
                    <div className="flex gap-2 pt-1 overflow-x-auto">
                      {item.photos.map((src, i) => (
                        <img
                          key={i}
                          src={src}
                          alt="Wash"
                          className="w-12 h-12 rounded-[8px] object-cover hairline-all shrink-0"
                          referrerPolicy="no-referrer"
                        />
                      ))}
                    </div>
                  )}
                </div>
              ))
            )}
          </InsetGroup>

          {/* Privacy & POPIA */}
          <InsetGroup header="Privacy and POPIA">
            <InsetRow
              title="Do not contact"
              subtitle="Hides all message buttons and skips reminders"
              rightControl={
                <Switch
                  checked={selectedClient.do_not_contact}
                  onChange={(val) => updateClient(selectedClient.id, { do_not_contact: val })}
                  label="Do not contact"
                />
              }
            />
            <InsetRow
              title="Consent"
              trailingValue={`${selectedClient.consent_source ?? 'Added in app'}${
                selectedClient.consent_date ? ` · ${selectedClient.consent_date}` : ''
              }`}
            />
            <div className="px-4 py-3 bg-[var(--bg-surface)] flex items-center justify-between gap-3">
              <span className="text-[16px] text-[var(--text-primary)]">Birthday</span>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={birthdayDraft || selectedClient.birthday || ''}
                  onChange={(e) => setBirthdayDraft(e.target.value)}
                  placeholder="MM-DD"
                  className="w-24 h-[34px] px-2.5 rounded-[8px] bg-[var(--bg-secondary)] text-[14px] text-right tabular-nums"
                />
                {birthdayDraft && birthdayDraft !== (selectedClient.birthday ?? '') && (
                  <Button
                    variant="tinted"
                    className="!h-[34px] !px-2.5 !text-[13px]"
                    onClick={() => {
                      updateClient(selectedClient.id, { birthday: birthdayDraft.trim() || null });
                      setBirthdayDraft('');
                      showToast('Birthday saved');
                    }}
                  >
                    Save
                  </Button>
                )}
              </div>
            </div>
            <InsetRow
              leadingIcon={<Download className="w-4 h-4" />}
              title="Export client data (JSON)"
              chevron
              onClick={() => exportClientJSON(selectedClient.id)}
            />
            <InsetRow
              leadingIcon={<Printer className="w-4 h-4" />}
              title="Print summary / PDF"
              chevron
              onClick={() => window.print()}
            />
            <InsetRow
              leadingIcon={<Trash2 className="w-4 h-4 text-[#FF3B30]" />}
              leadingIconBg="transparent"
              title="Delete permanently"
              onClick={() => setConfirmDelete(true)}
            />
          </InsetGroup>

          {confirmDelete && (
            <div className="p-4 rounded-[14px] bg-[#FF3B30]/10 space-y-3">
              <p className="text-[14px] text-[#D70015] dark:text-[#FF453A]">
                Removes {selectedClient.full_name}, their vehicles, photos, payments and message history permanently.
              </p>
              <div className="flex gap-2">
                <Button variant="tinted" className="flex-1" onClick={() => setConfirmDelete(false)}>
                  Cancel
                </Button>
                <Button
                  variant="destructive"
                  className="flex-1"
                  onClick={() => {
                    deleteClientPermanently(selectedClient.id);
                    setSelectedClientId(null);
                  }}
                >
                  Delete permanently
                </Button>
              </div>
            </div>
          )}
        </div>

        {/* Modals inside Client Profile */}
        <BottomSheet
          open={showMapModal}
          onClose={() => setShowMapModal(false)}
          title="Pin on estate map"
          height="large"
          footer={
            <Button variant="tinted" fullWidth onClick={() => setShowMapModal(false)}>
              Done
            </Button>
          }
        >
          <EstateMapCanvas
            pinForClientId={selectedClient.id}
            pinForClientLabel={`${selectedClient.preferred_name}${
              selectedClient.stand_number ? ` #${selectedClient.stand_number}` : ''
            }`}
            onPinPlaced={() => setShowMapModal(false)}
          />
        </BottomSheet>

        <BottomSheet
          open={Boolean(gpsExplainClient)}
          onClose={() => setGpsExplainClient(null)}
          title="Save house location"
          height="medium"
          footer={
            gpsExplainClient ? (
              <Button variant="primary" fullWidth onClick={() => handleSaveGPS(gpsExplainClient)}>
                Allow and save GPS
              </Button>
            ) : undefined
          }
        >
          <p className="type-body text-[var(--text-secondary)]">
            Uses your phone’s GPS to pin {gpsExplainClient?.preferred_name}’s driveway for nearby suggestions and back-to-back routing. Your browser will ask for location permission.
          </p>
        </BottomSheet>

        <BottomSheet
          open={addVehOpen}
          onClose={() => setAddVehOpen(false)}
          title="Add vehicle"
          height="medium"
          footer={
            <Button
              variant="primary"
              fullWidth
              disabled={!vehMake.trim() || !vehModel.trim()}
              onClick={() => {
                addVehicleToClient(selectedClient.id, {
                  make: vehMake.trim(),
                  model: vehModel.trim(),
                  category: vehCat,
                  colour: vehColour,
                  photo: null,
                  typical_dirt: 2,
                  learned_duo_minutes: null,
                  learned_solo_minutes: null,
                });
                setVehMake('');
                setVehModel('');
                setAddVehOpen(false);
              }}
            >
              Save vehicle
            </Button>
          }
        >
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-2.5">
              <input
                type="text"
                value={vehMake}
                onChange={(e) => setVehMake(e.target.value)}
                placeholder="Make (e.g. VW)"
                className="h-[44px] px-3 rounded-[12px] bg-[var(--bg-secondary)] text-[15px]"
              />
              <input
                type="text"
                value={vehModel}
                onChange={(e) => setVehModel(e.target.value)}
                placeholder="Model (e.g. Polo)"
                className="h-[44px] px-3 rounded-[12px] bg-[var(--bg-secondary)] text-[15px]"
              />
            </div>
            <SelectableChips
              options={CATEGORY_ORDER.map((c) => ({ value: c, label: CATEGORY_LABELS[c] }))}
              value={vehCat}
              onChange={setVehCat}
            />
            <div className="flex flex-wrap gap-2">
              {VEHICLE_COLOURS.map((sw) => (
                <button
                  key={sw.name}
                  type="button"
                  onClick={() => setVehColour(sw.name)}
                  aria-label={sw.name}
                  className={`w-8 h-8 rounded-full ${
                    vehColour === sw.name ? 'ring-2 ring-[#007AFF] ring-offset-2' : 'hairline-all'
                  }`}
                  style={{ backgroundColor: sw.hex }}
                />
              ))}
            </div>
          </div>
        </BottomSheet>

        <ReceiptSheet
          job={receiptJob}
          open={Boolean(receiptJob)}
          onClose={() => setReceiptJob(null)}
        />

        <WhatsAppPreviewSheet
          open={waPreview.open}
          onClose={() => setWaPreview((p) => ({ ...p, open: false }))}
          client={waPreview.client}
          templateKey={waPreview.templateKey}
          title={waPreview.title}
          initialText={waPreview.text}
          onOpened={waPreview.onSent}
        />
      </div>
    );
  }

  // ==========================================================
  // TOP-LEVEL CLIENTS & RETENTION SCREEN
  // ==========================================================
  const openIssueCount = openIssues.filter((i) => i.status === 'open').length;

  return (
    <div className="min-h-[100dvh] bg-[var(--bg-grouped)] pb-28 md:pb-12">
      <PageHeader
        title="Clients"
        rightAction={
          <div className="flex items-center gap-2">
            {viewTab === 'all' && activeClients.length > 0 && (
              <button
                type="button"
                onClick={exportAllCSV}
                className="min-h-[44px] px-2 text-[#007AFF] text-[15px] font-medium inline-flex items-center gap-1"
              >
                <Download className="w-4 h-4" />
                <span className="hidden sm:inline">CSV</span>
              </button>
            )}
            <button
              type="button"
              onClick={onOpenAddClient}
              className="min-h-[44px] px-2 text-[#007AFF] text-[16px] font-medium inline-flex items-center gap-1"
            >
              <Plus className="w-5 h-5" />
              <span>Add</span>
            </button>
          </div>
        }
      />

      <PullToRefresh
        onRefresh={async () => {
          await new Promise((r) => setTimeout(r, 250));
          showToast('Clients refreshed');
        }}
      >
        <div className="px-4 max-w-[960px] mx-auto space-y-4">
          {/* Sub-view Bar */}
          <div className="flex gap-2 overflow-x-auto no-scrollbar pb-0.5">
            {(
              [
                { key: 'all', label: `All (${activeClients.length})` },
                { key: 'due', label: dueList.length > 0 ? `Due (${dueList.length})` : 'Due' },
                {
                  key: 'winback',
                  label: winBackList.length > 0 ? `Win-back (${winBackList.length})` : 'Win-back',
                },
                {
                  key: 'issues',
                  label: openIssueCount > 0 ? `Issues (${openIssueCount})` : 'Issues',
                },
                { key: 'wall', label: 'Wall' },
                { key: 'vouchers', label: 'Vouchers' },
              ] as { key: ClientViewTab; label: string }[]
            ).map((tab) => {
              const active = viewTab === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => {
                    triggerHaptic('light');
                    setViewTab(tab.key);
                  }}
                  className={`h-[36px] px-3.5 rounded-[10px] text-[14px] font-medium whitespace-nowrap transition-colors shrink-0 ${
                    active
                      ? 'bg-[#007AFF] text-white'
                      : 'bg-[var(--bg-surface)] hairline-all text-[var(--text-primary)]'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          {/* VIEW 1: ALL CLIENTS */}
          {viewTab === 'all' && (
            <div className="space-y-4">
              {duplicatePairs.length > 0 && (
                <div className="p-3.5 rounded-[14px] bg-[#FF9500]/12 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2 text-[14px] text-[#C97000] dark:text-[#FF9F0A] font-medium">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    <span>
                      {duplicatePairs.length} possible duplicate{' '}
                      {duplicatePairs.length === 1 ? 'client' : 'clients'} found
                    </span>
                  </div>
                  <Button
                    variant="tinted"
                    className="!h-[34px] !px-3 !text-[13px] shrink-0"
                    onClick={() => setMergeSheetOpen(true)}
                  >
                    Merge
                  </Button>
                </div>
              )}

              {/* Search */}
              <div className="relative">
                <Search className="w-4 h-4 text-[var(--text-tertiary)] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search name, street, car, phone"
                  className="w-full h-[44px] pl-10 pr-3.5 rounded-[12px] bg-[var(--bg-surface)] hairline-all text-[16px] text-[var(--text-primary)] placeholder:text-[var(--text-tertiary)]"
                />
              </div>

              {/* Smart View Chips */}
              <div className="flex gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                {(
                  [
                    { key: 'all', label: 'All' },
                    { key: 'regulars', label: 'Regulars' },
                    { key: 'new', label: 'New' },
                    { key: 'due_week', label: 'Due this week' },
                    { key: 'at_risk', label: 'At risk' },
                    { key: 'lapsed', label: 'Lapsed' },
                    { key: 'overdue_pay', label: 'Overdue payment' },
                    { key: 'vip', label: 'VIP' },
                    { key: 'credits', label: 'Credits available' },
                    { key: 'no_slot', label: 'No standing slot' },
                  ] as { key: SmartChip; label: string }[]
                ).map((chip) => {
                  const active = smartChip === chip.key;
                  return (
                    <button
                      key={chip.key}
                      type="button"
                      onClick={() => setSmartChip(chip.key)}
                      className={`h-[32px] px-3 rounded-[9px] text-[13px] font-medium whitespace-nowrap shrink-0 ${
                        active
                          ? 'bg-[#007AFF]/15 text-[#007AFF]'
                          : 'bg-[var(--bg-surface)] hairline-all text-[var(--text-secondary)]'
                      }`}
                    >
                      {chip.label}
                    </button>
                  );
                })}
              </div>

              {/* Sort & Street Group Bar */}
              <div className="flex flex-wrap items-center justify-between gap-2 px-0.5">
                <div className="flex items-center gap-1.5 text-[13px]">
                  <span className="text-[var(--text-secondary)]">Sort:</span>
                  {(
                    [
                      { key: 'next_due', label: 'Next due' },
                      { key: 'last_wash', label: 'Last wash' },
                      { key: 'ltv', label: 'Value' },
                      { key: 'street', label: 'Street' },
                    ] as { key: SortOption; label: string }[]
                  ).map((s) => (
                    <button
                      key={s.key}
                      type="button"
                      onClick={() => setSortBy(s.key)}
                      className={`px-2 py-1 rounded-[7px] font-medium ${
                        sortBy === s.key
                          ? 'bg-[var(--bg-surface)] text-[#007AFF] hairline-all'
                          : 'text-[var(--text-secondary)]'
                      }`}
                    >
                      {s.label}
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={() => setGroupByStreet((v) => !v)}
                  className={`px-2.5 py-1 rounded-[8px] text-[13px] font-medium ${
                    groupByStreet
                      ? 'bg-[#007AFF]/12 text-[#007AFF]'
                      : 'bg-[var(--bg-surface)] hairline-all text-[var(--text-secondary)]'
                  }`}
                >
                  {groupByStreet ? 'Grouped by street' : 'Group by street'}
                </button>
              </div>

              {filteredClients.length === 0 ? (
                <div className="bg-[var(--bg-surface)] rounded-[16px] hairline-all">
                  <EmptyState
                    illustration={<Users className="w-10 h-10 text-[#007AFF]" strokeWidth={1.5} />}
                    sentence={
                      activeClients.length === 0
                        ? 'Add your first neighbour to start building your client list'
                        : 'No clients match your search or filter'
                    }
                    buttonLabel={activeClients.length === 0 ? 'Add a client' : 'Reset filters'}
                    onAction={() => {
                      if (activeClients.length === 0) onOpenAddClient();
                      else {
                        setQuery('');
                        setSmartChip('all');
                      }
                    }}
                  />
                </div>
              ) : groupByStreet ? (
                <div className="space-y-4">
                  {groupedByStreet.map(([streetName, list]) => (
                    <InsetGroup
                      key={streetName}
                      header={`${streetName} (${list.length})`}
                    >
                      {list.map((c) => {
                        const veh = state.vehicles.find((v) => v.client_id === c.id);
                        const statusInfo = STATUS_META[c.status];
                        return (
                          <InsetRow
                            key={c.id}
                            leadingIcon={<Avatar name={c.full_name} size={36} />}
                            leadingIconBg="transparent"
                            title={c.full_name}
                            subtitle={`${c.stand_number ? `Stand ${c.stand_number} · ` : ''}${
                              veh ? `${veh.make} ${veh.model}` : 'No vehicle'
                            }`}
                            rightControl={
                              <StatusBadge label={statusInfo.label} tone={statusInfo.tone} />
                            }
                            chevron
                            onClick={() => setSelectedClientId(c.id)}
                          />
                        );
                      })}
                    </InsetGroup>
                  ))}
                </div>
              ) : (
                <InsetGroup>
                  {filteredClients.map((c) => {
                    const veh = state.vehicles.find((v) => v.client_id === c.id);
                    const statusInfo = STATUS_META[c.status];
                    const due = retentionData.dueMap.get(c.id);
                    return (
                      <InsetRow
                        key={c.id}
                        leadingIcon={<Avatar name={c.full_name} size={36} />}
                        leadingIconBg="transparent"
                        title={c.full_name}
                        subtitle={`${c.street}${c.stand_number ? ` #${c.stand_number}` : ''} · ${
                          veh ? `${veh.make} ${veh.model}` : 'No vehicle'
                        }${
                          due && due.overdueDays > 0
                            ? ` · ${due.overdueDays}d overdue`
                            : c.standing_slot !== 'none'
                            ? ` · ${c.standing_slot}`
                            : ''
                        }`}
                        rightControl={
                          <StatusBadge label={statusInfo.label} tone={statusInfo.tone} />
                        }
                        chevron
                        onClick={() => setSelectedClientId(c.id)}
                      />
                    );
                  })}
                </InsetGroup>
              )}
            </div>
          )}

          {/* VIEW 2: DUE LIST */}
          {viewTab === 'due' && (
            <div className="space-y-3">
              <p className="text-[13px] text-[var(--text-secondary)] px-1">
                Ranked by overdue days and dirt score. Once-off clients appear after{' '}
                {state.settings.once_off_due_days} days without a booking.
              </p>

              {dueList.length === 0 ? (
                <div className="bg-[var(--bg-surface)] rounded-[16px] hairline-all">
                  <EmptyState
                    illustration={
                      <CalendarCheck className="w-10 h-10 text-[#34C759]" strokeWidth={1.5} />
                    }
                    sentence="Every client is up to date or already booked"
                    buttonLabel="View all clients"
                    onAction={() => setViewTab('all')}
                  />
                </div>
              ) : (
                <div className="space-y-2.5">
                  {dueList.map(({ client, due, vehicle }) => (
                    <div
                      key={client.id}
                      className="p-4 rounded-[16px] bg-[var(--bg-surface)] hairline-all space-y-3"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <button
                          type="button"
                          onClick={() => setSelectedClientId(client.id)}
                          className="text-left min-w-0 flex-1"
                        >
                          <div className="text-[16px] font-semibold text-[var(--text-primary)] truncate">
                            {client.full_name}
                          </div>
                          <div className="text-[13px] text-[var(--text-secondary)]">
                            {vehicle ? `${vehicle.make} ${vehicle.model} · ` : ''}
                            {due.overdueDays > 0
                              ? `${due.overdueDays}d overdue`
                              : 'Due now'}
                            {due.isOnceOffNudge ? ' · Week-4 follow-up' : ` · ${client.standing_slot}`}
                          </div>
                        </button>
                        <StatusBadge
                          label={`Dirt ${due.dirt.score}`}
                          tone={due.dirt.score >= 70 ? 'orange' : 'blue'}
                        />
                      </div>

                      <div className="flex flex-wrap gap-2">
                        <Button
                          variant="primary"
                          className="!h-[38px] !px-3.5 !text-[14px]"
                          onClick={() => onBookWashForClient(client.id)}
                        >
                          Book wash
                        </Button>
                        {!client.do_not_contact && canSeePhones && client.phone ? (
                          <Button
                            variant="tinted"
                            className="!h-[38px] !px-3.5 !text-[14px]"
                            icon={<MessageCircle className="w-4 h-4" />}
                            onClick={() =>
                              openWaDraft(
                                client,
                                'rebook',
                                `Rebook ${client.preferred_name}`,
                                buildRebookDraft(client),
                              )
                            }
                          >
                            Rebook draft
                          </Button>
                        ) : (
                          <span className="text-[12px] text-[var(--text-tertiary)] self-center">
                            Do not contact
                          </span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* VIEW 3: WIN-BACK & AT RISK */}
          {viewTab === 'winback' && (
            <div className="space-y-3">
              <p className="text-[13px] text-[var(--text-secondary)] px-1">
                Clients flagged at risk (&gt; 1.5× interval, low rating or repeated late pay) or lapsed (60+ days).
              </p>

              {winBackList.length === 0 ? (
                <div className="bg-[var(--bg-surface)] rounded-[16px] hairline-all">
                  <EmptyState
                    illustration={
                      <HeartHandshake className="w-10 h-10 text-[#34C759]" strokeWidth={1.5} />
                    }
                    sentence="No lapsed or at-risk regulars right now"
                    buttonLabel="View all clients"
                    onAction={() => setViewTab('all')}
                  />
                </div>
              ) : (
                <div className="space-y-2.5">
                  {winBackList.map(({ client, churn, vehicle }) => (
                    <div
                      key={client.id}
                      className="p-4 rounded-[16px] bg-[var(--bg-surface)] hairline-all space-y-3"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => setSelectedClientId(client.id)}
                          className="text-left min-w-0 flex-1"
                        >
                          <div className="text-[16px] font-semibold text-[var(--text-primary)]">
                            {client.full_name}
                          </div>
                          <div className="text-[13px] text-[var(--text-secondary)]">
                            {vehicle ? `${vehicle.make} ${vehicle.model} · ` : ''}
                            {churn.primaryReason ?? '60+ days without a wash'}
                          </div>
                        </button>
                        <StatusBadge
                          label={churn.isLapsed ? 'Lapsed' : 'At risk'}
                          tone={churn.isLapsed ? 'red' : 'orange'}
                        />
                      </div>

                      <div className="flex flex-wrap gap-2">
                        {!client.do_not_contact && canSeePhones && client.phone ? (
                          <Button
                            variant="primary"
                            className="!h-[38px] !px-3.5 !text-[14px]"
                            icon={<MessageCircle className="w-4 h-4" />}
                            onClick={() =>
                              openWaDraft(
                                client,
                                'win_back',
                                `Win back ${client.preferred_name}`,
                                buildWinBackDraft(client),
                              )
                            }
                          >
                            Win-back draft
                          </Button>
                        ) : (
                          <span className="text-[13px] text-[var(--text-tertiary)] self-center">
                            Do not contact enabled
                          </span>
                        )}
                        <Button
                          variant="tinted"
                          className="!h-[38px] !px-3.5 !text-[14px]"
                          onClick={() => onBookWashForClient(client.id)}
                        >
                          Book wash
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* VIEW 4: ISSUES & RATINGS */}
          {viewTab === 'issues' && (
            <div className="space-y-3">
              <div className="flex items-center justify-between px-1">
                <p className="text-[13px] text-[var(--text-secondary)]">
                  Ratings of 3 or lower create an Issue with a 2-day follow-up reminder.
                </p>
                <Button
                  variant="tinted"
                  className="!h-[34px] !px-3 !text-[13px] shrink-0"
                  onClick={() => {
                    const recentDone = state.jobs.filter((j) => j.status === 'done');
                    setRateJobId(recentDone[0]?.id ?? '');
                    setRateScore(3);
                    setRateNote('');
                    setRateJobSheetOpen(true);
                  }}
                >
                  Log rating
                </Button>
              </div>

              {openIssues.length === 0 ? (
                <div className="bg-[var(--bg-surface)] rounded-[16px] hairline-all">
                  <EmptyState
                    illustration={<Star className="w-10 h-10 text-[#34C759]" strokeWidth={1.5} />}
                    sentence="No service issues logged"
                    buttonLabel="Log a rating"
                    onAction={() => {
                      const recentDone = state.jobs.filter((j) => j.status === 'done');
                      setRateJobId(recentDone[0]?.id ?? '');
                      setRateScore(5);
                      setRateNote('');
                      setRateJobSheetOpen(true);
                    }}
                  />
                </div>
              ) : (
                <div className="space-y-2.5">
                  {openIssues.map((iss) => {
                    const cl = state.clients.find((c) => c.id === iss.client_id);
                    return (
                      <div
                        key={iss.id}
                        className="p-4 rounded-[16px] bg-[var(--bg-surface)] hairline-all space-y-2.5"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="text-[16px] font-semibold text-[var(--text-primary)]">
                              {cl?.full_name ?? 'Client'} · {iss.rating}/5
                            </div>
                            <div className="text-[13px] text-[var(--text-secondary)]">
                              Follow up {formatFriendlyDate(iss.follow_up_date)}
                              {iss.tags.length > 0 ? ` · ${iss.tags.join(', ')}` : ''}
                            </div>
                          </div>
                          <StatusBadge
                            label={iss.status === 'open' ? 'Open' : 'Resolved'}
                            tone={iss.status === 'open' ? 'red' : 'green'}
                          />
                        </div>

                        {iss.note && (
                          <p className="text-[14px] text-[var(--text-primary)]">{iss.note}</p>
                        )}

                        {iss.status === 'open' && (
                          <div className="flex flex-wrap gap-2 pt-1">
                            {cl && !cl.do_not_contact && canSeePhones && cl.phone && (
                              <Button
                                variant="tinted"
                                className="!h-[36px] !px-3 !text-[13px]"
                                icon={<MessageCircle className="w-4 h-4" />}
                                onClick={() =>
                                  openWaDraft(
                                    cl,
                                    'recovery',
                                    'Recovery message',
                                    `Hi ${cl.preferred_name}, thanks for your honest feedback. I want to make sure your car looks spotless — can I pop back at no charge to sort that out?`,
                                    () => markIssueRecoverySent(iss.id),
                                  )
                                }
                              >
                                {iss.recovery_sent ? 'Draft again' : 'Draft recovery'}
                              </Button>
                            )}
                            <Button
                              variant="primary"
                              className="!h-[36px] !px-3 !text-[13px]"
                              onClick={() => resolveIssue(iss.id)}
                            >
                              Mark resolved
                            </Button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* VIEW 5: TESTIMONIALS WALL */}
          {viewTab === 'wall' && (
            <div className="space-y-3">
              <div className="flex items-center justify-between px-1">
                <p className="text-[13px] text-[var(--text-secondary)]">
                  Saved neighbour quotes with clear sharing permission.
                </p>
                <Button
                  variant="primary"
                  className="!h-[36px] !px-3.5 !text-[14px]"
                  icon={<Plus className="w-4 h-4" />}
                  onClick={() => {
                    setQuoteClientId(state.clients[0]?.id ?? '');
                    setQuoteText('');
                    setAddQuoteOpen(true);
                  }}
                >
                  Add quote
                </Button>
              </div>

              {state.testimonials.length === 0 ? (
                <div className="bg-[var(--bg-surface)] rounded-[16px] hairline-all">
                  <EmptyState
                    illustration={<Quote className="w-10 h-10 text-[#007AFF]" strokeWidth={1.5} />}
                    sentence="Save kind neighbour feedback to share on posters or status"
                    buttonLabel="Add first quote"
                    onAction={() => {
                      setQuoteClientId(state.clients[0]?.id ?? '');
                      setQuoteText('');
                      setAddQuoteOpen(true);
                    }}
                  />
                </div>
              ) : (
                <div className="space-y-2.5">
                  {state.testimonials.map((t) => {
                    const cl = state.clients.find((c) => c.id === t.client_id);
                    return (
                      <div
                        key={t.id}
                        className="p-4 rounded-[16px] bg-[var(--bg-surface)] hairline-all space-y-2"
                      >
                        <p className="text-[15px] leading-[22px] text-[var(--text-primary)]">
                          “{t.quote}”
                        </p>
                        <div className="flex items-center justify-between gap-2 text-[13px] text-[var(--text-secondary)]">
                          <span>
                            — {cl?.preferred_name ?? 'Neighbour'} ({cl?.street ?? state.settings.estate_name}) · Permission:{' '}
                            {t.permission_granted && t.scope.length > 0 ? t.scope.join(', ') : 'Private'}
                            {t.photo_consent ? ' · Photo OK' : ''}
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              navigator.clipboard?.writeText(
                                `“${t.quote}” — ${cl?.preferred_name ?? 'Neighbour'}, ${state.settings.estate_name}`,
                              );
                              showToast('Quote copied');
                            }}
                            className="text-[#007AFF] font-medium inline-flex items-center gap-1"
                          >
                            <Copy className="w-3.5 h-3.5" />
                            <span>Copy</span>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* VIEW 6: GIFT VOUCHERS */}
          {viewTab === 'vouchers' && (
            <div className="space-y-3">
              <div className="flex items-center justify-between px-1">
                <p className="text-[13px] text-[var(--text-secondary)]">
                  Create gift wash vouchers with a shareable card image.
                </p>
                <Button
                  variant="primary"
                  className="!h-[36px] !px-3.5 !text-[14px]"
                  icon={<Gift className="w-4 h-4" />}
                  onClick={() => {
                    setVoucherRecipient('');
                    setVoucherValue(250);
                    setCreateVoucherOpen(true);
                  }}
                >
                  New voucher
                </Button>
              </div>

              {state.gift_vouchers.length === 0 ? (
                <div className="bg-[var(--bg-surface)] rounded-[16px] hairline-all">
                  <EmptyState
                    illustration={<Ticket className="w-10 h-10 text-[#007AFF]" strokeWidth={1.5} />}
                    sentence="No gift vouchers issued yet"
                    buttonLabel="Create gift voucher"
                    onAction={() => {
                      setVoucherRecipient('');
                      setVoucherValue(250);
                      setCreateVoucherOpen(true);
                    }}
                  />
                </div>
              ) : (
                <InsetGroup>
                  {state.gift_vouchers.map((v) => (
                    <InsetRow
                      key={v.id}
                      leadingIcon={<Ticket className="w-4 h-4" />}
                      leadingIconBg="#007AFF"
                      title={`${v.recipient_name} · ${formatZAR(v.value)}`}
                      subtitle={`Code ${v.code} · Created ${v.created_date}`}
                      rightControl={
                        <StatusBadge
                          label={v.status === 'active' ? 'Active' : 'Redeemed'}
                          tone={v.status === 'active' ? 'green' : 'neutral'}
                        />
                      }
                      chevron
                      onClick={() => setPreviewVoucher(v)}
                    />
                  ))}
                </InsetGroup>
              )}
            </div>
          )}
        </div>
      </PullToRefresh>

      {/* Merge Duplicates Sheet */}
      <BottomSheet
        open={mergeSheetOpen}
        onClose={() => setMergeSheetOpen(false)}
        title="Merge duplicate clients"
        height="medium"
        footer={
          <Button variant="tinted" fullWidth onClick={() => setMergeSheetOpen(false)}>
            Done
          </Button>
        }
      >
        <div className="space-y-3">
          {duplicatePairs.length === 0 ? (
            <p className="text-[14px] text-[var(--text-secondary)]">No duplicates left to merge.</p>
          ) : (
            duplicatePairs.map((pair) => (
              <div
                key={`${pair.primary.id}_${pair.duplicate.id}`}
                className="p-3.5 rounded-[14px] bg-[var(--bg-secondary)] space-y-2.5"
              >
                <div className="text-[13px] font-medium text-[#C97000] dark:text-[#FF9F0A]">
                  {pair.reason}
                </div>
                <div className="text-[14px] text-[var(--text-primary)]">
                  Keep <strong>{pair.primary.full_name}</strong> ({pair.primary.street}) and fold in{' '}
                  <strong>{pair.duplicate.full_name}</strong> ({pair.duplicate.total_washes} washes)
                </div>
                <div className="flex gap-2">
                  <Button
                    variant="primary"
                    className="flex-1 !h-[38px] !text-[13px]"
                    onClick={() => mergeClients(pair.primary.id, pair.duplicate.id)}
                  >
                    Keep {pair.primary.preferred_name}
                  </Button>
                  <Button
                    variant="tinted"
                    className="flex-1 !h-[38px] !text-[13px]"
                    onClick={() => mergeClients(pair.duplicate.id, pair.primary.id)}
                  >
                    Keep {pair.duplicate.preferred_name}
                  </Button>
                </div>
              </div>
            ))
          )}
        </div>
      </BottomSheet>

      {/* Log Rating Sheet */}
      <BottomSheet
        open={rateJobSheetOpen}
        onClose={() => setRateJobSheetOpen(false)}
        title="Log wash rating"
        height="medium"
        footer={
          <Button
            variant="primary"
            fullWidth
            disabled={!rateJobId}
            onClick={() => {
              recordJobFeedback(rateJobId, rateScore, [], rateNote);
              setRateJobSheetOpen(false);
            }}
          >
            Save rating
          </Button>
        }
      >
        <div className="space-y-4">
          <label className="block">
            <span className="block mb-1 text-[13px] text-[var(--text-secondary)]">Wash</span>
            <select
              value={rateJobId}
              onChange={(e) => setRateJobId(e.target.value)}
              className="w-full h-[44px] px-3 rounded-[12px] bg-[var(--bg-secondary)] text-[15px]"
            >
              {state.jobs
                .filter((j) => j.status === 'done')
                .map((j) => {
                  const cl = state.clients.find((c) => c.id === j.client_id);
                  return (
                    <option key={j.id} value={j.id}>
                      {cl?.full_name ?? 'Client'} · {j.scheduled_start.slice(0, 10)}
                    </option>
                  );
                })}
            </select>
          </label>
          <div className="flex gap-2">
            {[1, 2, 3, 4, 5].map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setRateScore(s)}
                className={`flex-1 h-[42px] rounded-[10px] font-semibold ${
                  rateScore === s
                    ? 'bg-[#007AFF] text-white'
                    : 'bg-[var(--bg-secondary)] text-[var(--text-primary)]'
                }`}
              >
                {s}/5
              </button>
            ))}
          </div>
          {rateScore <= 3 && (
            <input
              type="text"
              value={rateNote}
              onChange={(e) => setRateNote(e.target.value)}
              placeholder="What went wrong? (Sets 2-day follow-up)"
              className="w-full h-[44px] px-3 rounded-[12px] bg-[var(--bg-secondary)] text-[15px]"
            />
          )}
        </div>
      </BottomSheet>

      {/* Add Testimonial Sheet */}
      <BottomSheet
        open={addQuoteOpen}
        onClose={() => setAddQuoteOpen(false)}
        title="Add testimonial"
        height="medium"
        footer={
          <Button
            variant="primary"
            fullWidth
            disabled={!quoteClientId || !quoteText.trim()}
            onClick={() => {
              addTestimonial({
                client_id: quoteClientId,
                quote: quoteText.trim(),
                permission_granted: quoteScopes.length > 0,
                scope: quoteScopes,
                photo_consent: quotePhotoOk,
              });
              setAddQuoteOpen(false);
            }}
          >
            Save quote
          </Button>
        }
      >
        <div className="space-y-4">
          <label className="block">
            <span className="block mb-1 text-[13px] text-[var(--text-secondary)]">Client</span>
            <select
              value={quoteClientId}
              onChange={(e) => setQuoteClientId(e.target.value)}
              className="w-full h-[44px] px-3 rounded-[12px] bg-[var(--bg-secondary)] text-[15px]"
            >
              {activeClients.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.full_name}
                </option>
              ))}
            </select>
          </label>
          <textarea
            rows={3}
            value={quoteText}
            onChange={(e) => setQuoteText(e.target.value)}
            placeholder="Paste what the neighbour said"
            className="w-full p-3 rounded-[12px] bg-[var(--bg-secondary)] text-[15px]"
          />
          <div className="space-y-1.5">
            <span className="text-[13px] text-[var(--text-secondary)]">Permission scope</span>
            <SelectableChips
              mode="multi"
              options={[
                { value: 'group', label: 'Estate group' },
                { value: 'status', label: 'WhatsApp status' },
                { value: 'poster', label: 'Poster' },
              ]}
              value={quoteScopes}
              onChange={setQuoteScopes}
            />
          </div>
          <div className="flex items-center justify-between">
            <span className="text-[15px]">Photo permission granted</span>
            <Switch checked={quotePhotoOk} onChange={setQuotePhotoOk} label="Photo permission" />
          </div>
        </div>
      </BottomSheet>

      {/* Create Gift Voucher Sheet */}
      <BottomSheet
        open={createVoucherOpen}
        onClose={() => setCreateVoucherOpen(false)}
        title="New gift voucher"
        height="medium"
        footer={
          <Button
            variant="primary"
            fullWidth
            disabled={!voucherRecipient.trim() || voucherValue <= 0}
            onClick={() => {
              const v = createGiftVoucher(voucherRecipient, voucherValue);
              setCreateVoucherOpen(false);
              setPreviewVoucher(v);
            }}
          >
            Create voucher
          </Button>
        }
      >
        <div className="space-y-4">
          <label className="block">
            <span className="block mb-1 text-[13px] text-[var(--text-secondary)]">
              Recipient name
            </span>
            <input
              type="text"
              value={voucherRecipient}
              onChange={(e) => setVoucherRecipient(e.target.value)}
              placeholder="e.g. Aunt Susan"
              className="w-full h-[44px] px-3 rounded-[12px] bg-[var(--bg-secondary)] text-[15px]"
            />
          </label>
          <MoneyInput label="Voucher value" value={voucherValue} onChange={setVoucherValue} />
        </div>
      </BottomSheet>

      <VoucherCardSheet
        voucher={previewVoucher}
        open={Boolean(previewVoucher)}
        onClose={() => setPreviewVoucher(null)}
      />

      <WhatsAppPreviewSheet
        open={waPreview.open}
        onClose={() => setWaPreview((p) => ({ ...p, open: false }))}
        client={waPreview.client}
        templateKey={waPreview.templateKey}
        title={waPreview.title}
        initialText={waPreview.text}
        onOpened={waPreview.onSent}
      />
    </div>
  );
};
