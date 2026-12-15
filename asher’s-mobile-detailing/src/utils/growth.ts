import type {
  Client,
  ClientSource,
  DayOfWeek,
  Job,
  Lead,
  LeadObjection,
  LeadStage,
  OutreachTemplate,
  OutreachTemplateKind,
  ReferralRecord,
  Settings,
  Street,
} from '../types/domain';
import { addDaysToISO, getTodayISO } from './format';

export const LEAD_MAIN_COLUMNS: { stage: LeadStage; label: string }[] = [
  { stage: 'not_contacted', label: 'Not contacted' },
  { stage: 'texted', label: 'Texted' },
  { stage: 'replied', label: 'Replied' },
  { stage: 'booked', label: 'Booked' },
  { stage: 'client', label: 'Client' },
];

export const LEAD_SIDE_LANES: { stage: LeadStage; label: string }[] = [
  { stage: 'no_reply', label: 'No reply' },
  { stage: 'declined', label: 'Declined' },
  { stage: 'opted_out', label: 'Opted out' },
];

export const OBJECTION_LABELS: Record<LeadObjection, string> = {
  none: 'Interested / no objection',
  price: 'Price',
  already_has_someone: 'Already has someone',
  not_interested: 'Not interested',
  timing: 'Timing',
  other: 'Other',
};

export const OBJECTION_REPLIES: Record<
  Exclude<LeadObjection, 'none'>,
  { short: string; warmer: string }
> = {
  price: {
    short:
      'Totally understand, {first_name}. Regular slots drop to {reg_small}–{reg_bakkie} a wash, and January new clients get R20 off. No pressure at all — shout anytime!',
    warmer:
      'Thanks for letting me know, {first_name}! I keep my rates fair for hand-wash + full interior wipe-down right in your driveway so you save the trip out. Regulars save R20–R30 per wash, and I have R20 off your first try in January if you ever want to test it once.',
  },
  already_has_someone: {
    short:
      'Awesome, good to support regular help! Keep my number handy as a backup if they are ever away, {first_name}.',
    warmer:
      'That makes total sense, {first_name} — glad you are sorted! Feel free to keep my number in case your regular person is ever away or you need a quick once-off refresh before a trip.',
  },
  not_interested: {
    short:
      'No problem at all, {first_name}! Thanks for replying — I will take you off my list so I do not bother you again.',
    warmer:
      'Appreciate the honest reply, {first_name}. I will mark you off my message list straight away so you will not get any follow-ups from me. Have a great week!',
  },
  timing: {
    short:
      'All good, {first_name}! Just drop me a message whenever the week opens up — I am in the estate most days.',
    warmer:
      'No rush at all, {first_name}! Life gets busy. I wash in {estate} through the week and Saturday mornings, so just ping me whenever a day suits.',
  },
  other: {
    short:
      'Thanks for replying, {first_name}! Happy to answer any questions if you ever want to try a once-off wash.',
    warmer:
      'Appreciate you getting back to me, {first_name}! Let me know if there is anything specific about water, shade, or timing you would like to check — always happy to chat.',
  },
};

export const CLIENT_SOURCE_LABELS: Record<ClientSource, string> = {
  poster: 'Poster / QR',
  estate_group: 'Estate group',
  cold_text: 'Cold text',
  referral: 'Referral',
  seen_washing: 'Seen washing',
  other: 'Other',
};

export function normalisePhone(phone: string): string {
  const digits = phone.replace(/[^\d+]/g, '');
  if (!digits) return '';
  if (digits.startsWith('+27')) return `27${digits.slice(3)}`;
  if (digits.startsWith('27') && digits.length >= 11) return digits;
  if (digits.startsWith('0') && digits.length >= 9) return `27${digits.slice(1)}`;
  return digits.replace(/^\+/, '');
}

export function getFirstName(fullName: string): string {
  return fullName.trim().split(/\s+/)[0] || 'neighbour';
}

