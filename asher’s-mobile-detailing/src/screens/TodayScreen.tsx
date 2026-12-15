import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowUp,
  Calendar,
  Check,
  Clock,
  Cloud,
  CloudDrizzle,
  CloudFog,
  CloudLightning,
  CloudRain,
  CloudSun,
  Droplets,
  Map as MapIcon,
  MessageCircle,
  Moon,
  Navigation,
  Play,
  Sun,
} from 'lucide-react';
import { MorningBriefingCard } from '../components/MorningBriefingCard';
import { PackListCard } from '../components/PackListCard';
import { WeatherLandscape } from '../components/WeatherLandscape';
import {
  BottomSheet,
  Button,
  CarAndBucketIllustration,
  EmptyState,
  InsetGroup,
  InsetRow,
  PullToRefresh,
  SelectableChips,
  StatusBadge,
} from '../components/ui';
import { useApp } from '../store/AppContext';
import type { HourlyWeatherPoint, Job } from '../types/domain';
import { findBestTimes } from '../utils/bestTime';
import { getJobAmountOwed } from '../utils/finance';
import {
  addDaysToISO,
  addMinutesToHHMM,
  formatFriendlyDate,
  formatWhatsAppUrl,
  formatZAR,
  getSAHourMinute,
  getTodayISO,
} from '../utils/format';
import { triggerHaptic } from '../utils/haptics';
import { calculateClientDistance } from '../utils/location';
import { CATEGORY_LABELS } from '../utils/pricing';
import { computeClientDueStatus, fillMessageTemplate } from '../utils/retention';
import {
  describeWeatherCode,
  getUVWord,
  getWindCompass,
} from '../utils/weather';
import {
  evaluateDayWeather,
  evaluateHourWeather,
  type HourEvaluation,
} from '../utils/weatherAdvice';

interface TodayScreenProps {
  onOpenAddJob: (opts?: {
    mode?: 'book' | 'log';
    clientId?: string;
    leadId?: string;
    rescheduleJobId?: string;
  }) => void;
  onStartAndOpenJob: (job: Job) => void;
  onFinishJob: (job: Job) => void;
  onOpenScheduleRoute?: () => void;
}

const SmallWeatherIcon: React.FC<{ code: number; isNight?: boolean; className?: string }> = ({
  code,
  isNight,
  className = 'w-4 h-4',
}) => {
  const { kind } = describeWeatherCode(code);
  if (kind === 'thunderstorm') return <CloudLightning className={`${className} text-[#5856D6]`} />;
  if (kind === 'rain') return <CloudRain className={`${className} text-[#007AFF]`} />;
  if (kind === 'drizzle') return <CloudDrizzle className={`${className} text-[#30B0C7]`} />;
  if (kind === 'fog') return <CloudFog className={`${className} text-[#8E8E93]`} />;
  if (kind === 'overcast') return <Cloud className={`${className} text-[#8E8E93]`} />;
  if (kind === 'partly_cloudy') {
    return isNight ? (
      <Cloud className={`${className} text-[#8E8E93]`} />
    ) : (
      <CloudSun className={`${className} text-[#FF9500]`} />
    );
  }
  return isNight ? (
    <Moon className={`${className} text-[#5856D6]`} />
  ) : (
    <Sun className={`${className} text-[#FF9500]`} />
  );
};

interface SwipeableJobRowProps {
  job: Job;
  isNext: boolean;
  clientName: string;
  streetLine: string;
  vehicleLabel: string;
  hideMoney: boolean;
  hourEval: HourEvaluation | null;
  onStart: () => void;
  onReschedule: () => void;
  onOpenActive: () => void;
}

