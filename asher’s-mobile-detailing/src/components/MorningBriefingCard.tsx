import React from 'react';
import { Bell, CheckCircle2, Droplets, Sunrise, X } from 'lucide-react';
import { useApp } from '../store/AppContext';
import type { Job } from '../types/domain';
import { addMinutesToHHMM, getTodayISO } from '../utils/format';
import type { DayVerdictSummary } from '../utils/weatherAdvice';
import { Button } from './ui';

interface MorningBriefingCardProps {
  dayVerdict: DayVerdictSummary;
  todaysJobs: Job[];
  onOpenPackList?: () => void;
}

export const MorningBriefingCard: React.FC<MorningBriefingCardProps> = ({
  dayVerdict,
  todaysJobs,
  onOpenPackList,
}) => {
  const { state, dismissMorningBriefing, reopenMorningBriefing, showToast } = useApp();
  const todayISO = getTodayISO();
  const isDismissed = state.settings.morning_briefing_seen_date === todayISO;
  const packReady = state.settings.pack_list_ready_date === todayISO;

  if (isDismissed) {
    return (
      <button
        type="button"
        onClick={reopenMorningBriefing}
        className="w-full px-4 py-2.5 rounded-[14px] bg-[var(--bg-surface)] hairline-all flex items-center justify-between text-left hover:bg-[var(--bg-secondary)]/50 transition-colors"
      >
        <span className="inline-flex items-center gap-2 text-[14px] font-medium text-[var(--text-secondary)]">
          <Sunrise className="w-4 h-4 text-[#FF9500]" />
          <span>Morning briefing</span>
        </span>
        <span className="text-[13px] font-medium text-[#007AFF]">Show</span>
      </button>
    );
  }

  const lastJob = todaysJobs[todaysJobs.length - 1];
  const predictedFinish = lastJob
    ? addMinutesToHHMM(
        lastJob.scheduled_start.slice(11, 16),
        lastJob.duration_minutes +
          state.settings.setup_minutes +
          state.settings.pack_down_minutes,
      )
    : null;

  const toneColor =
    dayVerdict.tone === 'red'
      ? '#FF3B30'
      : dayVerdict.tone === 'orange'
      ? '#FF9500'
      : '#34C759';

  const handleTestNotification = async () => {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      showToast('Browser notifications are not supported on this device');
      return;
    }
    const perm = await Notification.requestPermission();
    if (perm === 'granted') {
      new Notification(`${state.settings.business_name} · Morning briefing`, {
        body: `${dayVerdict.headline}. ${todaysJobs.length} washes today${
          predictedFinish ? `, finish around ${predictedFinish}` : ''
        }.`,
      });
      showToast('Briefing notification sent');
    } else {
      showToast('Allow notifications in browser settings');
    }
  };

  return (
    <section
      aria-label="Morning briefing"
      className="bg-[var(--bg-surface)] rounded-[16px] hairline-all p-4 space-y-3"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-[10px] bg-[#FF9500]/12 text-[#FF9500] flex items-center justify-center shrink-0">
            <Sunrise className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="text-[16px] font-semibold text-[var(--text-primary)]">
              Morning briefing
            </div>
            <div className="text-[13px] font-medium" style={{ color: toneColor }}>
              {dayVerdict.headline}
              {dayVerdict.bestWindow ? ` · Best ${dayVerdict.bestWindow}` : ''}
            </div>
          </div>
        </div>
        <button
          type="button"
          onClick={dismissMorningBriefing}
          aria-label="Dismiss morning briefing"
          className="w-8 h-8 rounded-full flex items-center justify-center text-[var(--text-tertiary)] hover:bg-[var(--bg-secondary)]"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Today's jobs in order */}
      {todaysJobs.length > 0 ? (
        <div className="rounded-[12px] bg-[var(--bg-secondary)]/60 p-3 space-y-1.5">
          <div className="flex items-center justify-between text-[13px] text-[var(--text-secondary)]">
            <span>
              {todaysJobs.length} {todaysJobs.length === 1 ? 'wash' : 'washes'} today
            </span>
            {predictedFinish && (
              <span className="tabular-nums font-medium text-[var(--text-primary)]">
                Finish about {predictedFinish}
              </span>
            )}
          </div>
          <div className="space-y-1">
            {todaysJobs.map((job, idx) => {
              const client = state.clients.find((c) => c.id === job.client_id);
              return (
                <div
                  key={job.id}
                  className="flex items-center justify-between text-[14px] text-[var(--text-primary)]"
                >
                  <span className="truncate">
                    <span className="tabular-nums font-medium text-[var(--text-secondary)] mr-2">
                      {idx + 1}. {job.scheduled_start.slice(11, 16)}
                    </span>
                    {client?.preferred_name ?? 'Client'}
                  </span>
                  <span className="text-[12px] text-[var(--text-secondary)] shrink-0 ml-2">
                    {client?.street}
                    {client?.stand_number ? ` #${client.stand_number}` : ''}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      ) : (
        <p className="text-[14px] text-[var(--text-secondary)]">
          No washes booked yet for today.
        </p>
      )}

      {/* Gear, hydration & pack status */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[13px] text-[var(--text-secondary)]">
        <span className="inline-flex items-center gap-1.5">
          <Droplets className="w-3.5 h-3.5 text-[#007AFF]" />
          <span>
            Take {dayVerdict.hydrationBottles} water bottles
            {dayVerdict.electrolytesSuggested ? ' + electrolytes' : ''}
          </span>
        </span>
        <button
          type="button"
          onClick={onOpenPackList}
          className="inline-flex items-center gap-1.5 font-medium"
        >
          <CheckCircle2
            className={`w-3.5 h-3.5 ${packReady ? 'text-[#34C759]' : 'text-[#FF9500]'}`}
          />
          <span className={packReady ? 'text-[#34C759]' : 'text-[#007AFF]'}>
            {packReady ? 'Pack list ready' : 'Pack list not checked yet'}
          </span>
        </button>
      </div>

      {dayVerdict.gearList.length > 0 && (
        <div className="text-[13px] text-[var(--text-secondary)]">
          Gear: {dayVerdict.gearList.join(', ')}
        </div>
      )}

      <div className="flex items-center justify-between gap-2 pt-1">
        {state.settings.morning_briefing_delivery === 'notification' ? (
          <button
            type="button"
            onClick={handleTestNotification}
            className="text-[13px] font-medium text-[#007AFF] inline-flex items-center gap-1"
          >
            <Bell className="w-3.5 h-3.5" />
            <span>Send device alert</span>
          </button>
        ) : (
          <span className="text-[12px] text-[var(--text-tertiary)]">
            Scheduled daily at {state.settings.morning_briefing_time}
          </span>
        )}
        <Button
          variant="tinted"
          className="!h-[36px] !px-4 !text-[14px]"
          onClick={dismissMorningBriefing}
        >
          Got it
        </Button>
      </div>
    </section>
  );
};