export function parseBulkLeads(
  rawText: string,
  streets: Street[],
  existingLeads: Lead[],
  clients: Client[],
): {
  parsed: {
    name: string;
    phone: string;
    street: string;
    street_id: string;
    is_existing_client: boolean;
    linked_client_id: string | null;
  }[];
  duplicateCount: number;
  existingClientCount: number;
  invalidCount: number;
} {
  const seenPhones = new Set<string>(
    existingLeads.map((l) => normalisePhone(l.phone)).filter(Boolean),
  );
  const clientByPhone = new Map<string, Client>();
  for (const c of clients) {
    const norm = normalisePhone(c.phone);
    if (norm) clientByPhone.set(norm, c);
  }

  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const parsed: {
    name: string;
    phone: string;
    street: string;
    street_id: string;
    is_existing_client: boolean;
    linked_client_id: string | null;
  }[] = [];
  let duplicateCount = 0;
  let existingClientCount = 0;
  let invalidCount = 0;

  for (const line of lines) {
    // Support comma, tab, semicolon, or pipe delimiters
    const parts = line
      .split(/[\t,;|]+/)
      .map((p) => p.trim())
      .filter(Boolean);

    if (parts.length < 2) {
      invalidCount += 1;
      continue;
    }

    const name = parts[0];
    const phone = parts[1];
    const streetText = parts[2] ?? streets[0]?.name ?? 'Ailanto Estate';
    const normPhone = normalisePhone(phone);

    if (!name || normPhone.length < 9) {
      invalidCount += 1;
      continue;
    }

    if (seenPhones.has(normPhone)) {
      duplicateCount += 1;
      continue;
    }
    seenPhones.add(normPhone);

    const matchedStreet = streets.find(
      (s) => s.name.toLowerCase() === streetText.toLowerCase() || s.name.toLowerCase().includes(streetText.toLowerCase()),
    );
    const matchedClient = clientByPhone.get(normPhone) ?? null;
    if (matchedClient) {
      existingClientCount += 1;
    }

    parsed.push({
      name,
      phone,
      street: matchedStreet?.name ?? streetText,
      street_id: matchedStreet?.id ?? '',
      is_existing_client: Boolean(matchedClient),
      linked_client_id: matchedClient?.id ?? null,
    });
  }

  return { parsed, duplicateCount, existingClientCount, invalidCount };
}

export function isQuietHoursNow(settings: Settings, saHour: number): boolean {
  const start = settings.growth_settings?.quiet_hours_start ?? 20;
  const end = settings.growth_settings?.quiet_hours_end ?? 8;
  return saHour < end || saHour >= start;
}

export function getDayOfWeekFromISO(dateISO: string): DayOfWeek {
  const d = new Date(`${dateISO}T12:00:00Z`).getUTCDay();
  const map: DayOfWeek[] = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
  return map[d] ?? 'mon';
}

export function isInSuggestedSendWindow(
  settings: Settings,
  dateISO: string,
  saHHMM: string,
): boolean {
  const gs = settings.growth_settings;
  if (!gs) return false;
  const dow = getDayOfWeekFromISO(dateISO);
  if (!gs.send_window_days.includes(dow)) return false;
  return saHHMM >= gs.send_window_start && saHHMM <= gs.send_window_end;
}

export function fillOutreachMessage(
  templateText: string,
  lead: Pick<Lead, 'name' | 'street' | 'vehicle_note'>,
  settings: Settings,
): string {
  return templateText
    .replace(/\{first_name\}/g, getFirstName(lead.name))
    .replace(/\{street\}/g, lead.street || settings.estate_name)
    .replace(/\{estate\}/g, settings.estate_name)
    .replace(/\{vehicle\}/g, lead.vehicle_note || 'car');
}

export interface OutreachQueueItem {
  lead: Lead;
  variant: 'A' | 'B';
  messageText: string;
}

