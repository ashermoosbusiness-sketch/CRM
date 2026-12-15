import React, { useEffect, useMemo, useRef, useState } from 'react';
import QRCode from 'qrcode';
import {
  AlertTriangle,
  Award,
  Calendar,
  Check,
  ClipboardPaste,
  Copy,
  Download,
  ExternalLink,
  Gift,
  MapPin,
  MessageCircle,
  Plus,
  QrCode,
  ShieldAlert,
  SlidersHorizontal,
  Trash2,
  TrendingUp,
  UserCheck,
  Users,
} from 'lucide-react';
import { useApp } from '../store/AppContext';
import type {
  BeforeAfterPair,
  BookingRequest,
  DayOfWeek,
  Lead,
  LeadObjection,
  LeadStage,
  OutreachTemplateKind,
} from '../types/domain';
import {
  compressPhotoFile,
  DAY_LABELS,
  DAYS_ORDERED,
  formatFriendlyDate,
  formatWhatsAppUrl,
  formatZAR,
  getSAHourMinute,
  getTodayISO,
} from '../utils/format';
import {
  buildMonthlyShareSummary,
  buildOutreachQueue,
  computeGrowthFunnelAndAttribution,
  computeStreetTakeover,
  getReferrerCreditedCountInMonth,
  LEAD_MAIN_COLUMNS,
  LEAD_SIDE_LANES,
  OBJECTION_LABELS,
  OBJECTION_REPLIES,
} from '../utils/growth';
import { CATEGORY_LABELS } from '../utils/pricing';
import {
  BottomSheet,
  Button,
  EmptyState,
  InsetGroup,
  InsetRow,
  PageHeader,
  SegmentedControl,
  SelectableChips,
  Stat,
  StatusBadge,
  Stepper,
  Switch,
} from '../components/ui';

export type GrowthSubTab =
  | 'leads'
  | 'queue'
  | 'funnel'
  | 'referrals'
  | 'streets'
  | 'social'
  | 'campaigns';

interface GrowthScreenProps {
  onBack?: () => void;
  backLabel?: string;
  onOpenClientsTab?: () => void;
  onOpenBookingPreview?: () => void;
  onApproveRequestToBook?: (clientId: string, req: BookingRequest) => void;
  initialTab?: GrowthSubTab;
}

function downloadDataUrl(filename: string, dataUrl: string) {
  const a = document.createElement('a');
  a.href = dataUrl;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}

function loadImg(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Image load failed'));
    img.src = src;
  });
}

