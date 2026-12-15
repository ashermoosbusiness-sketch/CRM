import React, { useMemo, useState } from 'react';
import { ArrowLeft, CheckCircle2, MessageCircle, ShieldCheck } from 'lucide-react';
import { Button, InsetGroup, SelectableChips, Switch } from './ui';
import { useApp } from '../store/AppContext';
import type { BookingRequest, VehicleCategory } from '../types/domain';
import { formatWhatsAppUrl, formatZAR, getTodayISO } from '../utils/format';
import { normalisePhone } from '../utils/growth';
import { CATEGORY_LABELS, CATEGORY_ORDER, getPriceForCategory } from '../utils/pricing';

interface NeighbourBookingPageProps {
  initialReferralCode?: string;
  previewMode?: boolean;
  onExitPreview?: () => void;
}

const RATE_LIMIT_KEY = 'asher_neighbour_req_log_v1';
const PREFERRED_DAY_OPTIONS = [
  'Next available',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
];
const TIME_WINDOW_OPTIONS = [
  { value: 'Morning (07:30–11:00)', label: 'Morning (07:30–11:00)' },
  { value: 'Late afternoon (15:00–17:00)', label: 'Afternoon (15:00–17:00)' },
  { value: 'Flexible', label: 'Any cool slot' },
];