export function buildOutreachQueue(params: {
  leads: Lead[];
  template: OutreachTemplate | undefined;
  streetFilter: string;
  dailyCap: number;
  settings: Settings;
  todayISO: string;
  saHour: number;
  saHHMM: string;
}): {
  items: OutreachQueueItem[];
  sentTodayCount: number;
  remainingCap: number;
  quietHoursActive: boolean;
  inSuggestedWindow: boolean;
} {
  const { leads, template, streetFilter, dailyCap, settings, todayISO, saHour, saHHMM } = params;

  const sentTodayCount = leads.reduce(
    (sum, l) => sum + l.sends.filter((s) => s.date === todayISO).length,
    0,
  );
  const remainingCap = Math.max(0, dailyCap - sentTodayCount);
  const quietHoursActive = isQuietHoursNow(settings, saHour);
  const inSuggestedWindow = isInSuggestedSendWindow(settings, todayISO, saHHMM);

  if (quietHoursActive || remainingCap <= 0 || !template) {
    return {
      items: [],
      sentTodayCount,
      remainingCap,
      quietHoursActive,
      inSuggestedWindow,
    };
  }

  const isFollowup = template.id === 'followup';

  const eligible = leads.filter((l) => {
    if (l.opted_out || l.do_not_contact) return false;
    if (l.stage === 'declined' || l.stage === 'opted_out' || l.stage === 'booked' || l.stage === 'client') {
      return false;
    }
    if (streetFilter !== 'all' && l.street !== streetFilter && l.street_id !== streetFilter) {
      return false;
    }
    if (l.sends.some((s) => s.date === todayISO)) return false;

    if (isFollowup) {
      // Strictly max ONE follow-up per lead
      if (l.follow_up_sent_count >= 1) return false;
      if (l.stage !== 'texted' && l.stage !== 'no_reply') return false;
      if (l.follow_up_date && l.follow_up_date > todayISO) return false;
      return true;
    }

    return l.stage === 'not_contacted';
  });

  // Alternate A and B across the batch starting opposite of last_variant_used
  let nextVariant: 'A' | 'B' = template.last_variant_used === 'A' ? 'B' : 'A';
  const items: OutreachQueueItem[] = eligible.slice(0, remainingCap).map((lead) => {
    const variant = nextVariant;
    nextVariant = nextVariant === 'A' ? 'B' : 'A';
    const raw = variant === 'A' ? template.variant_a : template.variant_b;
    return {
      lead,
      variant,
      messageText: fillOutreachMessage(raw, lead, settings),
    };
  });

  return {
    items,
    sentTodayCount,
    remainingCap,
    quietHoursActive,
    inSuggestedWindow,
  };
}

export function getTimeBucketLabel(hour: number): string {
  if (hour < 12) return 'Morning (08–12)';
  if (hour < 17) return 'Afternoon (12–17)';
  if (hour < 20) return 'Evening (17–20)';
  return 'Other';
}