const SwipeableJobRow: React.FC<SwipeableJobRowProps> = ({
  job,
  isNext,
  clientName,
  streetLine,
  vehicleLabel,
  hideMoney,
  hourEval,
  onStart,
  onReschedule,
  onOpenActive,
}) => {
  const [offsetX, setOffsetX] = useState(0);
  const startXRef = useRef<number | null>(null);

  const handleTouchStart = (e: React.TouchEvent) => {
    startXRef.current = e.touches[0].clientX;
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (startXRef.current === null) return;
    const dx = e.touches[0].clientX - startXRef.current;
    setOffsetX(Math.max(-96, Math.min(96, dx)));
  };

  const handleTouchEnd = () => {
    if (offsetX > 56) {
      triggerHaptic('medium');
      onStart();
    } else if (offsetX < -56) {
      triggerHaptic('light');
      onReschedule();
    }
    setOffsetX(0);
    startXRef.current = null;
  };

  const statusTone =
    job.status === 'done'
      ? 'green'
      : job.status === 'in_progress'
      ? 'blue'
      : 'neutral';
  const statusLabel =
    job.status === 'done'
      ? hideMoney
        ? 'Done'
        : job.payment_status === 'paid'
        ? 'Done · Paid'
        : 'Done · Unpaid'
      : job.status === 'in_progress'
      ? 'In progress'
      : 'Scheduled';

  const weatherPillTone =
    hourEval?.verdict === 'avoid'
      ? 'bg-[#FF3B30]/12 text-[#D70015] dark:text-[#FF453A]'
      : hourEval?.verdict === 'careful'
      ? 'bg-[#FF9500]/12 text-[#C97000] dark:text-[#FF9F0A]'
      : 'bg-[var(--bg-secondary)] text-[var(--text-secondary)]';

  return (
    <div className="relative overflow-hidden bg-[var(--bg-surface)]">
      {offsetX !== 0 && (
        <div className="absolute inset-0 flex items-center justify-between px-4 text-[13px] font-semibold pointer-events-none">
          <span className="text-[#007AFF]">Start</span>
          <span className="text-[#FF9500]">Reschedule</span>
        </div>
      )}

      <div
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        style={{
          transform: `translate3d(${offsetX}px, 0, 0)`,
          transition: offsetX === 0 ? 'transform 220ms var(--ease-ios)' : 'none',
        }}
        className={`relative bg-[var(--bg-surface)] px-4 flex items-center justify-between gap-3 ${
          isNext ? 'py-3.5' : 'py-2.5'
        }`}
      >
        <div
          onClick={() => {
            if (job.status === 'in_progress') onOpenActive();
          }}
          className={`min-w-0 flex-1 ${job.status === 'in_progress' ? 'cursor-pointer' : ''}`}
        >
          <div className="flex items-center gap-2">
            <span className="text-[14px] font-semibold tabular-nums text-[var(--text-primary)]">
              {job.scheduled_start.slice(11, 16)}
            </span>
            <span
              className={`truncate font-semibold text-[var(--text-primary)] ${
                isNext ? 'text-[17px]' : 'text-[16px]'
              }`}
            >
              {clientName}
            </span>
          </div>

          <div className="text-[13px] text-[var(--text-secondary)] truncate mt-0.5">
            {streetLine} · {vehicleLabel}
          </div>

          <div className="flex flex-wrap items-center gap-2 mt-1.5">
            {!hideMoney && (
              <>
                <span className="text-[13px] font-medium tabular-nums text-[var(--text-primary)]">
                  {formatZAR(job.final_price)}
                </span>
                <span aria-hidden="true" className="text-[var(--text-tertiary)]">
                  ·
                </span>
              </>
            )}
            <StatusBadge label={statusLabel} tone={statusTone} />

            {hourEval && job.status !== 'done' && (
              <span
                className={`px-2 py-0.5 rounded-[7px] text-[11px] font-medium tabular-nums ${weatherPillTone}`}
              >
                {hourEval.feelsLike}° · {hourEval.rainProb}% · UV {Math.round(hourEval.uv)}
              </span>
            )}
          </div>

          {hourEval && job.status === 'scheduled' && hourEval.verdict !== 'good' && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onReschedule();
              }}
              className="mt-1 text-[12px] font-medium text-[#007AFF]"
            >
              Suggest a better time
            </button>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {job.status === 'in_progress' ? (
            <Button variant="primary" className="!h-[38px] !px-3.5 !text-[15px]" onClick={onOpenActive}>
              Open
            </Button>
          ) : isNext && job.status === 'scheduled' ? (
            <Button
              variant="primary"
              className="!h-[40px] !px-4 !text-[15px]"
              icon={<Play className="w-3.5 h-3.5 fill-current" />}
              onClick={onStart}
            >
              Start
            </Button>
          ) : job.status === 'scheduled' ? (
            <button
              type="button"
              onClick={onReschedule}
              className="min-h-[40px] px-2.5 text-[14px] font-medium text-[#007AFF]"
            >
              Move
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
};

export const TodayScreen: React.FC<TodayScreenProps> = ({
  onOpenAddJob,
  onStartAndOpenJob,
  onFinishJob,
  onOpenScheduleRoute,
}) => {
  const {
    state,
    weather,
    refreshWeather,
    markJobPaid,
    cutoffUnpaidClient,
    rescheduleJob,
    markJobRainedOff,
    keepJobThroughWeatherAlert,
    resolveIssue,
    logClientMessage,
    showToast,
  } = useApp();

  const [explainMetric, setExplainMetric] = useState<{ title: string; body: string } | null>(null);
  const [lateSheetJobId, setLateSheetJobId] = useState<string | null>(null);
  const [lateMinutes, setLateMinutes] = useState<number>(15);
  const [batchMessageOpen, setBatchMessageOpen] = useState(false);
  const [batchSentIds, setBatchSentIds] = useState<string[]>([]);

  const packListRef = useRef<HTMLDivElement>(null);

  const isStaff = state.settings.active_role === 'staff';
  const canSeePhones = !isStaff || state.settings.staff_can_see_phones;

  const todayISO = getTodayISO();
  const tomorrowISO = addDaysToISO(todayISO, 1);
  const { hour: saHour, hhmm: saHHMM } = getSAHourMinute();
  const previewNight = state.weather_preview_mode === 'night';
  const effectiveHour = previewNight ? 22 : saHour;
  const currentIsoPrefix = `${todayISO}T${String(effectiveHour).padStart(2, '0')}`;

  const {
    currentHour,
    prevHour,
    next12Hours,
    todayHours,
    todayDaily,
    tomorrowDaily,
  } = useMemo(() => {
    if (!weather || weather.hourly.length === 0) {
      return {
        currentHour: null,
        prevHour: null,
        next12Hours: [] as HourlyWeatherPoint[],
        todayHours: [] as HourlyWeatherPoint[],
        todayDaily: null,
        tomorrowDaily: null,
      };
    }
    const idx = Math.max(
      0,
      weather.hourly.findIndex((h) => h.time.startsWith(currentIsoPrefix)),
    );
    return {
      currentHour: weather.hourly[idx] ?? weather.hourly[0],
      prevHour: idx > 0 ? weather.hourly[idx - 1] : null,
      next12Hours: weather.hourly.slice(idx, idx + 12),
      todayHours: weather.hourly.filter((h) => h.time.startsWith(todayISO)),
      todayDaily: weather.daily.find((d) => d.date === todayISO) ?? weather.daily[0] ?? null,
      tomorrowDaily:
        weather.daily.find((d) => d.date === tomorrowISO) ?? weather.daily[1] ?? null,
    };
  }, [currentIsoPrefix, todayISO, tomorrowISO, weather]);

  const next3RainProb = useMemo(() => {
    const slice = next12Hours.slice(0, 3);
    if (slice.length === 0) return currentHour?.precipitation_probability ?? 0;
    return Math.max(...slice.map((h) => h.precipitation_probability));
  }, [currentHour?.precipitation_probability, next12Hours]);

  // Day verdict via unified Weather Advice Engine
  const dayVerdict = useMemo(
    () => evaluateDayWeather(todayHours, todayDaily, state.settings),
    [state.settings, todayDaily, todayHours],
  );

  // Today's jobs
  const todaysJobs = useMemo(() => {
    return state.jobs
      .filter(
        (j) =>
          j.scheduled_start.startsWith(todayISO) &&
          j.status !== 'cancelled' &&
          j.status !== 'rained_off' &&
          j.status !== 'no_show',
      )
      .sort((a, b) => a.scheduled_start.localeCompare(b.scheduled_start));
  }, [state.jobs, todayISO]);

  const inProgressJob = todaysJobs.find((j) => j.status === 'in_progress') ?? null;
  const nextScheduledJob = todaysJobs.find((j) => j.status === 'scheduled') ?? null;
  const heroJobId = inProgressJob?.id ?? nextScheduledJob?.id ?? null;

  // Evaluate each job's scheduled hour
  const jobHourEvals = useMemo(() => {
    const map = new Map<string, HourEvaluation>();
    if (!weather || weather.hourly.length === 0) return map;
    for (const j of state.jobs) {
      if (j.status !== 'scheduled' && j.status !== 'in_progress') continue;
      const hrPrefix = j.scheduled_start.slice(0, 13);
      const idx = weather.hourly.findIndex((h) => h.time.startsWith(hrPrefix));
      if (idx >= 0) {
        const adj = [weather.hourly[idx - 1], weather.hourly[idx + 1]].filter(Boolean);
        map.set(j.id, evaluateHourWeather(weather.hourly[idx], state.settings, adj, j.category));
      }
    }
    return map;
  }, [state.jobs, state.settings, weather]);

  // Needs a decision: Today or Tomorrow scheduled jobs facing Avoid / Rain >= likely / Storm / Wind >= stop
  const weatherAlerts = useMemo(() => {
    const t = state.settings.weather_thresholds;
    const candidates = state.jobs
      .filter((j) => {
        const day = j.scheduled_start.slice(0, 10);
        return (
          j.status === 'scheduled' &&
          j.weather_alert_decision !== 'keep' &&
          (day === todayISO || day === tomorrowISO)
        );
      })
      .sort((a, b) => a.scheduled_start.localeCompare(b.scheduled_start));

    return candidates
      .map((job) => {
        const ev = jobHourEvals.get(job.id);
        if (!ev) return null;
        const triggered =
          ev.verdict === 'avoid' ||
          ev.rainProb >= t.rain_likely_pct ||
          ev.isThunderstorm ||
          ev.windSpeed >= t.wind_stop_kmh;
        if (!triggered) return null;

        const client = state.clients.find((c) => c.id === job.client_id) ?? null;
        const vehicle = state.vehicles.find((v) => v.id === job.vehicle_id) ?? null;
        const bestSlots = findBestTimes({
          client,
          category: job.category,
          durationMinutes: job.duration_minutes,
          weather,
          jobs: state.jobs.filter((x) => x.id !== job.id),
          clients: state.clients,
          estateMap: state.estate_map,
          streets: state.streets,
          settings: state.settings,
          daysAhead: 5,
        });
        const suggested = bestSlots[0] ?? null;
        const isRainOrStorm =
          ev.isThunderstorm || ev.rainProb >= t.rain_likely_pct || ev.precipMm > t.rain_heavy_mm;

        return {
          job,
          client,
          vehicle,
          eval: ev,
          suggested,
          isRainOrStorm,
        };
      })
      .filter((x): x is NonNullable<typeof x> => Boolean(x));
  }, [
    jobHourEvals,
    state.clients,
    state.estate_map,
    state.jobs,
    state.settings,
    state.streets,
    state.vehicles,
    todayISO,
    tomorrowISO,
    weather,
  ]);

  const todayStats = useMemo(() => {
    const completed = todaysJobs.filter((j) => j.status === 'done');
    const earned = completed.reduce((s, j) => s + j.final_price + (j.tip || 0), 0);
    const remaining = todaysJobs.filter((j) => j.status !== 'done');
    let finishAbout = '—';
    if (remaining.length > 0) {
      const last = remaining[remaining.length - 1];
      finishAbout = addMinutesToHHMM(
        last.scheduled_start.slice(11, 16),
        last.duration_minutes + state.settings.setup_minutes + state.settings.pack_down_minutes,
      );
    }
    return {
      earned,
      doneCount: completed.length,
      totalCount: todaysJobs.length,
      finishAbout,
    };
  }, [state.settings.pack_down_minutes, state.settings.setup_minutes, todaysJobs]);

  // ETA calculation for next job ("On my way" & "Running late")
  const nextJobEtaInfo = useMemo(() => {
    if (!nextScheduledJob) return null;
    const client = state.clients.find((c) => c.id === nextScheduledJob.client_id);
    if (!client) return null;

    const idx = todaysJobs.findIndex((j) => j.id === nextScheduledJob.id);
    const prevJob = idx > 0 ? todaysJobs[idx - 1] : null;
    const prevClient = prevJob ? state.clients.find((c) => c.id === prevJob.client_id) : null;

    let travelMins = state.settings.travel_buffer_minutes || 5;
    if (prevClient) {
      const d = calculateClientDistance(prevClient, client, state.estate_map, state.streets);
      travelMins = Math.max(2, d.driveMinutes || d.walkMinutes);
    }

    let baseTime = saHHMM;
    if (prevJob && prevJob.status !== 'done') {
      baseTime = addMinutesToHHMM(
        prevJob.scheduled_start.slice(11, 16),
        prevJob.duration_minutes + state.settings.pack_down_minutes,
      );
    }
    const eta = addMinutesToHHMM(baseTime, travelMins);
    return { client, eta, travelMins };
  }, [
    nextScheduledJob,
    saHHMM,
    state.clients,
    state.estate_map,
    state.settings.pack_down_minutes,
    state.settings.travel_buffer_minutes,
    state.streets,
    todaysJobs,
  ]);

  // Do Next (max 3 items: unpaid, open jobs, 2-day issue follow-ups, due standing + week-4 once-off)
  const doNextItems = useMemo(() => {
    const items: {
      id: string;
      title: string;
      reason: string;
      actionLabel: string;
      onAction: () => void;
    }[] = [];

    // 1. Unpaid completed jobs & 2-reminder cutoff alerts (hidden in Staff view)
    if (!isStaff) {
      const cutoffCount = state.settings.reminder_rules?.cutoff_after_count ?? 2;
      for (const j of state.jobs) {
        if (items.length >= 3) break;
        const owed = getJobAmountOwed(j, state.payments);
        if (owed > 0) {
          const cl = state.clients.find((c) => c.id === j.client_id);
          const sentCount = j.payment_reminders_sent?.length ?? 0;
          if (sentCount >= cutoffCount && cl && !cl.cut_off) {
            items.push({
              id: `cutoff_${j.id}`,
              title: `Let go of ${cl.preferred_name} (${formatZAR(owed)})`,
              reason: `${sentCount} reminders sent without payment`,
              actionLabel: 'Cut off',
              onAction: () => cutoffUnpaidClient(cl.id),
            });
          } else {
            items.push({
              id: `unpaid_${j.id}`,
              title: `${cl?.preferred_name ?? 'Client'} · ${formatZAR(owed)}`,
              reason: j.paid_amount ? 'Part-paid — balance outstanding' : 'Wash completed, payment not logged',
              actionLabel: 'Mark paid',
              onAction: () => markJobPaid(j.id),
            });
          }
        }
      }
    }

    // 2. Jobs still in progress
    for (const j of state.jobs) {
      if (items.length >= 3) break;
      if (j.status === 'in_progress') {
        const cl = state.clients.find((c) => c.id === j.client_id);
        items.push({
          id: `prog_${j.id}`,
          title: `${cl?.preferred_name ?? 'Client'} wash open`,
          reason: 'Tap to log payment and finish',
          actionLabel: 'Finish',
          onAction: () => onFinishJob(j),
        });
      }
    }

    // 3. Issue follow-ups due today or earlier (owner only)
    if (!isStaff && items.length < 3) {
      for (const iss of state.issues) {
        if (items.length >= 3) break;
        if (iss.status === 'open' && iss.follow_up_date <= todayISO) {
          const cl = state.clients.find((c) => c.id === iss.client_id);
          items.push({
            id: `issue_${iss.id}`,
            title: `Issue follow-up · ${cl?.preferred_name ?? 'Client'}`,
            reason: iss.note || `Rated ${iss.rating}/5 — check in today`,
            actionLabel: 'Resolve',
            onAction: () => resolveIssue(iss.id),
          });
        }
      }
    }

    // 4. Due-for-wash clients (standing slots + week-4 once-off nudges, ranked by overdue + dirt)
    if (items.length < 3) {
      const dueCandidates = state.clients
        .map((c) => {
          const veh = state.vehicles.find((v) => v.client_id === c.id) ?? null;
          const due = computeClientDueStatus(
            c,
            veh,
            weather,
            state.jobs,
            state.settings,
            todayISO,
          );
          return { client: c, due };
        })
        .filter(({ client, due }) => client.status !== 'lead' && !client.cut_off && (due.isDue || due.isOnceOffNudge))
        .sort((a, b) => b.due.rankScore - a.due.rankScore);

      for (const { client, due } of dueCandidates) {
        if (items.length >= 3) break;
        items.push({
          id: `due_${client.id}`,
          title: `${client.preferred_name}${
            client.standing_slot !== 'none' ? ` (${client.standing_slot})` : ' (once-off)'
          }`,
          reason:
            due.overdueDays > 0
              ? `${due.overdueDays}d overdue · Dirt ${due.dirt.score}`
              : `Due now · Dirt ${due.dirt.score}`,
          actionLabel: 'Book',
          onAction: () => onOpenAddJob({ mode: 'book', clientId: client.id }),
        });
      }
    }

    return items.slice(0, 3);
  }, [
    cutoffUnpaidClient,
    isStaff,
    markJobPaid,
    onFinishJob,
    onOpenAddJob,
    resolveIssue,
    state.clients,
    state.issues,
    state.jobs,
    state.payments,
    state.settings,
    state.vehicles,
    todayISO,
    weather,
  ]);

  const tomorrowBookedCount = useMemo(
    () =>
      state.jobs.filter(
        (j) =>
          j.scheduled_start.startsWith(tomorrowISO) &&
          j.status !== 'cancelled' &&
          j.status !== 'rained_off' &&
          j.status !== 'no_show',
      ).length,
    [state.jobs, tomorrowISO],
  );

  const lateSheetJob = lateSheetJobId
    ? state.jobs.find((j) => j.id === lateSheetJobId) ?? null
    : null;
  const lateClient = lateSheetJob
    ? state.clients.find((c) => c.id === lateSheetJob.client_id) ?? null
    : null;

  const verdictBorderColor =
    dayVerdict.tone === 'red'
      ? 'border-l-[#FF3B30]'
      : dayVerdict.tone === 'orange'
      ? 'border-l-[#FF9500]'
      : 'border-l-[#34C759]';

  const verdictTextColor =
    dayVerdict.tone === 'red'
      ? 'text-[#D70015] dark:text-[#FF453A]'
      : dayVerdict.tone === 'orange'
      ? 'text-[#C97000] dark:text-[#FF9F0A]'
      : 'text-[#248A3D] dark:text-[#34C759]';

  return (
    <div className="min-h-[100dvh] bg-[var(--bg-page)] pb-28 md:pb-12">
      <PullToRefresh
        onRefresh={async () => {
          await refreshWeather();
          showToast('Weather and day updated');
        }}
      >
        <div className="max-w-[960px] mx-auto">
          {/* A. WEATHER LANDSCAPE HERO (flush under status bar, 220px tall) */}
          <WeatherLandscape
            estateName={state.settings.estate_name}
            current={currentHour}
            prevHour={prevHour}
            todayDaily={todayDaily}
            fetchedAt={weather?.fetched_at ?? null}
            isStale={weather?.is_stale}
            jobInProgress={Boolean(inProgressJob)}
            previewNight={previewNight}
          />

          <div className="px-4 pt-4 space-y-5">
            {/* Staff banner indicator if active */}
            {isStaff && (
              <div className="px-3.5 py-2 rounded-[12px] bg-[#5856D6]/10 text-[#5856D6] text-[13px] font-medium flex items-center justify-between">
                <span>Staff view active — money and private totals hidden</span>
              </div>
            )}

            {/* B. MORNING BRIEFING CARD (once per day, dismissible) */}
            <MorningBriefingCard
              dayVerdict={dayVerdict}
              todaysJobs={todaysJobs}
              onOpenPackList={() => {
                packListRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
              }}
            />

            {/* C. RIGHT NOW (one inset group, one horizontal row with hairline dividers) */}
            {currentHour && (
              <section aria-label="Right now weather">
                <div className="bg-[var(--bg-surface)] rounded-[16px] hairline-all grid grid-cols-5 divide-x-[0.5px] divide-[var(--separator)] overflow-hidden">
                  <button
                    type="button"
                    onClick={() =>
                      setExplainMetric({
                        title: `UV ${currentHour.uv_index} (${getUVWord(currentHour.uv_index)})`,
                        body:
                          currentHour.uv_index >= state.settings.weather_thresholds.uv_avoid_midday
                            ? 'Extreme UV. Avoid working 10:00 to 15:00 and reapply sunscreen SPF 50 every 2 hours.'
                            : currentHour.uv_index >= state.settings.weather_thresholds.uv_hat
                            ? 'Sun is strong right now. Wear a hat, sunglasses, and SPF 50 sunscreen.'
                            : 'UV levels are mild right now.',
                      })
                    }
                    className="py-2.5 px-1.5 text-center hover:bg-[var(--bg-secondary)]/50 transition-colors"
                  >
                    <div className="text-[11px] text-[var(--text-secondary)]">UV</div>
                    <div className="text-[14px] font-semibold tabular-nums text-[var(--text-primary)] truncate">
                      {Math.round(currentHour.uv_index)}
                    </div>
                    <div className="text-[11px] text-[var(--text-secondary)] truncate">
                      {getUVWord(currentHour.uv_index)}
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      setExplainMetric({
                        title: `Wind ${currentHour.wind_speed} km/h ${getWindCompass(
                          currentHour.wind_direction,
                        )}`,
                        body:
                          currentHour.wind_speed >= state.settings.weather_thresholds.wind_stop_kmh
                            ? 'Unsafe wind speed. Do not work outdoors.'
                            : currentHour.wind_speed >= state.settings.weather_thresholds.wind_dust_kmh ||
                              currentHour.wind_gusts >= state.settings.weather_thresholds.wind_gust_kmh
                            ? 'Dust and drifting spray. Avoid caravans and micro-buses.'
                            : 'Calm enough for drying without water spots or dust.',
                      })
                    }
                    className="py-2.5 px-1.5 text-center hover:bg-[var(--bg-secondary)]/50 transition-colors"
                  >
                    <div className="text-[11px] text-[var(--text-secondary)]">Wind</div>
                    <div className="text-[14px] font-semibold tabular-nums text-[var(--text-primary)] inline-flex items-center justify-center gap-0.5">
                      <ArrowUp
                        className="w-3 h-3 text-[var(--text-secondary)] shrink-0"
                        style={{ transform: `rotate(${currentHour.wind_direction}deg)` }}
                      />
                      <span>{currentHour.wind_speed}</span>
                    </div>
                    <div className="text-[11px] text-[var(--text-secondary)]">km/h</div>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      setExplainMetric({
                        title: `Rain chance ${next3RainProb}%`,
                        body:
                          next3RainProb >= state.settings.weather_thresholds.rain_reschedule_pct
                            ? 'Heavy rain risk. Suggest rescheduling exterior washes.'
                            : next3RainProb >= state.settings.weather_thresholds.rain_likely_pct
                            ? 'Rain is likely in the next 3 hours. Pack a rain jacket and offer clients a move.'
                            : 'Low chance of rain over the next 3 hours.',
                      })
                    }
                    className="py-2.5 px-1.5 text-center hover:bg-[var(--bg-secondary)]/50 transition-colors"
                  >
                    <div className="text-[11px] text-[var(--text-secondary)]">Rain 3h</div>
                    <div className="text-[14px] font-semibold tabular-nums text-[var(--text-primary)]">
                      {next3RainProb}%
                    </div>
                    <div className="text-[11px] text-[var(--text-secondary)]">chance</div>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      setExplainMetric({
                        title: `Humidity ${currentHour.humidity}%`,
                        body:
                          currentHour.humidity >= state.settings.weather_thresholds.humidity_alert_pct &&
                          currentHour.apparent_temperature >= state.settings.weather_thresholds.humidity_feels_c
                            ? 'Drying will be slow and sweat will not cool you well. Take extra breaks.'
                            : 'Comfortable humidity for clean drying and window wiping.',
                      })
                    }
                    className="py-2.5 px-1.5 text-center hover:bg-[var(--bg-secondary)]/50 transition-colors"
                  >
                    <div className="text-[11px] text-[var(--text-secondary)]">Humidity</div>
                    <div className="text-[14px] font-semibold tabular-nums text-[var(--text-primary)]">
                      {currentHour.humidity}%
                    </div>
                    <div className="text-[11px] text-[var(--text-secondary)]">air</div>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      setExplainMetric({
                        title: 'Sunrise and sunset',
                        body: todayDaily
                          ? `Daylight runs from ${todayDaily.sunrise.slice(
                              11,
                              16,
                            )} to ${todayDaily.sunset.slice(11, 16)}.`
                          : 'Shows first and last daylight for outdoor washes.',
                      })
                    }
                    className="py-2.5 px-1.5 text-center hover:bg-[var(--bg-secondary)]/50 transition-colors"
                  >
                    <div className="text-[11px] text-[var(--text-secondary)]">Sun</div>
                    <div className="text-[12px] font-semibold tabular-nums text-[var(--text-primary)] leading-[16px]">
                      {todayDaily ? todayDaily.sunrise.slice(11, 16) : '05:20'}
                    </div>
                    <div className="text-[11px] tabular-nums text-[var(--text-secondary)] leading-[14px]">
                      {todayDaily ? todayDaily.sunset.slice(11, 16) : '18:55'}
                    </div>
                  </button>
                </div>
              </section>
            )}

            {/* D. HOUR STRIP (next 12 hours with Good / Careful / Avoid verdict + tap for reason) */}
            {next12Hours.length > 0 && (
              <section aria-label="Hourly forecast">
                <div className="flex gap-1.5 overflow-x-auto no-scrollbar pb-1">
                  {next12Hours.map((h, idx) => {
                    const hh = h.time.slice(11, 16);
                    const hrNum = parseInt(hh.slice(0, 2), 10);
                    const isNightHr = hrNum < 6 || hrNum >= 19;
                    const adj = [next12Hours[idx - 1], next12Hours[idx + 1]].filter(Boolean);
                    const evalH = evaluateHourWeather(h, state.settings, adj);
                    const isCurrent = idx === 0;
                    const verdictBorder =
                      evalH.verdict === 'avoid'
                        ? 'border-b-2 border-b-[#FF3B30]'
                        : evalH.verdict === 'careful'
                        ? 'border-b-2 border-b-[#FF9500]'
                        : 'border-b-2 border-b-[#34C759]';

                    return (
                      <button
                        key={h.time}
                        type="button"
                        onClick={() =>
                          setExplainMetric({
                            title: `${hh} · ${
                              evalH.verdict === 'good'
                                ? 'Good'
                                : evalH.verdict === 'careful'
                                ? 'Careful'
                                : 'Avoid'
                            }`,
                            body: `${evalH.reason} Temp ${h.temperature}° (feels like ${h.apparent_temperature}°), rain ${h.precipitation_probability}%, UV ${Math.round(
                              h.uv_index,
                            )}, wind ${h.wind_speed} km/h.`,
                          })
                        }
                        className={`min-w-[56px] py-2 px-1.5 rounded-[12px] flex flex-col items-center gap-1 shrink-0 transition-colors ${
                          isCurrent
                            ? 'bg-[#007AFF]/10 hairline-all border-[#007AFF]/30'
                            : 'bg-[var(--bg-surface)] hairline-all'
                        } ${verdictBorder}`}
                      >
                        <span
                          className={`text-[12px] tabular-nums ${
                            isCurrent
                              ? 'font-semibold text-[#007AFF]'
                              : 'text-[var(--text-secondary)]'
                          }`}
                        >
                          {isCurrent ? 'Now' : hh.slice(0, 2)}
                        </span>
                        <SmallWeatherIcon code={h.weather_code} isNight={isNightHr} />
                        <span className="text-[14px] font-semibold tabular-nums text-[var(--text-primary)]">
                          {h.temperature}°
                        </span>
                        <span className="text-[11px] tabular-nums text-[var(--text-secondary)]">
                          {h.precipitation_probability}%
                        </span>
                      </button>
                    );
                  })}
                </div>
              </section>
            )}

            {/* E. DAY VERDICT CARD (Headline, windows, heat capacity, hydration & safety note) */}
            <section
              aria-label="Day weather verdict"
              className={`bg-[var(--bg-surface)] rounded-[16px] hairline-all border-l-4 ${verdictBorderColor} p-4 space-y-2.5`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="space-y-0.5">
                  <div className={`text-[16px] font-semibold ${verdictTextColor}`}>
                    {dayVerdict.headline}
                  </div>
                  <p className="text-[14px] leading-[19px] text-[var(--text-primary)]">
                    {dayVerdict.summaryReason}
                  </p>
                </div>
              </div>

              {(dayVerdict.bestWindow || dayVerdict.worstWindow || dayVerdict.capacityReason) && (
                <div className="flex flex-wrap gap-x-4 gap-y-1 text-[13px] text-[var(--text-secondary)]">
                  {dayVerdict.bestWindow && (
                    <span>
                      Best <strong className="text-[var(--text-primary)]">{dayVerdict.bestWindow}</strong>
                    </span>
                  )}
                  {dayVerdict.worstWindow && (
                    <span>
                      Avoid <strong className="text-[#FF3B30]">{dayVerdict.worstWindow}</strong>
                    </span>
                  )}
                  {dayVerdict.capacityReason && (
                    <span className="text-[#C97000] dark:text-[#FF9F0A] font-medium">
                      {dayVerdict.capacityReason}
                    </span>
                  )}
                </div>
              )}

              <div className="flex items-center gap-2 text-[13px] text-[var(--text-secondary)]">
                <Droplets className="w-4 h-4 text-[#007AFF] shrink-0" />
                <span>
                  Hydration: {dayVerdict.hydrationBottles} bottles ({dayVerdict.hydrationMlPerHour} ml/h)
                  {dayVerdict.electrolytesSuggested ? ' + electrolytes' : ''}
                  {dayVerdict.waterBreakMinutes
                    ? ` · break every ${dayVerdict.waterBreakMinutes} min`
                    : ''}
                </span>
              </div>

              {dayVerdict.isHeatAdvisory && (
                <p className="text-[12px] leading-[16px] text-[var(--text-tertiary)] pt-0.5">
                  {dayVerdict.guidanceFootnote}
                </p>
              )}
            </section>

            {/* F. NEEDS A DECISION (Weather-change alerts on scheduled jobs) */}
            {weatherAlerts.length > 0 && (
              <section className="space-y-2">
                <div className="flex items-center justify-between px-1">
                  <h2 className="type-headline text-[var(--text-primary)] inline-flex items-center gap-1.5">
                    <AlertTriangle className="w-4 h-4 text-[#FF9500]" />
                    <span>Needs a decision</span>
                  </h2>
                  {weatherAlerts.length >= 2 && canSeePhones && (
                    <button
                      type="button"
                      onClick={() => {
                        setBatchSentIds([]);
                        setBatchMessageOpen(true);
                      }}
                      className="text-[14px] font-medium text-[#007AFF]"
                    >
                      Message all affected
                    </button>
                  )}
                </div>

                <div className="space-y-2.5">
                  {weatherAlerts.map(({ job, client, vehicle, eval: ev, suggested, isRainOrStorm }) => {
                    const tpl = isRainOrStorm
                      ? state.settings.message_templates.rain_reschedule
                      : state.settings.message_templates.heat_reschedule;
                    const oldLabel = `${formatFriendlyDate(job.scheduled_start.slice(0, 10))} ${job.scheduled_start.slice(11, 16)}`;
                    const sugLabel = suggested ? suggested.label : 'an earlier cooler slot';
                    const waText = fillMessageTemplate(tpl, {
                      first_name: client?.preferred_name ?? 'there',
                      old_time: oldLabel,
                      suggested_time: sugLabel,
                    });

                    return (
                      <div
                        key={job.id}
                        className="bg-[var(--bg-surface)] rounded-[16px] hairline-all p-4 space-y-3"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="text-[16px] font-semibold text-[var(--text-primary)]">
                              {client?.preferred_name ?? 'Client'} · {oldLabel}
                            </div>
                            <div className="text-[13px] text-[var(--text-secondary)]">
                              {vehicle ? `${vehicle.make} ${vehicle.model}` : CATEGORY_LABELS[job.category]} ·{' '}
                              <span className="text-[#D70015] dark:text-[#FF453A] font-medium">
                                {ev.reason}
                              </span>
                            </div>
                          </div>
                        </div>

                        <div className="flex flex-wrap gap-2">
                          {suggested && (
                            <Button
                              variant="primary"
                              className="!h-[38px] !px-3.5 !text-[14px]"
                              onClick={() => {
                                triggerHaptic('success');
                                rescheduleJob(job.id, `${suggested.dateISO}T${suggested.time}`);
                              }}
                            >
                              Move to {suggested.label}
                            </Button>
                          )}
                          <Button
                            variant="tinted"
                            className="!h-[38px] !px-3 !text-[14px]"
                            onClick={() => keepJobThroughWeatherAlert(job.id)}
                          >
                            Keep it
                          </Button>
                          <Button
                            variant="tinted"
                            className="!h-[38px] !px-3 !text-[14px]"
                            onClick={() => onOpenAddJob({ rescheduleJobId: job.id })}
                          >
                            Pick another time
                          </Button>
                          {isRainOrStorm && (
                            <Button
                              variant="destructive"
                              className="!h-[38px] !px-3 !text-[14px]"
                              onClick={() => markJobRainedOff(job.id)}
                            >
                              Rain off
                            </Button>
                          )}
                        </div>

                        {canSeePhones && client && !client.do_not_contact && client.phone && (
                          <button
                            type="button"
                            onClick={() => {
                              logClientMessage(
                                client.id,
                                isRainOrStorm ? 'rain_reschedule' : 'heat_reschedule',
                                waText,
                              );
                              window.open(
                                formatWhatsAppUrl(client.phone, waText),
                                '_blank',
                                'noopener,noreferrer',
                              );
                            }}
                            className="inline-flex items-center gap-1.5 text-[14px] font-medium text-[#007AFF]"
                          >
                            <MessageCircle className="w-4 h-4" />
                            <span>Message {client.preferred_name} on WhatsApp</span>
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </section>
            )}

            {/* G. PACK LIST */}
            <div ref={packListRef}>
              <PackListCard dayVerdict={dayVerdict} />
            </div>

            {/* H. TODAY'S PLAN */}
            <section className="space-y-2">
              <div className="flex items-center justify-between px-1">
                <h2 className="type-headline text-[var(--text-primary)]">Today’s plan</h2>
                <div className="flex items-center gap-3">
                  {todaysJobs.length > 0 && onOpenScheduleRoute && (
                    <button
                      type="button"
                      onClick={onOpenScheduleRoute}
                      className="text-[14px] font-medium text-[#007AFF] inline-flex items-center gap-1"
                    >
                      <MapIcon className="w-3.5 h-3.5" />
                      <span>Day route</span>
                    </button>
                  )}
                  {todaysJobs.length > 0 && (
                    <button
                      type="button"
                      onClick={() => onOpenAddJob({ mode: 'book' })}
                      className="text-[15px] font-medium text-[#007AFF]"
                    >
                      Book wash
                    </button>
                  )}
                </div>
              </div>

              {todaysJobs.length === 0 ? (
                <div className="bg-[var(--bg-surface)] rounded-[16px] hairline-all">
                  <EmptyState
                    illustration={<CarAndBucketIllustration />}
                    sentence="Nothing booked today"
                    buttonLabel="Book a wash"
                    onAction={() => onOpenAddJob({ mode: 'book' })}
                  />
                </div>
              ) : (
                <>
                  <InsetGroup>
                    {todaysJobs.map((job) => {
                      const client = state.clients.find((c) => c.id === job.client_id);
                      const vehicle = state.vehicles.find((v) => v.id === job.vehicle_id);
                      return (
                        <SwipeableJobRow
                          key={job.id}
                          job={job}
                          isNext={job.id === heroJobId}
                          clientName={client?.preferred_name ?? client?.full_name ?? 'Client'}
                          streetLine={`${client?.street ?? ''}${
                            client?.stand_number ? ` #${client.stand_number}` : ''
                          }`}
                          vehicleLabel={
                            vehicle
                              ? `${vehicle.make} ${vehicle.model}`
                              : CATEGORY_LABELS[job.category]
                          }
                          hideMoney={isStaff}
                          hourEval={jobHourEvals.get(job.id) ?? null}
                          onStart={() => onStartAndOpenJob(job)}
                          onReschedule={() => onOpenAddJob({ rescheduleJobId: job.id })}
                          onOpenActive={() => onStartAndOpenJob(job)}
                        />
                      );
                    })}
                  </InsetGroup>

                  {/* Quick On my way / Running late buttons for the next scheduled job */}
                  {nextScheduledJob &&
                    nextJobEtaInfo &&
                    canSeePhones &&
                    !nextJobEtaInfo.client.do_not_contact &&
                    nextJobEtaInfo.client.phone && (
                      <div className="flex flex-wrap gap-2 px-1">
                        <Button
                          variant="tinted"
                          className="!h-[38px] !px-3.5 !text-[14px]"
                          icon={<Navigation className="w-3.5 h-3.5" />}
                          onClick={() => {
                            const msg = fillMessageTemplate(
                              state.settings.message_templates.on_my_way,
                              {
                                first_name: nextJobEtaInfo.client.preferred_name,
                                eta: nextJobEtaInfo.eta,
                              },
                            );
                            logClientMessage(nextJobEtaInfo.client.id, 'on_my_way', msg);
                            window.open(
                              formatWhatsAppUrl(nextJobEtaInfo.client.phone, msg),
                              '_blank',
                              'noopener,noreferrer',
                            );
                          }}
                        >
                          On my way ({nextJobEtaInfo.eta})
                        </Button>
                        <Button
                          variant="tinted"
                          className="!h-[38px] !px-3.5 !text-[14px]"
                          icon={<Clock className="w-3.5 h-3.5" />}
                          onClick={() => {
                            setLateMinutes(15);
                            setLateSheetJobId(nextScheduledJob.id);
                          }}
                        >
                          Running late
                        </Button>
                      </div>
                    )}

                  <p className="px-1 text-[13px] leading-[18px] text-[var(--text-secondary)] tabular-nums">
                    {!isStaff ? `Today so far ${formatZAR(todayStats.earned)} · ` : ''}
                    {todayStats.doneCount} of {todayStats.totalCount} washes
                    {todayStats.finishAbout !== '—'
                      ? ` · finish about ${todayStats.finishAbout}`
                      : ''}
                  </p>
                </>
              )}
            </section>

            {/* I. DO NEXT (max 3 items, hidden if empty) */}
            {doNextItems.length > 0 && (
              <InsetGroup header="Do next">
                {doNextItems.map((item) => (
                  <InsetRow
                    key={item.id}
                    title={item.title}
                    subtitle={item.reason}
                    rightControl={
                      <Button
                        variant="tinted"
                        className="!h-[36px] !px-3 !text-[14px]"
                        onClick={item.onAction}
                      >
                        {item.actionLabel}
                      </Button>
                    }
                  />
                ))}
              </InsetGroup>
            )}

            {/* J. TOMORROW (compact row) */}
            {tomorrowDaily && (
              <InsetGroup header="Tomorrow">
                <InsetRow
                  leadingIcon={<SmallWeatherIcon code={tomorrowDaily.weather_code} />}
                  leadingIconBg="transparent"
                  title={`${tomorrowDaily.temp_max}° / ${tomorrowDaily.temp_min}°`}
                  subtitle={`${tomorrowDaily.precipitation_probability_max}% rain chance`}
                  trailingValue={
                    <span className="inline-flex items-center gap-1.5 text-[15px] text-[var(--text-secondary)]">
                      <Calendar className="w-4 h-4" />
                      <span>{tomorrowBookedCount} booked</span>
                    </span>
                  }
                />
              </InsetGroup>
            )}
          </div>
        </div>
      </PullToRefresh>

      {/* Right Now / Hourly explanation sheet */}
      <BottomSheet
        open={Boolean(explainMetric)}
        onClose={() => setExplainMetric(null)}
        title={explainMetric?.title}
        height="medium"
        footer={
          <Button variant="primary" fullWidth onClick={() => setExplainMetric(null)}>
            Got it
          </Button>
        }
      >
        <p className="type-body text-[var(--text-primary)]">{explainMetric?.body}</p>
      </BottomSheet>

      {/* Running Late message picker sheet */}
      <BottomSheet
        open={Boolean(lateSheetJob && lateClient)}
        onClose={() => setLateSheetJobId(null)}
        title={`Running late for ${lateClient?.preferred_name ?? ''}`}
        height="medium"
        footer={
          lateClient ? (
            <Button
              variant="primary"
              fullWidth
              icon={<MessageCircle className="w-4 h-4" />}
              onClick={() => {
                const base = lateSheetJob?.scheduled_start.slice(11, 16) || saHHMM;
                const newEta = addMinutesToHHMM(base, lateMinutes);
                const msg = fillMessageTemplate(state.settings.message_templates.running_late, {
                  first_name: lateClient.preferred_name,
                  delay: String(lateMinutes),
                  eta: newEta,
                });
                logClientMessage(lateClient.id, 'running_late', msg);
                window.open(
                  formatWhatsAppUrl(lateClient.phone, msg),
                  '_blank',
                  'noopener,noreferrer',
                );
                setLateSheetJobId(null);
              }}
            >
              Open WhatsApp
            </Button>
          ) : undefined
        }
      >
        <div className="space-y-4">
          <div>
            <div className="text-[14px] font-medium text-[var(--text-secondary)] mb-2">
              How many minutes behind?
            </div>
            <SelectableChips
              options={[
                { value: '10', label: '10 min' },
                { value: '15', label: '15 min' },
                { value: '20', label: '20 min' },
                { value: '30', label: '30 min' },
              ]}
              value={String(lateMinutes)}
              onChange={(v) => setLateMinutes(parseInt(v, 10) || 15)}
            />
          </div>
          {lateClient && (
            <div className="p-3 rounded-[12px] bg-[var(--bg-secondary)] text-[14px] text-[var(--text-primary)]">
              {fillMessageTemplate(state.settings.message_templates.running_late, {
                first_name: lateClient.preferred_name,
                delay: String(lateMinutes),
                eta: addMinutesToHHMM(
                  lateSheetJob?.scheduled_start.slice(11, 16) || saHHMM,
                  lateMinutes,
                ),
              })}
            </div>
          )}
        </div>
      </BottomSheet>

      {/* Message all affected sequential sheet */}
      <BottomSheet
        open={batchMessageOpen}
        onClose={() => setBatchMessageOpen(false)}
        title="Message affected clients"
        height="medium"
        footer={
          <Button variant="tinted" fullWidth onClick={() => setBatchMessageOpen(false)}>
            Done
          </Button>
        }
      >
        <div className="space-y-2.5">
          <p className="text-[14px] text-[var(--text-secondary)]">
            Tap each client to open their pre-filled WhatsApp message. Nothing sends automatically.
          </p>
          {weatherAlerts.map(({ job, client, suggested, isRainOrStorm }) => {
            if (!client || client.do_not_contact || !client.phone) return null;
            const sent = batchSentIds.includes(job.id);
            const tpl = isRainOrStorm
              ? state.settings.message_templates.rain_reschedule
              : state.settings.message_templates.heat_reschedule;
            const oldLabel = `${formatFriendlyDate(job.scheduled_start.slice(0, 10))} ${job.scheduled_start.slice(11, 16)}`;
            const waText = fillMessageTemplate(tpl, {
              first_name: client.preferred_name,
              old_time: oldLabel,
              suggested_time: suggested?.label ?? 'an earlier cooler slot',
            });
            return (
              <div
                key={job.id}
                className="p-3 rounded-[12px] bg-[var(--bg-secondary)]/60 flex items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <div className="text-[15px] font-semibold text-[var(--text-primary)]">
                    {client.preferred_name}
                  </div>
                  <div className="text-[12px] text-[var(--text-secondary)] truncate">
                    {oldLabel} {suggested ? `→ ${suggested.label}` : ''}
                  </div>
                </div>
                <Button
                  variant={sent ? 'tinted' : 'primary'}
                  className="!h-[36px] !px-3 !text-[14px]"
                  onClick={() => {
                    setBatchSentIds((prev) => [...prev, job.id]);
                    logClientMessage(
                      client.id,
                      isRainOrStorm ? 'rain_reschedule' : 'heat_reschedule',
                      waText,
                    );
                    window.open(formatWhatsAppUrl(client.phone, waText), '_blank', 'noopener,noreferrer');
                  }}
                >
                  {sent ? 'Opened' : 'Send'}
                </Button>
              </div>
            );
          })}
        </div>
      </BottomSheet>
    </div>
  );
};