export const NeighbourBookingPage: React.FC<NeighbourBookingPageProps> = ({
  initialReferralCode = '',
  previewMode = false,
  onExitPreview,
}) => {
  const { state, submitBookingRequest } = useApp();
  const todayISO = getTodayISO();

  const [category, setCategory] = useState<VehicleCategory>('small');
  const [makeModel, setMakeModel] = useState('');
  const [preferredDay, setPreferredDay] = useState('Saturday');
  const [timeWindow, setTimeWindow] = useState('Morning (07:30–11:00)');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [street, setStreet] = useState(state.streets[0]?.name ?? '');
  const [customStreet, setCustomStreet] = useState('');
  const [standNumber, setStandNumber] = useState('');
  const [referralCode, setReferralCode] = useState(initialReferralCode.toUpperCase());
  const [notes, setNotes] = useState('');
  const [preferNoFollowUp, setPreferNoFollowUp] = useState(false);

  // Hidden honeypot anti-spam field (must remain empty)
  const [websiteTrap, setWebsiteTrap] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [submittedRequest, setSubmittedRequest] = useState<BookingRequest | null>(null);

  const priceCardDate = todayISO >= '2027-01-01' ? todayISO : '2027-01-01';
  const categoryPrice = useMemo(
    () => getPriceForCategory(category, state.price_cards, state.settings, priceCardDate),
    [category, priceCardDate, state.price_cards, state.settings],
  );

  const recognisedClient = useMemo(() => {
    const norm = normalisePhone(phone);
    if (norm.length < 9) return null;
    return state.clients.find((c) => normalisePhone(c.phone) === norm) ?? null;
  }, [phone, state.clients]);

  const effectiveReferralMatch = useMemo(() => {
    const clean = referralCode.trim().toUpperCase();
    if (!clean) return null;
    return state.clients.find((c) => c.referral_code.toUpperCase() === clean) ?? null;
  }, [referralCode, state.clients]);

  const estimatedPrice = useMemo(() => {
    const base =
      recognisedClient && recognisedClient.standing_slot !== 'none'
        ? categoryPrice.regular
        : categoryPrice.standard;
    const discount =
      effectiveReferralMatch && !recognisedClient ? state.settings.referral_credit_amount : 0;
    return Math.max(Math.round(base * 0.5), base - discount);
  }, [
    categoryPrice.regular,
    categoryPrice.standard,
    effectiveReferralMatch,
    recognisedClient,
    state.settings.referral_credit_amount,
  ]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');

    // Honeypot spam trap
    if (websiteTrap.trim().length > 0) {
      setSubmittedRequest({
        id: 'req_filtered',
        name: name.trim() || 'Neighbour',
        phone,
        street: street || customStreet,
        stand_number: standNumber,
        category,
        preferred_day: preferredDay,
        preferred_time_window: timeWindow,
        estimated_price: estimatedPrice,
        status: 'pending',
        created_at: new Date().toISOString(),
      });
      return;
    }

    const chosenStreet = street === '__other__' ? customStreet.trim() : street;
    if (!name.trim() || normalisePhone(phone).length < 9 || !chosenStreet) {
      setErrorMsg('Please enter your name, phone number, and street.');
      return;
    }

    // Client-side rate limiting: max 3 requests/hour & 45s cooldown
    if (!previewMode) {
      try {
        const now = Date.now();
        const raw = localStorage.getItem(RATE_LIMIT_KEY);
        const timestamps: number[] = raw ? JSON.parse(raw) : [];
        const recent = timestamps.filter((t) => now - t < 60 * 60 * 1000);
        if (recent.length > 0 && now - recent[recent.length - 1] < 45 * 1000) {
          setErrorMsg('Please wait a moment before sending another request.');
          return;
        }
        if (recent.length >= 3) {
          setErrorMsg('Request limit reached for this hour. Please WhatsApp Asher directly.');
          return;
        }
        localStorage.setItem(RATE_LIMIT_KEY, JSON.stringify([...recent, now]));
      } catch {
        // Ignore storage errors
      }
    }

    const req = submitBookingRequest({
      name,
      phone,
      street: chosenStreet,
      stand_number: standNumber,
      category,
      vehicle_make_model: makeModel,
      preferred_day: preferredDay,
      preferred_time_window: timeWindow,
      referral_code: referralCode,
      estimated_price: estimatedPrice,
      notes,
      do_not_contact_preference: preferNoFollowUp,
    });
    setSubmittedRequest(req);
  };

  if (submittedRequest) {
    const waText = `Hi Asher, I just sent a wash request for my ${CATEGORY_LABELS[submittedRequest.category].toLowerCase()}${
      submittedRequest.vehicle_make_model ? ` (${submittedRequest.vehicle_make_model})` : ''
    } on ${submittedRequest.street}${
      submittedRequest.stand_number ? ` #${submittedRequest.stand_number}` : ''
    } (${submittedRequest.preferred_day}, ${submittedRequest.preferred_time_window}).`;

    return (
      <div className="min-h-[100dvh] bg-[var(--bg-grouped)] px-4 py-8">
        <div className="max-w-[520px] mx-auto space-y-5">
          {previewMode && onExitPreview && (
            <button
              type="button"
              onClick={onExitPreview}
              className="inline-flex items-center gap-1.5 text-[15px] font-medium text-[#007AFF]"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Back to Growth</span>
            </button>
          )}

          <div className="rounded-[20px] bg-[var(--bg-surface)] hairline-all p-6 text-center space-y-4">
            <div className="w-14 h-14 mx-auto rounded-full bg-[#34C759]/12 text-[#34C759] flex items-center justify-center">
              <CheckCircle2 className="w-8 h-8" />
            </div>
            <div className="space-y-1.5">
              <h1 className="text-[22px] font-bold text-[var(--text-primary)]">
                Request received
              </h1>
              <p className="text-[15px] text-[var(--text-secondary)]">
                Thanks {submittedRequest.name.split(/\s+/)[0]}! Asher will check the schedule and weather and confirm your slot shortly.
              </p>
            </div>

            <div className="p-4 rounded-[14px] bg-[var(--bg-secondary)] text-left space-y-1.5 text-[14px]">
              <div className="flex justify-between">
                <span className="text-[var(--text-secondary)]">Vehicle</span>
                <span className="font-medium text-[var(--text-primary)]">
                  {CATEGORY_LABELS[submittedRequest.category]}
                  {submittedRequest.vehicle_make_model ? ` · ${submittedRequest.vehicle_make_model}` : ''}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[var(--text-secondary)]">Preferred slot</span>
                <span className="font-medium text-[var(--text-primary)]">
                  {submittedRequest.preferred_day} · {submittedRequest.preferred_time_window}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[var(--text-secondary)]">Estimated total</span>
                <span className="font-semibold tabular-nums text-[#34C759]">
                  {formatZAR(submittedRequest.estimated_price)}
                </span>
              </div>
            </div>

            <a
              href={formatWhatsAppUrl(state.settings.whatsapp_number, waText)}
              target="_blank"
              rel="noreferrer"
              className="w-full h-[48px] rounded-[12px] bg-[#34C759] text-white font-semibold text-[15px] inline-flex items-center justify-center gap-2"
            >
              <MessageCircle className="w-5 h-5" />
              <span>Send note on WhatsApp</span>
            </a>

            <button
              type="button"
              onClick={() => setSubmittedRequest(null)}
              className="text-[14px] font-medium text-[#007AFF] py-1"
            >
              Submit another request
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-[100dvh] bg-[var(--bg-grouped)] px-4 py-6 pb-16">
      <div className="max-w-[540px] mx-auto space-y-5">
        {previewMode && onExitPreview && (
          <div className="flex items-center justify-between">
            <button
              type="button"
              onClick={onExitPreview}
              className="inline-flex items-center gap-1.5 text-[15px] font-medium text-[#007AFF]"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Back to Growth</span>
            </button>
            <span className="text-[12px] font-medium text-[var(--text-secondary)]">
              Neighbour preview
            </span>
          </div>
        )}

        {/* Header */}
        <div className="rounded-[20px] bg-[var(--bg-surface)] hairline-all p-5 space-y-2">
          <div className="text-[13px] font-semibold uppercase tracking-wide text-[#007AFF]">
            {state.settings.estate_name}
          </div>
          <h1 className="text-[24px] leading-[29px] font-bold text-[var(--text-primary)]">
            {state.settings.business_name}
          </h1>
          <p className="text-[15px] text-[var(--text-secondary)]">
            {state.settings.tagline}. Hand wash & dry, rims & tyres, windows in & out, interior wipe-down and mats shaken out.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-5">
          {/* Honeypot trap hidden visually & from screen readers */}
          <div
            aria-hidden="true"
            style={{ position: 'absolute', left: '-9999px', width: 1, height: 1, overflow: 'hidden' }}
          >
            <label>
              Leave blank
              <input
                type="text"
                tabIndex={-1}
                autoComplete="off"
                value={websiteTrap}
                onChange={(e) => setWebsiteTrap(e.target.value)}
              />
            </label>
          </div>

          {/* 1. Vehicle & Live Price */}
          <InsetGroup
            header="1. Vehicle size"
            footer="Standard 2027 estate prices shown. Requests are confirmed via WhatsApp before any booking is locked in."
          >
            <div className="p-4 bg-[var(--bg-surface)] space-y-3">
              <div className="grid grid-cols-2 gap-2">
                {CATEGORY_ORDER.map((cat) => {
                  const p = getPriceForCategory(
                    cat,
                    state.price_cards,
                    state.settings,
                    priceCardDate,
                  );
                  const active = category === cat;
                  return (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setCategory(cat)}
                      className={`p-3 rounded-[12px] text-left transition-colors ${
                        active
                          ? 'bg-[#007AFF] text-white'
                          : 'bg-[var(--bg-secondary)] text-[var(--text-primary)]'
                      }`}
                    >
                      <div className="text-[15px] font-semibold">{CATEGORY_LABELS[cat]}</div>
                      <div
                        className={`text-[13px] tabular-nums ${
                          active ? 'text-white/90' : 'text-[var(--text-secondary)]'
                        }`}
                      >
                        {formatZAR(p.standard)}
                        {p.regular < p.standard ? ` (${formatZAR(p.regular)} regular)` : ''}
                      </div>
                    </button>
                  );
                })}
              </div>

              <input
                type="text"
                value={makeModel}
                onChange={(e) => setMakeModel(e.target.value)}
                placeholder="Car make & model (optional, e.g. Toyota Hilux)"
                className="w-full h-[44px] px-3 rounded-[10px] bg-[var(--bg-secondary)] text-[15px] text-[var(--text-primary)] placeholder:text-[var(--text-tertiary)]"
              />
            </div>
          </InsetGroup>

          {/* 2. Preferred day & time window */}
          <InsetGroup header="2. Preferred day & time">
            <div className="p-4 bg-[var(--bg-surface)] space-y-3">
              <div>
                <div className="text-[13px] text-[var(--text-secondary)] mb-1.5">Preferred day</div>
                <SelectableChips
                  options={PREFERRED_DAY_OPTIONS.map((d) => ({ value: d, label: d }))}
                  value={preferredDay}
                  onChange={setPreferredDay}
                />
              </div>
              <div>
                <div className="text-[13px] text-[var(--text-secondary)] mb-1.5">Time window</div>
                <SelectableChips
                  options={TIME_WINDOW_OPTIONS}
                  value={timeWindow}
                  onChange={setTimeWindow}
                />
              </div>
            </div>
          </InsetGroup>

          {/* 3. Neighbour details */}
          <InsetGroup header="3. Your details">
            <div className="p-4 bg-[var(--bg-surface)] space-y-3">
              <label className="block">
                <span className="block mb-1 text-[13px] text-[var(--text-secondary)]">Name</span>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Your name"
                  className="w-full h-[44px] px-3 rounded-[10px] bg-[var(--bg-secondary)] text-[15px] text-[var(--text-primary)]"
                />
              </label>

              <label className="block">
                <span className="block mb-1 text-[13px] text-[var(--text-secondary)]">
                  WhatsApp / phone
                </span>
                <input
                  type="tel"
                  inputMode="tel"
                  required
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="082 123 4567"
                  className="w-full h-[44px] px-3 rounded-[10px] bg-[var(--bg-secondary)] text-[15px] tabular-nums text-[var(--text-primary)]"
                />
              </label>

              {recognisedClient && (
                <div className="p-2.5 rounded-[10px] bg-[#34C759]/12 text-[13px] text-[#248A3D] dark:text-[#34C759] font-medium">
                  Welcome back, {recognisedClient.preferred_name}
                  {recognisedClient.standing_slot !== 'none'
                    ? ' — your regular pricing applies.'
                    : '!'}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <label className="block">
                  <span className="block mb-1 text-[13px] text-[var(--text-secondary)]">Street</span>
                  <select
                    value={street}
                    onChange={(e) => setStreet(e.target.value)}
                    className="w-full h-[44px] px-3 rounded-[10px] bg-[var(--bg-secondary)] text-[15px] text-[var(--text-primary)]"
                  >
                    {state.streets.map((s) => (
                      <option key={s.id} value={s.name}>
                        {s.name}
                      </option>
                    ))}
                    <option value="__other__">Other street in estate</option>
                  </select>
                </label>

                <label className="block">
                  <span className="block mb-1 text-[13px] text-[var(--text-secondary)]">
                    Stand / house number
                  </span>
                  <input
                    type="text"
                    value={standNumber}
                    onChange={(e) => setStandNumber(e.target.value)}
                    placeholder="e.g. 14"
                    className="w-full h-[44px] px-3 rounded-[10px] bg-[var(--bg-secondary)] text-[15px] tabular-nums text-[var(--text-primary)]"
                  />
                </label>
              </div>

              {street === '__other__' && (
                <input
                  type="text"
                  value={customStreet}
                  onChange={(e) => setCustomStreet(e.target.value)}
                  placeholder="Enter street name"
                  className="w-full h-[44px] px-3 rounded-[10px] bg-[var(--bg-secondary)] text-[15px] text-[var(--text-primary)]"
                />
              )}

              <label className="block">
                <span className="block mb-1 text-[13px] text-[var(--text-secondary)]">
                  Referral code (optional · R{state.settings.referral_credit_amount} off for new clients)
                </span>
                <input
                  type="text"
                  value={referralCode}
                  onChange={(e) => setReferralCode(e.target.value.toUpperCase())}
                  placeholder="e.g. PIET104"
                  className="w-full h-[44px] px-3 rounded-[10px] bg-[var(--bg-secondary)] text-[15px] uppercase text-[var(--text-primary)]"
                />
              </label>

              {effectiveReferralMatch && !recognisedClient && (
                <div className="p-2.5 rounded-[10px] bg-[#007AFF]/10 text-[13px] text-[#007AFF] font-medium">
                  Referred by {effectiveReferralMatch.preferred_name} ·{' '}
                  {formatZAR(state.settings.referral_credit_amount)} off your first wash
                </div>
              )}

              <input
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Notes (tap location, shade, dogs, gate code note)"
                className="w-full h-[44px] px-3 rounded-[10px] bg-[var(--bg-secondary)] text-[15px] text-[var(--text-primary)]"
              />
            </div>
          </InsetGroup>

          {/* Summary & Opt-out */}
          <div className="rounded-[14px] bg-[var(--bg-surface)] hairline-all p-4 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-[15px] text-[var(--text-secondary)]">Estimated price</span>
              <span className="text-[20px] font-bold tabular-nums text-[var(--text-primary)]">
                {formatZAR(estimatedPrice)}
              </span>
            </div>

            <div className="pt-2 hairline-t flex items-center justify-between gap-3">
              <span className="text-[13px] text-[var(--text-secondary)]">
                Confirm this request only — do not message me about offers later (POPIA / Do Not Contact)
              </span>
              <Switch
                checked={preferNoFollowUp}
                onChange={setPreferNoFollowUp}
                label="Do not contact later"
              />
            </div>
          </div>

          {errorMsg && (
            <div className="p-3 rounded-[12px] bg-[#FF3B30]/12 text-[14px] text-[#FF3B30] font-medium">
              {errorMsg}
            </div>
          )}

          <Button type="submit" variant="primary" fullWidth>
            Send booking request
          </Button>

          <div className="flex items-center justify-center gap-1.5 text-[12px] text-[var(--text-secondary)]">
            <ShieldCheck className="w-4 h-4 text-[#34C759]" />
            <span>
              Your details stay inside {state.settings.business_name}. Reply STOP anytime to opt out.
            </span>
          </div>
        </form>
      </div>
    </div>
  );
};