export function computeGrowthFunnelAndAttribution(params: {
  leads: Lead[];
  clients: Client[];
  jobs: Job[];
  settings: Settings;
}) {
  const { leads, clients, jobs, settings } = params;

  const totalSent = leads.filter((l) => l.sends.length > 0).length;
  const totalReplied = leads.filter(
    (l) => Boolean(l.replied_at) || l.stage === 'replied' || l.stage === 'booked' || l.stage === 'client',
  ).length;
  const totalBooked = leads.filter((l) => l.stage === 'booked' || l.stage === 'client').length;
  const totalRegulars = leads.filter((l) => {
    if (!l.linked_client_id) return false;
    const cl = clients.find((c) => c.id === l.linked_client_id);
    return Boolean(cl && cl.standing_slot !== 'none');
  }).length;

  const replySpeeds = leads
    .map((l) => l.reply_speed_minutes)
    .filter((v): v is number => typeof v === 'number' && v >= 0);
  const avgReplySpeedMins =
    replySpeeds.length > 0
      ? Math.round(replySpeeds.reduce((a, b) => a + b, 0) / replySpeeds.length)
      : null;

  // Template + A/B stats
  const templatePerf = (['intro', 'followup', 'launch_offer'] as OutreachTemplateKind[]).map((tid) => {
    const sendsA = leads.filter((l) => l.sends.some((s) => s.template_id === tid && s.variant === 'A'));
    const sendsB = leads.filter((l) => l.sends.some((s) => s.template_id === tid && s.variant === 'B'));
    const repliedA = sendsA.filter((l) => Boolean(l.replied_at) && l.last_template_id === tid && l.last_variant === 'A').length;
    const repliedB = sendsB.filter((l) => Boolean(l.replied_at) && l.last_template_id === tid && l.last_variant === 'B').length;
    const totalSends = sendsA.length + sendsB.length;
    const totalReplies = repliedA + repliedB;
    return {
      templateId: tid,
      sendsA: sendsA.length,
      repliedA,
      rateA: sendsA.length > 0 ? Math.round((repliedA / sendsA.length) * 100) : 0,
      sendsB: sendsB.length,
      repliedB,
      rateB: sendsB.length > 0 ? Math.round((repliedB / sendsB.length) * 100) : 0,
      totalSends,
      totalReplies,
      overallRate: totalSends > 0 ? Math.round((totalReplies / totalSends) * 100) : 0,
    };
  });

  // Weekday & time window slice
  const byWeekday = new Map<DayOfWeek, { sent: number; replied: number }>();
  const byWindow = new Map<string, { sent: number; replied: number }>();
  const byStreet = new Map<string, { sent: number; replied: number; booked: number }>();

  for (const l of leads) {
    if (l.sends.length === 0) continue;
    const firstSend = l.sends[0];
    const hasReplied = Boolean(l.replied_at) || l.stage === 'replied' || l.stage === 'booked' || l.stage === 'client';
    const hasBooked = l.stage === 'booked' || l.stage === 'client';

    const wd = byWeekday.get(firstSend.weekday) ?? { sent: 0, replied: 0 };
    wd.sent += 1;
    if (hasReplied) wd.replied += 1;
    byWeekday.set(firstSend.weekday, wd);

    const winLabel = getTimeBucketLabel(firstSend.hour);
    const win = byWindow.get(winLabel) ?? { sent: 0, replied: 0 };
    win.sent += 1;
    if (hasReplied) win.replied += 1;
    byWindow.set(winLabel, win);

    const stName = l.street || 'Unknown';
    const st = byStreet.get(stName) ?? { sent: 0, replied: 0, booked: 0 };
    st.sent += 1;
    if (hasReplied) st.replied += 1;
    if (hasBooked) st.booked += 1;
    byStreet.set(stName, st);
  }

  const bestTemplate = [...templatePerf]
    .filter((t) => t.totalSends > 0)
    .sort((a, b) => b.overallRate - a.overallRate)[0] ?? null;

  const bestWindow = Array.from(byWindow.entries())
    .map(([label, v]) => ({
      label,
      sent: v.sent,
      replied: v.replied,
      rate: v.sent > 0 ? Math.round((v.replied / v.sent) * 100) : 0,
    }))
    .sort((a, b) => b.rate - a.rate || b.sent - a.sent)[0] ?? null;

  // Source attribution (clients + CPA)
  const sources: ClientSource[] = ['referral', 'estate_group', 'poster', 'cold_text', 'seen_washing', 'other'];
  const outreachHourlyCost = Math.max(40, Math.round(settings.hourly_floor * 0.5));
  const totalOutreachSendEvents = leads.reduce((s, l) => s + l.sends.length, 0);
  // Estimate ~3 minutes per outreach send event
  const totalOutreachCost = Math.round(((totalOutreachSendEvents * 3) / 60) * outreachHourlyCost);

  const bySource = sources.map((src) => {
    const srcClients = clients.filter((c) => c.status !== 'lead' && c.source === src);
    const srcClientIds = new Set(srcClients.map((c) => c.id));
    const srcDoneJobs = jobs.filter((j) => j.status === 'done' && srcClientIds.has(j.client_id));
    const revenue = srcDoneJobs.reduce((s, j) => s + j.final_price, 0);
    const avgLtv = srcClients.length > 0 ? Math.round(revenue / srcClients.length) : 0;

    const discountsAndCredits = srcDoneJobs.reduce(
      (s, j) => s + (j.discount_type === 'first_wash' ? j.discount_amount : 0) + (j.referral_credit_applied || 0),
      0,
    );
    const extraTimeCost = src === 'cold_text' ? totalOutreachCost : 0;
    const cpa =
      srcClients.length > 0
        ? Math.round((discountsAndCredits + extraTimeCost) / srcClients.length)
        : 0;

    return {
      source: src,
      label: CLIENT_SOURCE_LABELS[src],
      clientCount: srcClients.length,
      revenue,
      avgLtv,
      cpa,
    };
  });

  return {
    totalSent,
    totalReplied,
    totalBooked,
    totalRegulars,
    replyRate: totalSent > 0 ? Math.round((totalReplied / totalSent) * 100) : 0,
    avgReplySpeedMins,
    templatePerf,
    bestTemplate,
    bestWindow,
    byWeekday: Array.from(byWeekday.entries()),
    byWindow: Array.from(byWindow.entries()),
    byStreet: Array.from(byStreet.entries()),
    bySource,
  };
}