export const GrowthScreen: React.FC<GrowthScreenProps> = ({
  onBack,
  backLabel = 'Insights',
  onOpenClientsTab,
  onOpenBookingPreview,
  onApproveRequestToBook,
  initialTab = 'leads',
}) => {
  const {
    state,
    addLead,
    bulkImportLeads,
    moveLeadStage,
    recordOutreachSent,
    recordLeadReply,
    markLeadOptedOut,
    convertLeadToClient,
    updateOutreachTemplate,
    updateGrowthSettings,
    createReferralEntry,
    markReferralThankYouSent,
    approveBookingRequest,
    declineBookingRequest,
    toggleCampaignChecklistItem,
    updateCampaign,
    addCampaign,
    addBeforeAfterPair,
    updateBeforeAfterPair,
    deleteBeforeAfterPair,
    updatePosterVariant,
    showToast,
  } = useApp();

  const isStaff = state.settings.active_role === 'staff';
  const [tab, setTab] = useState<GrowthSubTab>(initialTab);
  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);
  const { dateISO: todayISO, hour: saHour, hhmm: saHHMM } = getSAHourMinute();
  const currentMonthYM = todayISO.slice(0, 7);
  const gs = state.settings.growth_settings;

  // Leads state
  const [leadViewMode, setLeadViewMode] = useState<'kanban' | 'list'>('kanban');
  const [draggedLeadId, setDraggedLeadId] = useState<string | null>(null);
  const [selectedLeadId, setSelectedLeadId] = useState<string | null>(null);
  const [replyObjection, setReplyObjection] = useState<LeadObjection>('none');
  const [addLeadOpen, setAddLeadOpen] = useState(false);
  const [newLeadName, setNewLeadName] = useState('');
  const [newLeadPhone, setNewLeadPhone] = useState('');
  const [newLeadStreetId, setNewLeadStreetId] = useState(state.streets[0]?.id ?? '');
  const [newLeadVehicle, setNewLeadVehicle] = useState('');
  const [newLeadConsent, setNewLeadConsent] = useState('Estate directory / neighbour');
  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulkText, setBulkText] = useState('');
  const [bulkSummary, setBulkSummary] = useState<string | null>(null);

  // Queue state
  const [queueStreet, setQueueStreet] = useState<string>('all');
  const [queueTemplateId, setQueueTemplateId] = useState<OutreachTemplateKind>('intro');
  const [editingTemplateId, setEditingTemplateId] = useState<OutreachTemplateKind | null>(null);

  // Referrals modal
  const [logRefOpen, setLogRefOpen] = useState(false);
  const [refClientId, setRefClientId] = useState(state.clients[0]?.id ?? '');
  const [refFriendName, setRefFriendName] = useState('');
  const [refFriendPhone, setRefFriendPhone] = useState('');

  // Social proof & QR state
  const [selectedPairId, setSelectedPairId] = useState<string>(
    state.before_after_pairs[0]?.id ?? '',
  );
  const [sliderPct, setSliderPct] = useState(50);
  const [addPairOpen, setAddPairOpen] = useState(false);
  const [pairTitle, setPairTitle] = useState('');
  const [pairBefore, setPairBefore] = useState('');
  const [pairAfter, setPairAfter] = useState('');
  const [pairConsent, setPairConsent] = useState(false);
  const [pairBlurred, setPairBlurred] = useState(false);

  const [qrMode, setQrMode] = useState<'whatsapp' | 'booking'>('whatsapp');
  const [qrPrefillText, setQrPrefillText] = useState(
    'Hi Asher, I saw your poster in the estate and would like to book a wash!',
  );
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [activePosterId, setActivePosterId] = useState(
    state.poster_variants[0]?.id ?? 'pst_2027_main',
  );

  // Campaign modal
  const [addCampaignOpen, setAddCampaignOpen] = useState(false);
  const [cmpTitle, setCmpTitle] = useState('');
  const [cmpDateRange, setCmpDateRange] = useState('');
  const [cmpPhaseTag, setCmpPhaseTag] = useState('Seasonal');
  const [cmpTarget, setCmpTarget] = useState('');

  const beforeFileRef = useRef<HTMLInputElement>(null);
  const afterFileRef = useRef<HTMLInputElement>(null);

  const selectedLead = useMemo(
    () => state.leads.find((l) => l.id === selectedLeadId) ?? null,
    [selectedLeadId, state.leads],
  );

  useEffect(() => {
    if (selectedLead) {
      setReplyObjection(selectedLead.objection ?? 'none');
    }
  }, [selectedLead]);

  const activeTemplate = useMemo(
    () =>
      state.outreach_templates.find((t) => t.id === queueTemplateId) ??
      state.outreach_templates[0],
    [queueTemplateId, state.outreach_templates],
  );

  const queueResult = useMemo(
    () =>
      buildOutreachQueue({
        leads: state.leads,
        template: activeTemplate,
        streetFilter: queueStreet,
        dailyCap: gs?.daily_send_cap ?? 8,
        settings: state.settings,
        todayISO,
        saHour,
        saHHMM,
      }),
    [activeTemplate, gs?.daily_send_cap, queueStreet, saHHMM, saHour, state.leads, state.settings, todayISO],
  );

  const funnelStats = useMemo(
    () =>
      computeGrowthFunnelAndAttribution({
        leads: state.leads,
        clients: state.clients,
        jobs: state.jobs,
        settings: state.settings,
      }),
    [state.clients, state.jobs, state.leads, state.settings],
  );

  const streetTakeover = useMemo(
    () => computeStreetTakeover(state.streets, state.clients),
    [state.clients, state.streets],
  );

  const pendingRequests = useMemo(
    () => state.booking_requests.filter((r) => r.status === 'pending'),
    [state.booking_requests],
  );

  const monthlyShareSummary = useMemo(
    () =>
      buildMonthlyShareSummary(
        state.jobs,
        state.clients,
        currentMonthYM,
        state.settings.business_name,
      ),
    [currentMonthYM, state.clients, state.jobs, state.settings.business_name],
  );

  // Build QR code URL and PNG
  const qrTargetUrl = useMemo(() => {
    if (qrMode === 'whatsapp') {
      return formatWhatsAppUrl(state.settings.whatsapp_number, qrPrefillText);
    }
    const base =
      typeof window !== 'undefined'
        ? `${window.location.origin}${window.location.pathname}`
        : 'https://example.com/';
    return `${base}?book=1`;
  }, [qrMode, qrPrefillText, state.settings.whatsapp_number]);

  useEffect(() => {
    let active = true;
    QRCode.toDataURL(qrTargetUrl, {
      width: 480,
      margin: 2,
      color: { dark: '#1D1D1F', light: '#FFFFFF' },
    })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        if (active) setQrDataUrl('');
      });
    return () => {
      active = false;
    };
  }, [qrTargetUrl]);

  // Top connectors leaderboard for referrals
  const topConnectors = useMemo(() => {
    return state.clients
      .map((c) => {
        const recs = state.referrals.filter((r) => r.referrer_client_id === c.id);
        const credited = recs.filter((r) => r.status === 'credited').length;
        const monthCredited = getReferrerCreditedCountInMonth(
          state.referrals,
          c.id,
          currentMonthYM,
        );
        return {
          client: c,
          totalReferred: recs.length,
          credited,
          monthCredited,
        };
      })
      .filter((x) => x.totalReferred > 0)
      .sort((a, b) => b.credited - a.credited || b.totalReferred - a.totalReferred);
  }, [currentMonthYM, state.clients, state.referrals]);

  // Completed jobs that actually have both before & after photos so owner can import directly
  const jobsWithBeforeAfter = useMemo(
    () =>
      state.jobs.filter(
        (j) =>
          j.status === 'done' &&
          (j.photos_before?.length ?? 0) > 0 &&
          (j.photos_after?.length ?? 0) > 0,
      ),
    [state.jobs],
  );

  const activePair: BeforeAfterPair | null = useMemo(
    () =>
      state.before_after_pairs.find((p) => p.id === selectedPairId) ??
      state.before_after_pairs[0] ??
      null,
    [selectedPairId, state.before_after_pairs],
  );

  // Canvas generators for Social Proof exports
  const handleExportCollagePng = async (pair: BeforeAfterPair) => {
    try {
      const [bImg, aImg] = await Promise.all([
        loadImg(pair.before_photo),
        loadImg(pair.after_photo),
      ]);
      const canvas = document.createElement('canvas');
      canvas.width = 1080;
      canvas.height = 640;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      // Draw Before left & After right
      ctx.drawImage(bImg, 24, 68, 504, 468);
      ctx.drawImage(aImg, 552, 68, 504, 468);

      ctx.fillStyle = '#1D1D1F';
      ctx.font = 'bold 26px -apple-system, sans-serif';
      ctx.fillText(pair.title || state.settings.business_name, 24, 44);

      ctx.fillStyle = 'rgba(29,29,31,0.78)';
      ctx.fillRect(38, 82, 114, 38);
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '600 18px -apple-system, sans-serif';
      ctx.fillText('BEFORE', 56, 107);

      ctx.fillStyle = '#007AFF';
      ctx.fillRect(566, 82, 104, 38);
      ctx.fillStyle = '#FFFFFF';
      ctx.fillText('AFTER', 586, 107);

      ctx.fillStyle = '#6E6E73';
      ctx.font = '500 20px -apple-system, sans-serif';
      ctx.fillText(
        `${state.settings.business_name} · ${state.settings.estate_name} · WhatsApp ${state.settings.whatsapp_number}`,
        24,
        595,
      );

      downloadDataUrl(`before-after-${todayISO}.png`, canvas.toDataURL('image/png'));
      showToast('2-up collage saved as PNG');
    } catch {
      showToast('Could not generate collage from these photos');
    }
  };

  const handleExportSliderPng = async (pair: BeforeAfterPair) => {
    try {
      const [bImg, aImg] = await Promise.all([
        loadImg(pair.before_photo),
        loadImg(pair.after_photo),
      ]);
      const canvas = document.createElement('canvas');
      canvas.width = 1080;
      canvas.height = 810;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const splitX = Math.round((sliderPct / 100) * canvas.width);
      ctx.drawImage(aImg, 0, 0, canvas.width, canvas.height);
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, splitX, canvas.height);
      ctx.clip();
      ctx.drawImage(bImg, 0, 0, canvas.width, canvas.height);
      ctx.restore();

      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.moveTo(splitX, 0);
      ctx.lineTo(splitX, canvas.height);
      ctx.stroke();

      ctx.fillStyle = 'rgba(0,0,0,0.6)';
      ctx.fillRect(24, 24, 120, 42);
      ctx.fillRect(canvas.width - 144, 24, 120, 42);
      ctx.fillStyle = '#FFFFFF';
      ctx.font = 'bold 20px -apple-system, sans-serif';
      ctx.fillText('BEFORE', 42, 52);
      ctx.fillText('AFTER', canvas.width - 118, 52);

      downloadDataUrl(`split-compare-${todayISO}.png`, canvas.toDataURL('image/png'));
      showToast('Split comparison saved as PNG');
    } catch {
      showToast('Could not export comparison');
    }
  };

  const handleExportMonthlyShareCardPng = () => {
    const canvas = document.createElement('canvas');
    canvas.width = 1080;
    canvas.height = 1080;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const grad = ctx.createLinearGradient(0, 0, 1080, 1080);
    grad.addColorStop(0, '#007AFF');
    grad.addColorStop(1, '#1D4ED8');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 1080, 1080);

    ctx.fillStyle = 'rgba(255,255,255,0.14)';
    ctx.beginPath();
    ctx.arc(920, 180, 260, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#FFFFFF';
    ctx.font = '600 32px -apple-system, sans-serif';
    ctx.fillText(state.settings.estate_name.toUpperCase(), 80, 130);

    ctx.font = 'bold 54px -apple-system, sans-serif';
    ctx.fillText(state.settings.business_name, 80, 210);

    ctx.font = 'bold 200px -apple-system, sans-serif';
    ctx.fillText(String(monthlyShareSummary.carsWashed), 80, 490);
    ctx.font = '600 44px -apple-system, sans-serif';
    ctx.fillText(
      monthlyShareSummary.carsWashed === 1 ? 'Car washed this month' : 'Cars washed this month',
      80,
      565,
    );

    if (monthlyShareSummary.newRegulars > 0) {
      ctx.font = '600 38px -apple-system, sans-serif';
      ctx.fillStyle = '#D1FAE5';
      ctx.fillText(
        `+ ${monthlyShareSummary.newRegulars} new regular ${
          monthlyShareSummary.newRegulars === 1 ? 'neighbour' : 'neighbours'
        }`,
        80,
        660,
      );
    }

    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.font = '500 32px -apple-system, sans-serif';
    ctx.fillText('Hand wash & interior refresh at your gate', 80, 880);
    ctx.fillText(`WhatsApp ${state.settings.whatsapp_number}`, 80, 940);

    downloadDataUrl(`monthly-totals-${currentMonthYM}.png`, canvas.toDataURL('image/png'));
    showToast('Monthly totals card saved (no client names)');
  };

  const handleExport916StatusPng = () => {
    const canvas = document.createElement('canvas');
    canvas.width = 1080;
    canvas.height = 1920;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.fillStyle = '#F5F7FB';
    ctx.fillRect(0, 0, 1080, 1920);
    ctx.fillStyle = '#007AFF';
    ctx.fillRect(0, 0, 1080, 560);

    ctx.fillStyle = '#FFFFFF';
    ctx.font = '600 36px -apple-system, sans-serif';
    ctx.fillText(state.settings.estate_name.toUpperCase(), 80, 180);
    ctx.font = 'bold 74px -apple-system, sans-serif';
    ctx.fillText(state.settings.business_name, 80, 290);
    ctx.font = '500 38px -apple-system, sans-serif';
    ctx.fillText(state.settings.tagline, 80, 380);

    const statusCopy =
      state.poster_variants.find((p) => p.id === activePosterId)?.copy ??
      state.poster_variants[0]?.copy ??
      '';
    const lines = statusCopy.split('\n');
    ctx.fillStyle = '#1D1D1F';
    ctx.font = '500 38px -apple-system, sans-serif';
    let y = 690;
    for (const rawLine of lines) {
      if (!rawLine.trim()) {
        y += 28;
        continue;
      }
      ctx.fillText(rawLine.slice(0, 44), 80, y);
      y += 62;
    }

    ctx.fillStyle = '#007AFF';
    ctx.font = 'bold 44px -apple-system, sans-serif';
    ctx.fillText(`WhatsApp: ${state.settings.whatsapp_number}`, 80, 1780);

    downloadDataUrl(`whatsapp-status-${todayISO}.png`, canvas.toDataURL('image/png'));
    showToast('9:16 Status card downloaded');
  };

  const buildObjectionMessage = (lead: Lead, tone: 'short' | 'warmer'): string => {
    if (replyObjection === 'none') {
      return `Awesome, thanks ${lead.name.split(/\s+/)[0]}! Which day and time window works best for you?`;
    }
    const tpl = OBJECTION_REPLIES[replyObjection][tone];
    return tpl
      .replace(/\{first_name\}/g, lead.name.split(/\s+/)[0] || 'neighbour')
      .replace(/\{estate\}/g, state.settings.estate_name)
      .replace(/\{reg_small\}/g, 'R180')
      .replace(/\{reg_bakkie\}/g, 'R230');
  };

  const copyText = async (text: string, msg = 'Copied') => {
    try {
      await navigator.clipboard.writeText(text);
      showToast(msg);
    } catch {
      showToast('Copy not supported here — select text manually');
    }
  };

  const bookingBaseUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}${window.location.pathname}`
      : 'https://example.com/';

  if (isStaff) return null;

  return (
    <div className="min-h-[100dvh] bg-[var(--bg-grouped)] pb-28 md:pb-12 animate-ios-slide">
      <PageHeader
        title="Growth"
        backLabel={onBack ? backLabel : undefined}
        onBack={onBack}
        rightAction={
          tab === 'leads' ? (
            <button
              type="button"
              onClick={() => setAddLeadOpen(true)}
              className="min-h-[44px] px-2 text-[#007AFF] text-[16px] font-medium inline-flex items-center gap-1"
            >
              <Plus className="w-5 h-5" />
              <span>Lead</span>
            </button>
          ) : undefined
        }
      />

      <div className="px-4 max-w-[960px] mx-auto space-y-5">
        {/* Top Sub-tabs */}
        <div className="flex gap-2 overflow-x-auto no-scrollbar pb-0.5">
          {(
            [
              { key: 'leads', label: `Leads (${state.leads.length})` },
              {
                key: 'queue',
                label:
                  queueResult.items.length > 0 ? `Queue (${queueResult.items.length})` : 'Queue',
              },
              { key: 'funnel', label: 'Funnel' },
              { key: 'referrals', label: `Referrals (${state.referrals.length})` },
              {
                key: 'streets',
                label:
                  pendingRequests.length > 0
                    ? `Requests (${pendingRequests.length})`
                    : 'Streets & Requests',
              },
              { key: 'social', label: 'Social & QR' },
              { key: 'campaigns', label: 'Calendar' },
            ] as { key: GrowthSubTab; label: string }[]
          ).map((item) => {
            const active = tab === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => setTab(item.key)}
                className={`h-[36px] px-3.5 rounded-[10px] text-[14px] font-medium whitespace-nowrap shrink-0 transition-colors ${
                  active
                    ? 'bg-[#007AFF] text-white'
                    : 'bg-[var(--bg-surface)] hairline-all text-[var(--text-primary)]'
                }`}
              >
                {item.label}
              </button>
            );
          })}
        </div>

        {/* ============================================================
            TAB 1: LEAD TRACKER (KANBAN & LIST + BULK PASTE)
            ============================================================ */}
        {tab === 'leads' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="w-44">
                <SegmentedControl
                  value={leadViewMode}
                  onChange={setLeadViewMode}
                  options={[
                    { value: 'kanban', label: 'Board' },
                    { value: 'list', label: 'List' },
                  ]}
                />
              </div>
              <div className="flex items-center gap-2">
                <Button
                  variant="tinted"
                  className="!h-[38px] !px-3 !text-[14px]"
                  icon={<ClipboardPaste className="w-4 h-4" />}
                  onClick={() => {
                    setBulkSummary(null);
                    setBulkOpen(true);
                  }}
                >
                  Bulk paste
                </Button>
                <Button
                  variant="tinted"
                  className="!h-[38px] !px-3 !text-[14px]"
                  icon={<Plus className="w-4 h-4" />}
                  onClick={() => setAddLeadOpen(true)}
                >
                  Add
                </Button>
              </div>
            </div>

            {state.leads.length === 0 ? (
              <div className="bg-[var(--bg-surface)] rounded-[16px] hairline-all">
                <EmptyState
                  illustration={<Users className="w-10 h-10 text-[#007AFF]" strokeWidth={1.5} />}
                  sentence="Add estate leads one by one or paste rows of name, phone and street."
                  buttonLabel="Bulk paste leads"
                  onAction={() => setBulkOpen(true)}
                />
              </div>
            ) : leadViewMode === 'kanban' ? (
              <div className="space-y-4">
                {/* Main 5 Kanban Columns */}
                <div className="flex gap-3 overflow-x-auto pb-2 snap-x">
                  {LEAD_MAIN_COLUMNS.map((col) => {
                    const colLeads = state.leads.filter((l) => l.stage === col.stage);
                    return (
                      <div
                        key={col.stage}
                        onDragOver={(e) => e.preventDefault()}
                        onDrop={() => {
                          if (draggedLeadId) {
                            moveLeadStage(draggedLeadId, col.stage);
                            setDraggedLeadId(null);
                          }
                        }}
                        className="w-[248px] shrink-0 snap-start rounded-[16px] bg-[var(--bg-surface)] hairline-all p-3 space-y-2.5"
                      >
                        <div className="flex items-center justify-between px-0.5">
                          <span className="text-[14px] font-semibold text-[var(--text-primary)]">
                            {col.label}
                          </span>
                          <span className="text-[12px] font-semibold tabular-nums text-[var(--text-secondary)]">
                            {colLeads.length}
                          </span>
                        </div>
                        <div className="space-y-2 min-h-[72px]">
                          {colLeads.length === 0 ? (
                            <div className="p-3 rounded-[12px] bg-[var(--bg-secondary)]/50 text-[12px] text-[var(--text-tertiary)] text-center">
                              Drop card here
                            </div>
                          ) : (
                            colLeads.map((lead) => (
                              <div
                                key={lead.id}
                                draggable
                                onDragStart={() => setDraggedLeadId(lead.id)}
                                onClick={() => setSelectedLeadId(lead.id)}
                                className="p-3 rounded-[12px] bg-[var(--bg-secondary)] cursor-pointer active:scale-[0.99] transition-transform space-y-1.5"
                              >
                                <div className="flex items-start justify-between gap-2">
                                  <span className="text-[14px] font-semibold text-[var(--text-primary)] truncate">
                                    {lead.name}
                                  </span>
                                  {lead.is_existing_client && (
                                    <StatusBadge label="Client" tone="blue" />
                                  )}
                                </div>
                                <div className="text-[12px] text-[var(--text-secondary)] truncate">
                                  {lead.street || 'Ailanto Estate'} · {lead.phone}
                                </div>
                                {lead.follow_up_date && lead.stage === 'texted' && (
                                  <div className="text-[11px] font-medium text-[#FF9500] tabular-nums">
                                    Follow-up {formatFriendlyDate(lead.follow_up_date)}
                                  </div>
                                )}
                                {lead.objection && lead.objection !== 'none' && (
                                  <div className="text-[11px] text-[#007AFF]">
                                    Tag: {OBJECTION_LABELS[lead.objection]}
                                  </div>
                                )}
                              </div>
                            ))
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* 3 Side Lanes */}
                <InsetGroup header="Side lanes (drag or tap a lead to move)">
                  {LEAD_SIDE_LANES.map((lane) => {
                    const laneLeads = state.leads.filter((l) => l.stage === lane.stage);
                    return (
                      <div
                        key={lane.stage}
                        onDragOver={(e) => e.preventDefault()}
                        onDrop={() => {
                          if (draggedLeadId) {
                            moveLeadStage(draggedLeadId, lane.stage);
                            setDraggedLeadId(null);
                          }
                        }}
                        className="p-3.5 bg-[var(--bg-surface)] space-y-2"
                      >
                        <div className="flex items-center justify-between">
                          <span className="text-[14px] font-semibold text-[var(--text-primary)]">
                            {lane.label}
                          </span>
                          <StatusBadge
                            label={String(laneLeads.length)}
                            tone={lane.stage === 'opted_out' ? 'red' : 'neutral'}
                          />
                        </div>
                        {laneLeads.length > 0 && (
                          <div className="flex flex-wrap gap-2">
                            {laneLeads.map((lead) => (
                              <button
                                key={lead.id}
                                type="button"
                                onClick={() => setSelectedLeadId(lead.id)}
                                className="px-2.5 py-1.5 rounded-[10px] bg-[var(--bg-secondary)] text-[13px] text-[var(--text-primary)]"
                              >
                                {lead.name} · {lead.street}
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </InsetGroup>
              </div>
            ) : (
              <InsetGroup>
                {state.leads.map((lead) => (
                  <InsetRow
                    key={lead.id}
                    title={lead.name}
                    subtitle={`${lead.street || 'Estate'} · ${lead.phone}${
                      lead.is_existing_client ? ' · Already a client' : ''
                    }`}
                    rightControl={
                      <StatusBadge
                        label={
                          [...LEAD_MAIN_COLUMNS, ...LEAD_SIDE_LANES].find(
                            (c) => c.stage === lead.stage,
                          )?.label ?? lead.stage
                        }
                        tone={
                          lead.stage === 'opted_out'
                            ? 'red'
                            : lead.stage === 'client' || lead.stage === 'booked'
                            ? 'green'
                            : lead.stage === 'replied'
                            ? 'blue'
                            : 'neutral'
                        }
                      />
                    }
                    chevron
                    onClick={() => setSelectedLeadId(lead.id)}
                  />
                ))}
              </InsetGroup>
            )}
          </div>
        )}

        {/* ============================================================
            TAB 2: OUTREACH BATCH PLANNER & TEMPLATES / A/B TESTING
            ============================================================ */}
        {tab === 'queue' && (
          <div className="space-y-5">
            <InsetGroup
              header="Outreach batch settings"
              footer={`Quiet hours enforced: no messages queued before ${String(
                gs.quiet_hours_end,
              ).padStart(2, '0')}:00 or at/after ${String(gs.quiet_hours_start).padStart(
                2,
                '0',
              )}:00. Max ONE follow-up per lead.`}
            >
              <div className="p-4 bg-[var(--bg-surface)] space-y-3.5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label className="block">
                    <span className="block mb-1 text-[13px] text-[var(--text-secondary)]">
                      Street
                    </span>
                    <select
                      value={queueStreet}
                      onChange={(e) => setQueueStreet(e.target.value)}
                      className="w-full h-[42px] px-3 rounded-[10px] bg-[var(--bg-secondary)] text-[15px]"
                    >
                      <option value="all">All streets</option>
                      {state.streets.map((s) => (
                        <option key={s.id} value={s.name}>
                          {s.name}
                        </option>
                      ))}
                    </select>
                  </label>

                  <div>
                    <span className="block mb-1 text-[13px] text-[var(--text-secondary)]">
                      Daily send cap ({queueResult.sentTodayCount} sent today)
                    </span>
                    <Stepper
                      value={gs.daily_send_cap}
                      onChange={(v) => updateGrowthSettings({ daily_send_cap: v })}
                      min={1}
                      max={25}
                      step={1}
                      formatValue={(v) => `${v}/day`}
                    />
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="text-[13px] text-[var(--text-secondary)]">Template</div>
                  <SelectableChips
                    options={state.outreach_templates.map((t) => ({
                      value: t.id,
                      label: t.label,
                    }))}
                    value={queueTemplateId}
                    onChange={setQueueTemplateId}
                  />
                </div>

                {/* Suggested Send Window (Sun–Thu 17:30–19:30 editable) */}
                <div className="pt-2 hairline-t space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[13px] text-[var(--text-secondary)]">
                      Suggested send window
                    </span>
                    <StatusBadge
                      label={
                        queueResult.quietHoursActive
                          ? 'Quiet hours active'
                          : queueResult.inSuggestedWindow
                          ? 'In send window'
                          : `${gs.send_window_start}–${gs.send_window_end}`
                      }
                      tone={
                        queueResult.quietHoursActive
                          ? 'red'
                          : queueResult.inSuggestedWindow
                          ? 'green'
                          : 'orange'
                      }
                    />
                  </div>
                  <SelectableChips
                    mode="multi"
                    options={DAYS_ORDERED.map((d) => ({ value: d, label: DAY_LABELS[d].short }))}
                    value={gs.send_window_days}
                    onChange={(days: DayOfWeek[]) =>
                      updateGrowthSettings({ send_window_days: days })
                    }
                  />
                  <div className="grid grid-cols-2 gap-2.5">
                    <label className="block">
                      <span className="block mb-1 text-[12px] text-[var(--text-secondary)]">
                        Window starts
                      </span>
                      <input
                        type="time"
                        value={gs.send_window_start}
                        onChange={(e) =>
                          updateGrowthSettings({ send_window_start: e.target.value })
                        }
                        className="w-full h-[38px] px-3 rounded-[10px] bg-[var(--bg-secondary)] text-[14px] tabular-nums"
                      />
                    </label>
                    <label className="block">
                      <span className="block mb-1 text-[12px] text-[var(--text-secondary)]">
                        Window ends
                      </span>
                      <input
                        type="time"
                        value={gs.send_window_end}
                        onChange={(e) =>
                          updateGrowthSettings({ send_window_end: e.target.value })
                        }
                        className="w-full h-[38px] px-3 rounded-[10px] bg-[var(--bg-secondary)] text-[14px] tabular-nums"
                      />
                    </label>
                  </div>
                </div>
              </div>
            </InsetGroup>

            {/* Daily Send Queue */}
            <InsetGroup
              header={`Today’s outreach queue (${queueResult.items.length} of ${queueResult.remainingCap} slots left)`}
            >
              {queueResult.quietHoursActive ? (
                <div className="p-4 bg-[var(--bg-surface)] flex items-start gap-3">
                  <ShieldAlert className="w-5 h-5 text-[#FF3B30] shrink-0 mt-0.5" />
                  <div className="text-[14px] text-[var(--text-primary)]">
                    Quiet hours are active ({saHHMM} SA time). Messages are blocked before 08:00 and after 20:00 so neighbours are never disturbed.
                  </div>
                </div>
              ) : queueResult.items.length === 0 ? (
                <div className="p-4 bg-[var(--bg-surface)] text-[14px] text-[var(--text-secondary)]">
                  {queueResult.remainingCap <= 0
                    ? 'Daily cap reached for today — great pace!'
                    : queueTemplateId === 'followup'
                    ? 'No leads due for a follow-up right now (remember: max 1 follow-up per lead, 5–7 days after intro).'
                    : 'No uncontacted leads match this street filter.'}
                </div>
              ) : (
                queueResult.items.map((item) => (
                  <div key={item.lead.id} className="p-4 bg-[var(--bg-surface)] space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="text-[16px] font-semibold text-[var(--text-primary)]">
                          {item.lead.name}
                        </div>
                        <div className="text-[13px] text-[var(--text-secondary)]">
                          {item.lead.street || 'Estate'} · {item.lead.phone}
                        </div>
                      </div>
                      <StatusBadge label={`Variant ${item.variant}`} tone="blue" />
                    </div>

                    <div className="p-2.5 rounded-[10px] bg-[var(--bg-secondary)] text-[13px] text-[var(--text-primary)]">
                      {item.messageText}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <a
                        href={formatWhatsAppUrl(item.lead.phone, item.messageText)}
                        target="_blank"
                        rel="noreferrer"
                        className="h-[38px] px-3.5 rounded-[10px] bg-[#34C759] text-white text-[14px] font-semibold inline-flex items-center gap-1.5"
                      >
                        <MessageCircle className="w-4 h-4" />
                        <span>Open WhatsApp</span>
                      </a>
                      <Button
                        variant="tinted"
                        className="!h-[38px] !px-3.5 !text-[14px]"
                        icon={<Check className="w-4 h-4" />}
                        onClick={() =>
                          recordOutreachSent(item.lead.id, queueTemplateId, item.variant)
                        }
                      >
                        Sent
                      </Button>
                      <Button
                        variant="plain"
                        className="!h-[38px] !px-2.5 !text-[13px] text-[#FF3B30]"
                        onClick={() => markLeadOptedOut(item.lead.id)}
                      >
                        Opt out
                      </Button>
                    </div>
                  </div>
                ))
              )}
            </InsetGroup>

            {/* Templates & A/B Comparison */}
            <InsetGroup
              header="Templates and A/B testing"
              footer="Queue alternates Variant A and B automatically and compares reply rates."
            >
              {state.outreach_templates.map((tpl) => {
                const perf = funnelStats.templatePerf.find((p) => p.templateId === tpl.id);
                const isEditing = editingTemplateId === tpl.id;
                return (
                  <div key={tpl.id} className="p-4 bg-[var(--bg-surface)] space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <div className="text-[15px] font-semibold text-[var(--text-primary)]">
                          {tpl.label}
                        </div>
                        <div className="text-[12px] text-[var(--text-secondary)] tabular-nums">
                          A: {perf?.rateA ?? 0}% ({perf?.repliedA ?? 0}/{perf?.sendsA ?? 0}) · B:{' '}
                          {perf?.rateB ?? 0}% ({perf?.repliedB ?? 0}/{perf?.sendsB ?? 0})
                        </div>
                      </div>
                      <Button
                        variant="plain"
                        className="!h-[34px] !px-2.5 !text-[14px]"
                        onClick={() => setEditingTemplateId(isEditing ? null : tpl.id)}
                      >
                        {isEditing ? 'Done' : 'Edit'}
                      </Button>
                    </div>

                    {isEditing && (
                      <div className="space-y-2.5 pt-1">
                        <label className="block">
                          <span className="block mb-1 text-[12px] text-[var(--text-secondary)]">
                            Variant A
                          </span>
                          <textarea
                            rows={2}
                            value={tpl.variant_a}
                            onChange={(e) =>
                              updateOutreachTemplate(tpl.id, { variant_a: e.target.value })
                            }
                            className="w-full p-2.5 rounded-[10px] bg-[var(--bg-secondary)] text-[14px]"
                          />
                        </label>
                        <label className="block">
                          <span className="block mb-1 text-[12px] text-[var(--text-secondary)]">
                            Variant B
                          </span>
                          <textarea
                            rows={2}
                            value={tpl.variant_b}
                            onChange={(e) =>
                              updateOutreachTemplate(tpl.id, { variant_b: e.target.value })
                            }
                            className="w-full p-2.5 rounded-[10px] bg-[var(--bg-secondary)] text-[14px]"
                          />
                        </label>
                        <div className="text-[12px] text-[var(--text-secondary)]">
                          Fields: {'{first_name}'}, {'{street}'}, {'{estate}'}, {'{vehicle}'}
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </InsetGroup>
          </div>
        )}

        {/* ============================================================
            TAB 3: FUNNEL & ATTRIBUTION
            ============================================================ */}
        {tab === 'funnel' && (
          <div className="space-y-5">
            <InsetGroup header="Outreach funnel">
              <div className="p-4 bg-[var(--bg-surface)] grid grid-cols-2 sm:grid-cols-4 gap-4">
                <Stat value={funnelStats.totalSent} label="Sent" />
                <Stat
                  value={`${funnelStats.totalReplied} (${funnelStats.replyRate}%)`}
                  label="Replied"
                />
                <Stat value={funnelStats.totalBooked} label="Booked" />
                <Stat value={funnelStats.totalRegulars} label="Regulars" />
              </div>
              <InsetRow
                title="Average reply speed"
                subtitle="Target: respond to replies within 30 minutes"
                trailingValue={
                  funnelStats.avgReplySpeedMins !== null
                    ? `${funnelStats.avgReplySpeedMins} min`
                    : '—'
                }
              />
              {funnelStats.bestTemplate && (
                <InsetRow
                  leadingIcon={<TrendingUp className="w-4 h-4" />}
                  leadingIconBg="#34C759"
                  title="Best template"
                  trailingValue={`${
                    state.outreach_templates.find(
                      (t) => t.id === funnelStats.bestTemplate?.templateId,
                    )?.label ?? funnelStats.bestTemplate.templateId
                  } (${funnelStats.bestTemplate.overallRate}%)`}
                />
              )}
              {funnelStats.bestWindow && (
                <InsetRow
                  leadingIcon={<Calendar className="w-4 h-4" />}
                  leadingIconBg="#007AFF"
                  title="Best time window"
                  trailingValue={`${funnelStats.bestWindow.label} (${funnelStats.bestWindow.rate}%)`}
                />
              )}
            </InsetGroup>

            {/* Funnel Slices */}
            {funnelStats.byStreet.length > 0 && (
              <InsetGroup header="Reply rate by street">
                {funnelStats.byStreet.map(([streetName, s]) => {
                  const rate = s.sent > 0 ? Math.round((s.replied / s.sent) * 100) : 0;
                  return (
                    <InsetRow
                      key={streetName}
                      title={streetName}
                      subtitle={`${s.sent} sent · ${s.replied} replied · ${s.booked} booked`}
                      trailingValue={`${rate}%`}
                    />
                  );
                })}
              </InsetGroup>
            )}

            {funnelStats.byWeekday.length > 0 && (
              <InsetGroup header="Reply rate by weekday">
                {funnelStats.byWeekday.map(([day, s]) => {
                  const rate = s.sent > 0 ? Math.round((s.replied / s.sent) * 100) : 0;
                  return (
                    <InsetRow
                      key={day}
                      title={DAY_LABELS[day].full}
                      subtitle={`${s.sent} sent · ${s.replied} replied`}
                      trailingValue={`${rate}%`}
                    />
                  );
                })}
              </InsetGroup>
            )}

            {/* Source Attribution */}
            <InsetGroup
              header="Source attribution"
              footer="Approximate cost per acquisition sums intro discounts, referral credits and estimated outreach time."
            >
              {funnelStats.bySource.map((row) => (
                <InsetRow
                  key={row.source}
                  title={row.label}
                  subtitle={`${row.clientCount} ${
                    row.clientCount === 1 ? 'client' : 'clients'
                  } · Avg LTV ${formatZAR(row.avgLtv)} · Approx CPA ${formatZAR(row.cpa)}`}
                  trailingValue={formatZAR(row.revenue)}
                />
              ))}
            </InsetGroup>
          </div>
        )}

        {/* ============================================================
            TAB 4: REFERRAL ENGINE (R30 + R30, MAX 3/MONTH)
            ============================================================ */}
        {tab === 'referrals' && (
          <div className="space-y-5">
            <InsetGroup
              header="Referral rules"
              footer="Both the new neighbour and the referrer receive R30 when the new neighbour’s first wash is booked with referral credit."
            >
              <InsetRow
                title="Credit both sides"
                trailingValue={formatZAR(state.settings.referral_credit_amount)}
              />
              <InsetRow
                title="Monthly cap per referrer"
                subtitle="Maximum credited referrals per calendar month"
                rightControl={
                  <Stepper
                    value={gs.referral_monthly_cap}
                    onChange={(v) => updateGrowthSettings({ referral_monthly_cap: v })}
                    min={1}
                    max={10}
                    step={1}
                    formatValue={(v) => `${v}/mo`}
                  />
                }
              />
              <div className="p-3.5 bg-[var(--bg-surface)]">
                <Button
                  variant="tinted"
                  fullWidth
                  icon={<Plus className="w-4 h-4" />}
                  onClick={() => {
                    setRefClientId(state.clients[0]?.id ?? '');
                    setRefFriendName('');
                    setRefFriendPhone('');
                    setLogRefOpen(true);
                  }}
                >
                  Log referral share
                </Button>
              </div>
            </InsetGroup>

            {/* Shareable Client Links */}
            <InsetGroup header="Client referral codes & share links">
              {state.clients.length === 0 ? (
                <InsetRow title="Add clients first to generate referral links" />
              ) : (
                state.clients.slice(0, 8).map((c) => {
                  const refMsg = `Hi Asher, ${c.full_name} referred me, code ${c.referral_code}`;
                  const waShareHref = formatWhatsAppUrl(state.settings.whatsapp_number, refMsg);
                  const bookShareHref = `${bookingBaseUrl}?book=1&ref=${encodeURIComponent(
                    c.referral_code,
                  )}`;
                  const monthCredited = getReferrerCreditedCountInMonth(
                    state.referrals,
                    c.id,
                    currentMonthYM,
                  );
                  return (
                    <div key={c.id} className="p-4 bg-[var(--bg-surface)] space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <div>
                          <div className="text-[15px] font-semibold text-[var(--text-primary)]">
                            {c.full_name}
                          </div>
                          <div className="text-[12px] text-[var(--text-secondary)] tabular-nums">
                            Code {c.referral_code} · Credit {formatZAR(c.credit_balance ?? 0)} ·{' '}
                            {monthCredited}/{gs.referral_monthly_cap} this month
                          </div>
                        </div>
                        <Button
                          variant="tinted"
                          className="!h-[34px] !px-2.5 !text-[12px]"
                          icon={<Copy className="w-3.5 h-3.5" />}
                          onClick={() =>
                            copyText(
                              `${c.preferred_name}’s referral link for ${state.settings.business_name} (R${state.settings.referral_credit_amount} off): ${waShareHref} or request online: ${bookShareHref}`,
                              `Copied ${c.preferred_name}’s referral link`,
                            )
                          }
                        >
                          Copy link
                        </Button>
                      </div>
                    </div>
                  );
                })
              )}
            </InsetGroup>

            {/* Top Connectors */}
            {topConnectors.length > 0 && (
              <InsetGroup header="Top connectors">
                {topConnectors.map((row) => (
                  <InsetRow
                    key={row.client.id}
                    leadingIcon={<Award className="w-4 h-4" />}
                    leadingIconBg="#FF9500"
                    title={row.client.full_name}
                    subtitle={`${row.credited} credited · ${row.totalReferred} total referrals`}
                    trailingValue={formatZAR(row.client.credit_balance ?? 0)}
                  />
                ))}
              </InsetGroup>
            )}

            {/* Referral Ledger */}
            <InsetGroup header="Referral ledger">
              {state.referrals.length === 0 ? (
                <InsetRow title="No referrals logged yet" />
              ) : (
                state.referrals.map((rec) => {
                  const referrer = state.clients.find((c) => c.id === rec.referrer_client_id);
                  const tone =
                    rec.status === 'credited'
                      ? 'green'
                      : rec.status === 'capped'
                      ? 'orange'
                      : rec.status === 'booked'
                      ? 'blue'
                      : 'neutral';
                  const tyMsg = `Hi ${referrer?.preferred_name ?? 'neighbour'}, quick thank you — ${
                    rec.referee_name
                  } booked their wash with your code ${rec.code_used}! ${
                    rec.status === 'credited'
                      ? `I have added ${formatZAR(rec.credit_amount)} credit to your account.`
                      : 'Appreciate you spreading the word!'
                  }`;
                  return (
                    <div key={rec.id} className="p-4 bg-[var(--bg-surface)] space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="text-[15px] font-semibold text-[var(--text-primary)]">
                            {referrer?.full_name ?? 'Client'} → {rec.referee_name}
                          </div>
                          <div className="text-[12px] text-[var(--text-secondary)] tabular-nums">
                            Code {rec.code_used} · {rec.created_date}
                            {rec.credited_date ? ` · Credited ${rec.credited_date}` : ''}
                          </div>
                        </div>
                        <StatusBadge label={rec.status} tone={tone} />
                      </div>
                      {referrer &&
                        !referrer.do_not_contact &&
                        (rec.status === 'booked' || rec.status === 'credited') && (
                          <div className="flex items-center gap-2">
                            <a
                              href={formatWhatsAppUrl(referrer.phone, tyMsg)}
                              target="_blank"
                              rel="noreferrer"
                              onClick={() => markReferralThankYouSent(rec.id)}
                              className="h-[34px] px-3 rounded-[9px] bg-[#34C759]/12 text-[#248A3D] dark:text-[#34C759] text-[13px] font-medium inline-flex items-center gap-1.5"
                            >
                              <Gift className="w-3.5 h-3.5" />
                              <span>
                                {rec.thank_you_sent ? 'Thank you sent' : 'Send thank you'}
                              </span>
                            </a>
                          </div>
                        )}
                    </div>
                  );
                })
              )}
            </InsetGroup>
          </div>
        )}

        {/* ============================================================
            TAB 5: NEIGHBOUR BOOKING REQUESTS & STREET TAKEOVER TRACKER
            ============================================================ */}
        {tab === 'streets' && (
          <div className="space-y-5">
            <InsetGroup
              header="Public neighbour booking page"
              footer="Share behind your QR code. Submissions always arrive here as requests to approve — never confirmed automatically."
            >
              <div className="p-4 bg-[var(--bg-surface)] flex flex-wrap gap-2">
                {onOpenBookingPreview && (
                  <Button
                    variant="primary"
                    className="flex-1 !h-[42px] !text-[14px]"
                    icon={<ExternalLink className="w-4 h-4" />}
                    onClick={onOpenBookingPreview}
                  >
                    Open booking page preview
                  </Button>
                )}
                <Button
                  variant="tinted"
                  className="!h-[42px] !px-3.5 !text-[14px]"
                  icon={<Copy className="w-4 h-4" />}
                  onClick={() => copyText(`${bookingBaseUrl}?book=1`, 'Booking link copied')}
                >
                  Copy URL
                </Button>
              </div>
            </InsetGroup>

            {/* Pending Requests */}
            <InsetGroup header={`Requests to approve (${pendingRequests.length})`}>
              {pendingRequests.length === 0 ? (
                <InsetRow title="No pending neighbour requests" />
              ) : (
                pendingRequests.map((req) => {
                  const returning = req.recognised_client_id
                    ? state.clients.find((c) => c.id === req.recognised_client_id)
                    : null;
                  const replyText = `Hi ${req.name.split(/\s+/)[0]}, thanks for requesting a ${CATEGORY_LABELS[
                    req.category
                  ].toLowerCase()} wash on ${req.preferred_day} (${
                    req.preferred_time_window
                  })! I can fit you in — does that still suit?`;
                  return (
                    <div key={req.id} className="p-4 bg-[var(--bg-surface)] space-y-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="text-[16px] font-semibold text-[var(--text-primary)]">
                            {req.name}
                          </div>
                          <div className="text-[13px] text-[var(--text-secondary)]">
                            {req.street}
                            {req.stand_number ? ` #${req.stand_number}` : ''} ·{' '}
                            {CATEGORY_LABELS[req.category]}
                            {req.vehicle_make_model ? ` (${req.vehicle_make_model})` : ''}
                          </div>
                          <div className="text-[13px] text-[#007AFF] font-medium tabular-nums mt-0.5">
                            {req.preferred_day} · {req.preferred_time_window} · Est.{' '}
                            {formatZAR(req.estimated_price)}
                          </div>
                        </div>
                        <StatusBadge
                          label={returning ? 'Existing client' : 'New request'}
                          tone={returning ? 'green' : 'blue'}
                        />
                      </div>

                      {req.do_not_contact_preference && (
                        <div className="text-[12px] text-[#FF9500]">
                          Requested confirmation only (no promotional follow-ups)
                        </div>
                      )}

                      <div className="flex flex-wrap gap-2">
                        <Button
                          variant="primary"
                          className="!h-[36px] !px-3.5 !text-[13px]"
                          icon={<UserCheck className="w-4 h-4" />}
                          onClick={() => {
                            const res = approveBookingRequest(req.id);
                            if (res && onApproveRequestToBook) {
                              onApproveRequestToBook(res.client.id, res.request);
                            }
                          }}
                        >
                          Approve & book
                        </Button>
                        <a
                          href={formatWhatsAppUrl(req.phone, replyText)}
                          target="_blank"
                          rel="noreferrer"
                          className="h-[36px] px-3 rounded-[10px] bg-[#34C759]/12 text-[#248A3D] dark:text-[#34C759] text-[13px] font-semibold inline-flex items-center gap-1.5"
                        >
                          <MessageCircle className="w-3.5 h-3.5" />
                          <span>WhatsApp</span>
                        </a>
                        <Button
                          variant="plain"
                          className="!h-[36px] !px-2.5 !text-[13px] text-[#FF3B30]"
                          onClick={() => declineBookingRequest(req.id)}
                        >
                          Decline
                        </Button>
                      </div>
                    </div>
                  );
                })
              )}
            </InsetGroup>

            {/* Street Takeover Tracker */}
            <InsetGroup
              header="Street takeover tracker"
              footer="Target streets with 3+ clients to batch driveways and cut walking time."
            >
              {streetTakeover.nextTarget && (
                <InsetRow
                  leadingIcon={<MapPin className="w-4 h-4" />}
                  leadingIconBg="#007AFF"
                  title={`Next street to target: ${streetTakeover.nextTarget.street.name}`}
                  subtitle={`${streetTakeover.nextTarget.clientCount} of ${streetTakeover.nextTarget.standsCount} stands (${streetTakeover.nextTarget.penetrationPct}% penetration)`}
                  rightControl={
                    <Button
                      variant="tinted"
                      className="!h-[32px] !px-2.5 !text-[12px]"
                      onClick={() => {
                        setQueueStreet(streetTakeover.nextTarget!.street.name);
                        setTab('queue');
                      }}
                    >
                      Outreach
                    </Button>
                  }
                />
              )}
              {streetTakeover.rows.map((row) => (
                <div key={row.street.id} className="px-4 py-3 bg-[var(--bg-surface)] space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[15px] font-medium text-[var(--text-primary)]">
                      {row.street.name}
                    </span>
                    <div className="flex items-center gap-2">
                      {row.hasThreeBadge && <StatusBadge label="3+ clients" tone="green" />}
                      <span className="text-[13px] font-semibold tabular-nums text-[var(--text-secondary)]">
                        {row.clientCount} / {row.standsCount} ({row.penetrationPct}%)
                      </span>
                    </div>
                  </div>
                  <div className="h-1.5 rounded-full bg-[var(--bg-secondary)] overflow-hidden">
                    <div
                      className={`h-full rounded-full ${
                        row.hasThreeBadge ? 'bg-[#34C759]' : 'bg-[#007AFF]'
                      }`}
                      style={{ width: `${Math.min(100, Math.max(4, row.penetrationPct))}%` }}
                    />
                  </div>
                </div>
              ))}
            </InsetGroup>
          </div>
        )}

        {/* ============================================================
            TAB 6: SOCIAL PROOF, BEFORE/AFTER SLIDER, MONTHLY CARD & QR
            ============================================================ */}
        {tab === 'social' && (
          <div className="space-y-5">
            {/* QR Code & Poster Generator */}
            <InsetGroup
              header="QR code & poster kit"
              footer="Prints cleanly on A4/A5 flyers or clubhouse notice boards."
            >
              <div className="p-4 bg-[var(--bg-surface)] space-y-4">
                <SegmentedControl
                  value={qrMode}
                  onChange={setQrMode}
                  options={[
                    { value: 'whatsapp', label: 'WhatsApp pre-filled' },
                    { value: 'booking', label: 'Neighbour booking page' },
                  ]}
                />

                {qrMode === 'whatsapp' && (
                  <input
                    type="text"
                    value={qrPrefillText}
                    onChange={(e) => setQrPrefillText(e.target.value)}
                    placeholder="Pre-filled WhatsApp message"
                    className="w-full h-[40px] px-3 rounded-[10px] bg-[var(--bg-secondary)] text-[14px]"
                  />
                )}

                <div className="flex flex-col sm:flex-row items-center gap-4">
                  <div className="w-40 h-40 rounded-[14px] bg-white hairline-all p-2 flex items-center justify-center shrink-0">
                    {qrDataUrl ? (
                      <img src={qrDataUrl} alt="Scannable QR code" className="w-full h-full" />
                    ) : (
                      <QrCode className="w-12 h-12 text-[var(--text-tertiary)]" />
                    )}
                  </div>
                  <div className="space-y-2.5 flex-1 text-center sm:text-left">
                    <div className="text-[14px] font-medium text-[var(--text-primary)]">
                      {qrMode === 'whatsapp'
                        ? 'Scans straight into WhatsApp chat'
                        : 'Scans to Neighbour Booking Page'}
                    </div>
                    <div className="text-[12px] text-[var(--text-secondary)] break-all">
                      {qrTargetUrl}
                    </div>
                    <div className="flex flex-wrap gap-2 justify-center sm:justify-start">
                      <Button
                        variant="primary"
                        className="!h-[38px] !px-3.5 !text-[13px]"
                        disabled={!qrDataUrl}
                        icon={<Download className="w-4 h-4" />}
                        onClick={() =>
                          qrDataUrl && downloadDataUrl(`ashers-qr-${qrMode}.png`, qrDataUrl)
                        }
                      >
                        Download QR PNG
                      </Button>
                      <Button
                        variant="tinted"
                        className="!h-[38px] !px-3 !text-[13px]"
                        icon={<Copy className="w-4 h-4" />}
                        onClick={() => copyText(qrTargetUrl, 'QR URL copied')}
                      >
                        Copy link
                      </Button>
                    </div>
                  </div>
                </div>
              </div>
            </InsetGroup>

            {/* Editable Poster & Status Copy Library */}
            <InsetGroup header="Editable poster & 9:16 status copy">
              <div className="p-4 bg-[var(--bg-surface)] space-y-3">
                <SelectableChips
                  options={state.poster_variants.map((p) => ({
                    value: p.id,
                    label:
                      p.format === 'poster'
                        ? '2027 Poster'
                        : p.format === 'status_9_16'
                        ? '9:16 Status'
                        : 'Group post',
                  }))}
                  value={activePosterId}
                  onChange={setActivePosterId}
                />

                {(() => {
                  const pv = state.poster_variants.find((p) => p.id === activePosterId);
                  if (!pv) return null;
                  return (
                    <div className="space-y-2.5">
                      <textarea
                        rows={7}
                        value={pv.copy}
                        onChange={(e) => updatePosterVariant(pv.id, e.target.value)}
                        className="w-full p-3 rounded-[12px] bg-[var(--bg-secondary)] text-[14px] leading-[20px]"
                      />
                      <div className="flex flex-wrap gap-2">
                        <Button
                          variant="tinted"
                          className="!h-[38px] !px-3.5 !text-[13px]"
                          icon={<Copy className="w-4 h-4" />}
                          onClick={() => copyText(pv.copy, 'Poster copy copied')}
                        >
                          Copy text
                        </Button>
                        <Button
                          variant="tinted"
                          className="!h-[38px] !px-3.5 !text-[13px]"
                          icon={<Download className="w-4 h-4" />}
                          onClick={handleExport916StatusPng}
                        >
                          Download 9:16 Status PNG
                        </Button>
                      </div>
                    </div>
                  );
                })()}
              </div>
            </InsetGroup>

            {/* Monthly Share Card (Totals only, no client names) */}
            <InsetGroup
              header="Monthly share card (totals only)"
              footer="Includes totals only with zero client names — safe to post on estate groups or status."
            >
              <div className="p-4 bg-[var(--bg-surface)] space-y-3">
                <div className="p-4 rounded-[14px] bg-[#007AFF] text-white space-y-1">
                  <div className="text-[12px] uppercase tracking-wide opacity-80">
                    {state.settings.estate_name} · {currentMonthYM}
                  </div>
                  <div className="text-[28px] font-bold tabular-nums">
                    {monthlyShareSummary.carsWashed}{' '}
                    {monthlyShareSummary.carsWashed === 1 ? 'car' : 'cars'} washed
                  </div>
                  <div className="text-[14px] opacity-90">{monthlyShareSummary.text}</div>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button
                    variant="primary"
                    className="!h-[38px] !px-3.5 !text-[13px]"
                    icon={<Download className="w-4 h-4" />}
                    onClick={handleExportMonthlyShareCardPng}
                  >
                    Download share card PNG
                  </Button>
                  <Button
                    variant="tinted"
                    className="!h-[38px] !px-3 !text-[13px]"
                    icon={<Copy className="w-4 h-4" />}
                    onClick={() => copyText(monthlyShareSummary.text, 'Summary copied')}
                  >
                    Copy text
                  </Button>
                </div>
              </div>
            </InsetGroup>

            {/* Before & After Gallery & Slider */}
            <InsetGroup
              header="Before & after gallery"
              footer="Number-plate blur reminder: check that registration plates are obscured or cropped before sharing."
            >
              <div className="p-4 bg-[var(--bg-surface)] space-y-3">
                <div className="p-3 rounded-[12px] bg-[#FF9500]/12 text-[13px] text-[#C97000] dark:text-[#FF9F0A] flex items-center gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>Remember to blur or crop number plates and confirm client permission.</span>
                </div>

                <div className="flex flex-wrap gap-2">
                  <Button
                    variant="tinted"
                    className="!h-[38px] !px-3.5 !text-[13px]"
                    icon={<Plus className="w-4 h-4" />}
                    onClick={() => {
                      setPairTitle('');
                      setPairBefore('');
                      setPairAfter('');
                      setPairConsent(false);
                      setPairBlurred(false);
                      setAddPairOpen(true);
                    }}
                  >
                    Add before & after
                  </Button>
                  {onOpenClientsTab && (
                    <Button
                      variant="plain"
                      className="!h-[38px] !px-3 !text-[13px]"
                      icon={<Users className="w-4 h-4" />}
                      onClick={onOpenClientsTab}
                    >
                      Testimonial wall ({state.testimonials.length})
                    </Button>
                  )}
                </div>

                {activePair ? (
                  <div className="space-y-3 pt-1">
                    {state.before_after_pairs.length > 1 && (
                      <SelectableChips
                        options={state.before_after_pairs.map((p) => ({
                          value: p.id,
                          label: p.title,
                        }))}
                        value={activePair.id}
                        onChange={setSelectedPairId}
                      />
                    )}

                    {/* Interactive Comparison Slider */}
                    <div className="relative w-full h-56 sm:h-72 rounded-[14px] overflow-hidden bg-black/5 select-none">
                      <img
                        src={activePair.after_photo}
                        alt="After wash"
                        className="absolute inset-0 w-full h-full object-cover"
                      />
                      <div
                        className="absolute inset-0 overflow-hidden"
                        style={{ clipPath: `inset(0 ${100 - sliderPct}% 0 0)` }}
                      >
                        <img
                          src={activePair.before_photo}
                          alt="Before wash"
                          className="w-full h-full object-cover"
                        />
                      </div>
                      <div
                        className="absolute top-0 bottom-0 w-0.5 bg-white shadow"
                        style={{ left: `${sliderPct}%` }}
                      />
                      <span className="absolute top-2.5 left-2.5 px-2 py-0.5 rounded bg-black/60 text-white text-[11px] font-semibold">
                        BEFORE
                      </span>
                      <span className="absolute top-2.5 right-2.5 px-2 py-0.5 rounded bg-[#007AFF] text-white text-[11px] font-semibold">
                        AFTER
                      </span>
                    </div>

                    <div className="flex items-center gap-3">
                      <SlidersHorizontal className="w-4 h-4 text-[var(--text-secondary)]" />
                      <input
                        type="range"
                        min={5}
                        max={95}
                        value={sliderPct}
                        onChange={(e) => setSliderPct(Number(e.target.value))}
                        aria-label="Before and after split slider"
                        className="flex-1 accent-[#007AFF]"
                      />
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 text-[13px]">
                      <div className="flex items-center gap-2">
                        <StatusBadge
                          label={activePair.consent_granted ? 'Consent granted' : 'Needs consent'}
                          tone={activePair.consent_granted ? 'green' : 'orange'}
                        />
                        <StatusBadge
                          label={activePair.plates_blurred ? 'Plates clear/blurred' : 'Check plate'}
                          tone={activePair.plates_blurred ? 'green' : 'orange'}
                        />
                      </div>
                      <button
                        type="button"
                        onClick={() => deleteBeforeAfterPair(activePair.id)}
                        className="text-[#FF3B30] text-[13px] font-medium inline-flex items-center gap-1"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Delete</span>
                      </button>
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <Switch
                        checked={activePair.consent_granted}
                        onChange={(v) =>
                          updateBeforeAfterPair(activePair.id, { consent_granted: v })
                        }
                        label="Client consent granted"
                      />
                      <Switch
                        checked={activePair.plates_blurred}
                        onChange={(v) =>
                          updateBeforeAfterPair(activePair.id, { plates_blurred: v })
                        }
                        label="Number plate blurred"
                      />
                    </div>

                    <div className="flex flex-wrap gap-2">
                      <Button
                        variant="tinted"
                        className="!h-[38px] !px-3 !text-[13px]"
                        disabled={!activePair.consent_granted}
                        icon={<Download className="w-4 h-4" />}
                        onClick={() => handleExportCollagePng(activePair)}
                      >
                        Export 2-up PNG
                      </Button>
                      <Button
                        variant="tinted"
                        className="!h-[38px] !px-3 !text-[13px]"
                        disabled={!activePair.consent_granted}
                        icon={<Download className="w-4 h-4" />}
                        onClick={() => handleExportSliderPng(activePair)}
                      >
                        Export slider PNG
                      </Button>
                    </div>
                  </div>
                ) : (
                  <p className="text-[14px] text-[var(--text-secondary)]">
                    Add a before & after photo pair to test the draggable comparison slider and PNG collage exports.
                  </p>
                )}

                {jobsWithBeforeAfter.length > 0 && (
                  <div className="pt-2 hairline-t space-y-1.5">
                    <div className="text-[12px] font-medium text-[var(--text-secondary)]">
                      Import from finished washes
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {jobsWithBeforeAfter.slice(0, 4).map((j) => {
                        const cl = state.clients.find((c) => c.id === j.client_id);
                        return (
                          <Button
                            key={j.id}
                            variant="tinted"
                            className="!h-[32px] !px-2.5 !text-[12px]"
                            onClick={() => {
                              const created = addBeforeAfterPair({
                                job_id: j.id,
                                title: `${cl?.preferred_name ?? 'Wash'} · ${j.scheduled_start.slice(
                                  0,
                                  10,
                                )}`,
                                before_photo: j.photos_before[0],
                                after_photo: j.photos_after[0],
                                consent_granted: false,
                                plates_blurred: false,
                              });
                              setSelectedPairId(created.id);
                            }}
                          >
                            Use {cl?.preferred_name ?? 'job'} ({j.scheduled_start.slice(5, 10)})
                          </Button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            </InsetGroup>
          </div>
        )}

        {/* ============================================================
            TAB 7: CAMPAIGN CALENDAR
            ============================================================ */}
        {tab === 'campaigns' && (
          <div className="space-y-4">
            <div className="flex justify-end">
              <Button
                variant="tinted"
                className="!h-[38px] !px-3.5 !text-[14px]"
                icon={<Plus className="w-4 h-4" />}
                onClick={() => setAddCampaignOpen(true)}
              >
                Add campaign
              </Button>
            </div>

            {state.campaigns.map((cmp) => (
              <div
                key={cmp.id}
                className="rounded-[16px] bg-[var(--bg-surface)] hairline-all p-4 space-y-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="text-[12px] font-semibold uppercase tracking-wide text-[#007AFF]">
                      {cmp.date_range} · {cmp.phase_tag}
                    </div>
                    <div className="text-[16px] font-semibold text-[var(--text-primary)]">
                      {cmp.title}
                    </div>
                  </div>
                  <StatusBadge
                    label={cmp.completed ? 'Done' : 'Active'}
                    tone={cmp.completed ? 'green' : 'blue'}
                  />
                </div>

                <div className="space-y-1.5">
                  {cmp.checklist.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => toggleCampaignChecklistItem(cmp.id, item.id)}
                      className="w-full text-left flex items-center gap-2.5 py-1.5 text-[14px]"
                    >
                      <span
                        className={`w-5 h-5 rounded-full flex items-center justify-center shrink-0 ${
                          item.done
                            ? 'bg-[#34C759] text-white'
                            : 'hairline-all bg-[var(--bg-secondary)]'
                        }`}
                      >
                        {item.done && <Check className="w-3 h-3" strokeWidth={2.5} />}
                      </span>
                      <span
                        className={
                          item.done
                            ? 'line-through text-[var(--text-tertiary)]'
                            : 'text-[var(--text-primary)]'
                        }
                      >
                        {item.label}
                      </span>
                    </button>
                  ))}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
                  <input
                    type="text"
                    value={cmp.target}
                    onChange={(e) => updateCampaign(cmp.id, { target: e.target.value })}
                    placeholder="Target"
                    className="h-[38px] px-3 rounded-[10px] bg-[var(--bg-secondary)] text-[13px]"
                  />
                  <input
                    type="text"
                    value={cmp.results}
                    onChange={(e) => updateCampaign(cmp.id, { results: e.target.value })}
                    placeholder="Results logged (e.g. 6 bookings)"
                    className="h-[38px] px-3 rounded-[10px] bg-[var(--bg-secondary)] text-[13px]"
                  />
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* ============================================================
          BOTTOM SHEET: LEAD DETAIL, STAGE MOVE & REPLY HANDLING
          ============================================================ */}
      <BottomSheet
        open={Boolean(selectedLead)}
        onClose={() => setSelectedLeadId(null)}
        title={selectedLead?.name ?? 'Lead'}
        height="large"
        footer={
          selectedLead ? (
            <div className="flex gap-2">
              {selectedLead.stage !== 'client' && !selectedLead.opted_out && (
                <Button
                  variant="primary"
                  className="flex-1"
                  onClick={() => {
                    const cl = convertLeadToClient(selectedLead.id);
                    setSelectedLeadId(null);
                    if (cl && onApproveRequestToBook) {
                      showToast(`${cl.preferred_name} added to Clients`);
                    }
                  }}
                >
                  Convert to client
                </Button>
              )}
              {!selectedLead.opted_out && (
                <Button
                  variant="destructive"
                  onClick={() => {
                    markLeadOptedOut(selectedLead.id);
                    setSelectedLeadId(null);
                  }}
                >
                  Opt out
                </Button>
              )}
            </div>
          ) : undefined
        }
      >
        {selectedLead && (
          <div className="space-y-4">
            <div className="p-3.5 rounded-[14px] bg-[var(--bg-secondary)] space-y-1 text-[14px]">
              <div className="font-semibold text-[var(--text-primary)]">{selectedLead.name}</div>
              <div className="text-[var(--text-secondary)]">
                {selectedLead.street || 'Estate'} · {selectedLead.phone}
              </div>
              <div className="text-[12px] text-[var(--text-tertiary)]">
                Consent: {selectedLead.consent_source} ({selectedLead.consent_date})
              </div>
              {selectedLead.opted_out && (
                <div className="text-[12px] font-semibold text-[#FF3B30]">
                  Opted out on {selectedLead.opted_out_date ?? 'recorded'} — permanently hidden from queues
                </div>
              )}
              {selectedLead.reply_speed_minutes !== null &&
                selectedLead.reply_speed_minutes !== undefined && (
                  <div className="text-[12px] text-[#007AFF] tabular-nums">
                    Reply time: {selectedLead.reply_speed_minutes} min (target 30 min)
                  </div>
                )}
            </div>

            {/* Move stage (works cleanly on mobile and desktop) */}
            <div className="space-y-1.5">
              <div className="text-[13px] font-medium text-[var(--text-secondary)]">Stage</div>
              <SelectableChips
                options={[...LEAD_MAIN_COLUMNS, ...LEAD_SIDE_LANES].map((s) => ({
                  value: s.stage,
                  label: s.label,
                }))}
                value={selectedLead.stage}
                onChange={(st: LeadStage) => moveLeadStage(selectedLead.id, st)}
              />
            </div>

            {/* Reply handling & 2 non-pushy objection templates */}
            {!selectedLead.opted_out && (
              <div className="space-y-3 pt-1">
                <div className="text-[13px] font-medium text-[var(--text-secondary)]">
                  Mark replied & objection tag
                </div>
                <SelectableChips
                  options={(Object.keys(OBJECTION_LABELS) as LeadObjection[]).map((k) => ({
                    value: k,
                    label: OBJECTION_LABELS[k],
                  }))}
                  value={replyObjection}
                  onChange={setReplyObjection}
                />
                <Button
                  variant="tinted"
                  fullWidth
                  onClick={() => recordLeadReply(selectedLead.id, replyObjection)}
                >
                  Save reply & tag
                </Button>

                {replyObjection !== 'none' && (
                  <div className="space-y-2 pt-1">
                    <div className="text-[13px] font-medium text-[var(--text-secondary)]">
                      Non-pushy reply templates
                    </div>
                    {(['short', 'warmer'] as const).map((tone) => {
                      const txt = buildObjectionMessage(selectedLead, tone);
                      return (
                        <div
                          key={tone}
                          className="p-3 rounded-[12px] bg-[var(--bg-secondary)] space-y-2"
                        >
                          <div className="text-[12px] font-semibold uppercase text-[#007AFF]">
                            {tone === 'short' ? 'Short reply' : 'Warmer reply'}
                          </div>
                          <div className="text-[13px] text-[var(--text-primary)]">{txt}</div>
                          <a
                            href={formatWhatsAppUrl(selectedLead.phone, txt)}
                            target="_blank"
                            rel="noreferrer"
                            className="h-[34px] px-3 rounded-[9px] bg-[#34C759] text-white text-[13px] font-semibold inline-flex items-center gap-1.5"
                          >
                            <MessageCircle className="w-3.5 h-3.5" />
                            <span>Send on WhatsApp</span>
                          </a>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </BottomSheet>

      {/* Add Lead Sheet */}
      <BottomSheet
        open={addLeadOpen}
        onClose={() => setAddLeadOpen(false)}
        title="Add lead"
        height="medium"
        footer={
          <Button
            variant="primary"
            fullWidth
            disabled={!newLeadName.trim() || !newLeadPhone.trim()}
            onClick={() => {
              const res = addLead({
                name: newLeadName,
                phone: newLeadPhone,
                street_id: newLeadStreetId,
                vehicle_note: newLeadVehicle,
                consent_source: newLeadConsent,
              });
              if (!res.duplicate) {
                setNewLeadName('');
                setNewLeadPhone('');
                setNewLeadVehicle('');
                setAddLeadOpen(false);
              }
            }}
          >
            Save lead
          </Button>
        }
      >
        <div className="space-y-3.5">
          <input
            type="text"
            value={newLeadName}
            onChange={(e) => setNewLeadName(e.target.value)}
            placeholder="Name"
            className="w-full h-[44px] px-3 rounded-[12px] bg-[var(--bg-secondary)] text-[15px]"
          />
          <input
            type="tel"
            value={newLeadPhone}
            onChange={(e) => setNewLeadPhone(e.target.value)}
            placeholder="Phone / WhatsApp (e.g. 082 123 4567)"
            className="w-full h-[44px] px-3 rounded-[12px] bg-[var(--bg-secondary)] text-[15px] tabular-nums"
          />
          <select
            value={newLeadStreetId}
            onChange={(e) => setNewLeadStreetId(e.target.value)}
            className="w-full h-[44px] px-3 rounded-[12px] bg-[var(--bg-secondary)] text-[15px]"
          >
            {state.streets.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
          <input
            type="text"
            value={newLeadVehicle}
            onChange={(e) => setNewLeadVehicle(e.target.value)}
            placeholder="Vehicle seen in driveway (optional)"
            className="w-full h-[44px] px-3 rounded-[12px] bg-[var(--bg-secondary)] text-[15px]"
          />
          <input
            type="text"
            value={newLeadConsent}
            onChange={(e) => setNewLeadConsent(e.target.value)}
            placeholder="Consent / source note"
            className="w-full h-[44px] px-3 rounded-[12px] bg-[var(--bg-secondary)] text-[14px]"
          />
        </div>
      </BottomSheet>

      {/* Bulk Paste Leads Sheet */}
      <BottomSheet
        open={bulkOpen}
        onClose={() => setBulkOpen(false)}
        title="Bulk paste leads"
        height="medium"
        footer={
          <Button
            variant="primary"
            fullWidth
            disabled={!bulkText.trim()}
            onClick={() => {
              const res = bulkImportLeads(bulkText);
              setBulkSummary(
                `Added ${res.addedCount} · ${res.duplicateCount} duplicates skipped · ${res.existingClientCount} flagged existing clients${
                  res.invalidCount > 0 ? ` · ${res.invalidCount} skipped` : ''
                }`,
              );
              if (res.addedCount > 0) setBulkText('');
            }}
          >
            Import leads
          </Button>
        }
      >
        <div className="space-y-3">
          <p className="text-[13px] text-[var(--text-secondary)]">
            Paste one neighbour per line: <strong>Name, Phone, Street</strong>. Duplicates are skipped and existing clients are automatically flagged.
          </p>
          <textarea
            rows={6}
            value={bulkText}
            onChange={(e) => setBulkText(e.target.value)}
            placeholder={'Johan Botha, 082 555 0199, Acacia Avenue\nThandi Mokoena, 083 444 0122, Marula Crescent'}
            className="w-full p-3 rounded-[12px] bg-[var(--bg-secondary)] text-[14px]"
          />
          {bulkSummary && (
            <div className="p-2.5 rounded-[10px] bg-[#007AFF]/10 text-[13px] text-[#007AFF] font-medium">
              {bulkSummary}
            </div>
          )}
        </div>
      </BottomSheet>

      {/* Log Referral Sheet */}
      <BottomSheet
        open={logRefOpen}
        onClose={() => setLogRefOpen(false)}
        title="Log referral share"
        height="medium"
        footer={
          <Button
            variant="primary"
            fullWidth
            disabled={!refClientId || !refFriendName.trim()}
            onClick={() => {
              createReferralEntry({
                referrer_client_id: refClientId,
                referee_name: refFriendName,
                referee_phone: refFriendPhone,
              });
              setLogRefOpen(false);
            }}
          >
            Save referral
          </Button>
        }
      >
        <div className="space-y-3.5">
          <label className="block">
            <span className="block mb-1 text-[13px] text-[var(--text-secondary)]">Referrer</span>
            <select
              value={refClientId}
              onChange={(e) => setRefClientId(e.target.value)}
              className="w-full h-[44px] px-3 rounded-[12px] bg-[var(--bg-secondary)] text-[15px]"
            >
              {state.clients.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.full_name} ({c.referral_code})
                </option>
              ))}
            </select>
          </label>
          <input
            type="text"
            value={refFriendName}
            onChange={(e) => setRefFriendName(e.target.value)}
            placeholder="Referred neighbour’s name"
            className="w-full h-[44px] px-3 rounded-[12px] bg-[var(--bg-secondary)] text-[15px]"
          />
          <input
            type="tel"
            value={refFriendPhone}
            onChange={(e) => setRefFriendPhone(e.target.value)}
            placeholder="Phone (optional)"
            className="w-full h-[44px] px-3 rounded-[12px] bg-[var(--bg-secondary)] text-[15px] tabular-nums"
          />
        </div>
      </BottomSheet>

      {/* Add Before/After Pair Sheet */}
      <BottomSheet
        open={addPairOpen}
        onClose={() => setAddPairOpen(false)}
        title="Add before & after"
        height="medium"
        footer={
          <Button
            variant="primary"
            fullWidth
            disabled={!pairBefore || !pairAfter}
            onClick={() => {
              const pair = addBeforeAfterPair({
                title: pairTitle.trim() || 'Driveway transform',
                before_photo: pairBefore,
                after_photo: pairAfter,
                consent_granted: pairConsent,
                plates_blurred: pairBlurred,
              });
              setSelectedPairId(pair.id);
              setAddPairOpen(false);
            }}
          >
            Save pair
          </Button>
        }
      >
        <div className="space-y-3.5">
          <input
            ref={beforeFileRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={async (e) => {
              const f = e.target.files?.[0];
              if (f) setPairBefore(await compressPhotoFile(f, 960));
            }}
          />
          <input
            ref={afterFileRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={async (e) => {
              const f = e.target.files?.[0];
              if (f) setPairAfter(await compressPhotoFile(f, 960));
            }}
          />
          <input
            type="text"
            value={pairTitle}
            onChange={(e) => setPairTitle(e.target.value)}
            placeholder="Title (e.g. Hilux mud rinse · Acacia Ave)"
            className="w-full h-[44px] px-3 rounded-[12px] bg-[var(--bg-secondary)] text-[15px]"
          />
          <div className="grid grid-cols-2 gap-2.5">
            <Button variant="tinted" onClick={() => beforeFileRef.current?.click()}>
              {pairBefore ? 'Before ready ✓' : 'Pick before photo'}
            </Button>
            <Button variant="tinted" onClick={() => afterFileRef.current?.click()}>
              {pairAfter ? 'After ready ✓' : 'Pick after photo'}
            </Button>
          </div>
          <div className="space-y-2 pt-1">
            <div className="flex items-center justify-between">
              <span className="text-[14px]">Client gave photo consent</span>
              <Switch checked={pairConsent} onChange={setPairConsent} label="Consent" />
            </div>
            <div className="flex items-center justify-between">
              <span className="text-[14px]">Number plate blurred / hidden</span>
              <Switch checked={pairBlurred} onChange={setPairBlurred} label="Plates blurred" />
            </div>
          </div>
        </div>
      </BottomSheet>

      {/* Add Campaign Sheet */}
      <BottomSheet
        open={addCampaignOpen}
        onClose={() => setAddCampaignOpen(false)}
        title="New campaign"
        height="medium"
        footer={
          <Button
            variant="primary"
            fullWidth
            disabled={!cmpTitle.trim()}
            onClick={() => {
              addCampaign({
                title: cmpTitle,
                date_range: cmpDateRange || 'Upcoming',
                phase_tag: cmpPhaseTag,
                target: cmpTarget,
              });
              setCmpTitle('');
              setCmpDateRange('');
              setCmpTarget('');
              setAddCampaignOpen(false);
            }}
          >
            Save campaign
          </Button>
        }
      >
        <div className="space-y-3">
          <input
            type="text"
            value={cmpTitle}
            onChange={(e) => setCmpTitle(e.target.value)}
            placeholder="Campaign title"
            className="w-full h-[44px] px-3 rounded-[12px] bg-[var(--bg-secondary)] text-[15px]"
          />
          <div className="grid grid-cols-2 gap-2.5">
            <input
              type="text"
              value={cmpDateRange}
              onChange={(e) => setCmpDateRange(e.target.value)}
              placeholder="Date range (e.g. 1–7 Mar)"
              className="h-[44px] px-3 rounded-[12px] bg-[var(--bg-secondary)] text-[14px]"
            />
            <input
              type="text"
              value={cmpPhaseTag}
              onChange={(e) => setCmpPhaseTag(e.target.value)}
              placeholder="Tag (e.g. Seasonal)"
              className="h-[44px] px-3 rounded-[12px] bg-[var(--bg-secondary)] text-[14px]"
            />
          </div>
          <input
            type="text"
            value={cmpTarget}
            onChange={(e) => setCmpTarget(e.target.value)}
            placeholder="Target (e.g. 5 bookings)"
            className="w-full h-[44px] px-3 rounded-[12px] bg-[var(--bg-secondary)] text-[14px]"
          />
        </div>
      </BottomSheet>
    </div>
  );
};