export function getReferrerCreditedCountInMonth(
  referrals: ReferralRecord[],
  referrerClientId: string,
  monthYM: string,
): number {
  return referrals.filter(
    (r) =>
      r.referrer_client_id === referrerClientId &&
      r.status === 'credited' &&
      (r.credited_date ?? r.created_date).startsWith(monthYM),
  ).length;
}

export function canReferrerEarnCredit(
  referrals: ReferralRecord[],
  referrerClientId: string,
  monthYM: string,
  monthlyCap: number,
): boolean {
  return getReferrerCreditedCountInMonth(referrals, referrerClientId, monthYM) < monthlyCap;
}

export interface StreetTakeoverRow {
  street: Street;
  clientCount: number;
  standsCount: number;
  penetrationPct: number;
  hasThreeBadge: boolean;
}

export function computeStreetTakeover(
  streets: Street[],
  clients: Client[],
): {
  rows: StreetTakeoverRow[];
  nextTarget: StreetTakeoverRow | null;
} {
  const activeClients = clients.filter((c) => c.status !== 'lead' && !c.cut_off);

  const rows: StreetTakeoverRow[] = streets.map((street) => {
    const clientCount = activeClients.filter(
      (c) => c.street_id === street.id || c.street.toLowerCase() === street.name.toLowerCase(),
    ).length;
    const standsCount = Math.max(1, street.stands_count || 20);
    const penetrationPct = Math.round((clientCount / standsCount) * 100);
    return {
      street,
      clientCount,
      standsCount,
      penetrationPct,
      hasThreeBadge: clientCount >= 3,
    };
  });

  // Next street to target = lowest penetration with at least 1 existing client
  const withAtLeastOne = rows.filter((r) => r.clientCount >= 1);
  const nextTarget =
    [...withAtLeastOne].sort((a, b) => a.penetrationPct - b.penetrationPct || a.clientCount - b.clientCount)[0] ??
    null;

  return { rows, nextTarget };
}

export function buildMonthlyShareSummary(
  jobs: Job[],
  clients: Client[],
  monthYM: string,
  businessName: string,
): {
  carsWashed: number;
  newRegulars: number;
  text: string;
} {
  const carsWashed = jobs.filter(
    (j) => j.status === 'done' && j.scheduled_start.startsWith(monthYM),
  ).length;
  const newRegulars = clients.filter(
    (c) =>
      c.status !== 'lead' &&
      c.standing_slot !== 'none' &&
      c.joined_date.startsWith(monthYM),
  ).length;
  const text = `This month at ${businessName}: ${carsWashed} ${
    carsWashed === 1 ? 'car' : 'cars'
  } washed${newRegulars > 0 ? `, ${newRegulars} new ${newRegulars === 1 ? 'regular' : 'regulars'}` : ''}. Thank you neighbours!`;

  return { carsWashed, newRegulars, text };
}

export function computeDefaultFollowUpDate(fromISO = getTodayISO(), days = 6): string {
  const clamped = Math.min(7, Math.max(5, days));
  return addDaysToISO(fromISO, clamped);
}
