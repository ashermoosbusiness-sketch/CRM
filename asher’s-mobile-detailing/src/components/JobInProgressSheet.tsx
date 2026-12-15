import React, { useEffect, useRef, useState } from 'react';
import { Camera, Check, Droplets, MapPin, Navigation, Pause, Play, X } from 'lucide-react';
import { getElapsedJobMs, useApp } from '../store/AppContext';
import type { HourlyWeatherPoint, Job } from '../types/domain';
import { compressPhotoFile, formatElapsedHMS, formatZAR } from '../utils/format';
import { triggerHaptic } from '../utils/haptics';
import { CATEGORY_LABELS } from '../utils/pricing';
import { evaluateHourWeather } from '../utils/weatherAdvice';
import { Button, Switch } from './ui';

interface JobInProgressSheetProps {
  job: Job | null;
  currentWeather: HourlyWeatherPoint | null;
  onClose: () => void;
  onRequestFinish: (job: Job) => void;
}

export const JobInProgressSheet: React.FC<JobInProgressSheetProps> = ({
  job,
  currentWeather,
  onClose,
  onRequestFinish,
}) => {
  const { state, pauseJob, resumeJob, updateJob, updateJobChecklist, updateClient, showToast } =
    useApp();
  const [elapsedMs, setElapsedMs] = useState(0);
  const [showGpsPrompt, setShowGpsPrompt] = useState(false);
  const [gpsLoading, setGpsLoading] = useState(false);
  const photoInputRef = useRef<HTMLInputElement>(null);

  const isStaff = state.settings.active_role === 'staff';

  useEffect(() => {
    if (!job) return;
    const tick = () => setElapsedMs(getElapsedJobMs(job, Date.now()));
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [job]);

  if (!job) return null;

  const client = state.clients.find((c) => c.id === job.client_id);
  const vehicle = state.vehicles.find((v) => v.id === job.vehicle_id);
  const isRunning = Boolean(job.timer_running_since);
  const elapsedMinutes = Math.floor(elapsedMs / 60000);
  const feelsLike = currentWeather?.apparent_temperature ?? null;

  const hourEval = currentWeather
    ? evaluateHourWeather(currentWeather, state.settings, [], job.category)
    : null;
  const breakInterval = hourEval?.waterBreakMinutes ?? 90;
  const showWaterBreak =
    elapsedMinutes >= breakInterval ||
    (feelsLike !== null && feelsLike >= 32) ||
    Boolean(hourEval?.waterBreakMinutes);

  const handleBeforePhoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressPhotoFile(file);
      updateJob(job.id, {
        photos_before: [...job.photos_before, compressed],
        checklist: { ...job.checklist, before_photo: true },
      });
      showToast('Before photo saved');
    } catch {
      showToast('Could not save photo');
    }
    e.target.value = '';
  };

  const handleSaveGpsHere = () => {
    if (!client) return;
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      showToast('Location is unavailable in this browser');
      return;
    }
    setGpsLoading(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setGpsLoading(false);
        const accuracy = Math.round(pos.coords.accuracy || 0);
        updateClient(client.id, {
          latitude: Number(pos.coords.latitude.toFixed(6)),
          longitude: Number(pos.coords.longitude.toFixed(6)),
          location_accuracy_m: accuracy,
          location_source: 'gps',
        });
        setShowGpsPrompt(false);
        if (accuracy > 50) {
          showToast(`Saved (${accuracy} m accuracy — try again outside for a closer pin)`);
        } else {
          showToast(`House location saved (${accuracy} m)`);
        }
      },
      () => {
        setGpsLoading(false);
        showToast('Allow location permission in your browser to save this gate');
      },
      { enableHighAccuracy: true, timeout: 10000 },
    );
  };

  const hasCoords = Boolean(client && client.latitude !== null && client.longitude !== null);
  const lowAccuracy = Boolean(
    client && client.location_accuracy_m && client.location_accuracy_m > 50,
  );

  return (
    <div
      className="fixed inset-0 z-50 bg-[var(--bg-page)] flex flex-col animate-ios-slide"
      role="dialog"
      aria-modal="true"
      aria-label="Job in progress"
    >
      <input
        ref={photoInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        onChange={handleBeforePhoto}
        className="hidden"
      />

      {/* Top Bar */}
      <header className="pt-safe px-4 h-[52px] flex items-center justify-between hairline-b shrink-0">
        <button
          type="button"
          onClick={onClose}
          className="min-h-[44px] px-2 -ml-2 text-[#007AFF] text-[17px] font-medium inline-flex items-center gap-1"
        >
          <X className="w-5 h-5" />
          <span>Back</span>
        </button>
        <div className="text-[17px] font-semibold text-[var(--text-primary)] truncate">
          {client?.preferred_name ?? 'Wash in progress'}
        </div>
        <div className="w-16" />
      </header>

      <div className="flex-1 overflow-y-auto px-4 py-6 max-w-[560px] w-full mx-auto space-y-5">
        {/* Client & Vehicle Summary */}
        <div className="text-center space-y-2">
          <div className="type-title-2 text-[var(--text-primary)]">
            {isStaff ? client?.preferred_name : client?.full_name}
          </div>
          <div className="type-subhead text-[var(--text-secondary)]">
            {client?.street}
            {client?.stand_number ? ` #${client.stand_number}` : ''} ·{' '}
            {vehicle ? `${vehicle.make} ${vehicle.model}` : CATEGORY_LABELS[job.category]}
            {!isStaff && (
              <>
                {' '}
                · <span className="tabular-nums">{formatZAR(job.final_price)}</span>
              </>
            )}
          </div>

          {client && (
            <div className="flex flex-wrap items-center justify-center gap-1.5 pt-0.5">
              {client.shade_available && (
                <span className="px-2.5 py-1 rounded-[8px] bg-[#34C759]/12 text-[#248A3D] dark:text-[#34C759] text-[12px] font-medium">
                  Shade available
                </span>
              )}
              {client.dog_present && (
                <span className="px-2.5 py-1 rounded-[8px] bg-[#FF9500]/12 text-[#C97000] dark:text-[#FF9F0A] text-[12px] font-medium">
                  Dog in yard
                </span>
              )}
              {client.tap_location_note && (
                <span className="px-2.5 py-1 rounded-[8px] bg-[#007AFF]/10 text-[#007AFF] text-[12px] font-medium">
                  Tap: {client.tap_location_note}
                </span>
              )}
            </div>
          )}

          {isStaff && client?.notes && (
            <div className="text-[13px] text-[var(--text-secondary)] px-3 py-1.5 rounded-[10px] bg-[var(--bg-secondary)] inline-block">
              Access note: {client.notes}
            </div>
          )}
        </div>

        {/* Large Tabular Timer */}
        <div className="py-6 rounded-[20px] bg-[var(--bg-secondary)]/60 hairline-all text-center space-y-2">
          <div className="text-[52px] leading-[58px] font-light tabular-nums tracking-[-0.02em] text-[var(--text-primary)]">
            {formatElapsedHMS(elapsedMs)}
          </div>
          <div className="text-[14px] text-[var(--text-secondary)] tabular-nums">
            Target {job.duration_minutes} min · {isRunning ? 'Running' : 'Paused'}
          </div>
        </div>

        {/* Live Weather & Water Break Prompt */}
        {(feelsLike !== null || showWaterBreak) && (
          <div
            className={`px-4 py-3 rounded-[14px] flex items-center gap-3 ${
              showWaterBreak
                ? 'bg-[#FF9500]/12 text-[#C97000] dark:text-[#FF9500]'
                : 'bg-[var(--bg-secondary)] text-[var(--text-secondary)]'
            }`}
          >
            <Droplets className="w-5 h-5 shrink-0" />
            <div className="text-[14px] font-medium">
              <div>
                {feelsLike !== null ? `Feels like ${feelsLike}°` : 'Active wash'}
                {hourEval?.waterBreakMinutes
                  ? ` · water break every ${hourEval.waterBreakMinutes} min`
                  : elapsedMinutes >= 90
                  ? ' · 90 min reached — take a water break'
                  : ''}
              </div>
              {hourEval && (
                <div className="text-[12px] opacity-85">
                  Drink {hourEval.hydrationMlPerHour} ml/h
                  {hourEval.electrolytesSuggested ? ' with electrolytes' : ''}
                </div>
              )}
            </div>
          </div>
        )}

        {/* Save House Location right at the gate */}
        {client && (
          <div className="rounded-[14px] bg-[var(--bg-surface)] hairline-all p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="text-[15px] font-medium text-[var(--text-primary)] inline-flex items-center gap-1.5">
                  <MapPin className="w-4 h-4 text-[#007AFF]" />
                  <span>
                    {hasCoords ? 'House location saved' : 'Save house location'}
                  </span>
                </div>
                <div className="text-[12px] text-[var(--text-secondary)]">
                  {hasCoords
                    ? `${client.location_source === 'gps' ? 'GPS' : client.location_source}${
                        client.location_accuracy_m ? ` · ${client.location_accuracy_m} m accuracy` : ''
                      }`
                    : 'Not saved yet — capture GPS while at the gate'}
                </div>
              </div>
              <Button
                variant={hasCoords && !lowAccuracy ? 'tinted' : 'primary'}
                className="!h-[36px] !px-3 !text-[14px] shrink-0"
                icon={<Navigation className="w-3.5 h-3.5" />}
                onClick={() => setShowGpsPrompt((v) => !v)}
              >
                {lowAccuracy ? 'Retry GPS' : hasCoords ? 'Update' : 'Save GPS'}
              </Button>
            </div>

            {lowAccuracy && (
              <p className="text-[12px] text-[#C97000] dark:text-[#FF9F0A]">
                Accuracy is over 50 m. Step out into the driveway and try again for a tighter pin.
              </p>
            )}

            {showGpsPrompt && (
              <div className="p-3 rounded-[10px] bg-[var(--bg-secondary)] space-y-2">
                <p className="text-[13px] text-[var(--text-secondary)]">
                  Uses your phone’s GPS to pin this house for back-to-back routing and Maps navigation. Your browser may ask for location permission.
                </p>
                <div className="flex gap-2">
                  <Button
                    variant="tinted"
                    className="!h-[36px] flex-1"
                    onClick={() => setShowGpsPrompt(false)}
                  >
                    Cancel
                  </Button>
                  <Button
                    variant="primary"
                    className="!h-[36px] flex-1"
                    disabled={gpsLoading}
                    onClick={handleSaveGpsHere}
                  >
                    {gpsLoading ? 'Locating…' : 'Allow and save'}
                  </Button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Helper Switch */}
        <div className="px-4 py-3 rounded-[14px] bg-[var(--bg-surface)] hairline-all flex items-center justify-between">
          <div>
            <div className="text-[16px] text-[var(--text-primary)]">Helper present</div>
            <div className="text-[13px] text-[var(--text-secondary)]">
              Tracks solo vs duo timing separately
            </div>
          </div>
          <Switch
            checked={job.helper_present}
            onChange={(val) => updateJob(job.id, { helper_present: val })}
            label="Helper present"
          />
        </div>

        {/* Pre-job Checklist Chips & Camera */}
        <div className="space-y-2.5">
          <div className="text-[15px] font-medium text-[var(--text-secondary)]">Pre-job check</div>
          <div className="flex flex-wrap gap-2">
            {[
              { key: 'before_photo' as const, label: 'Before photo taken' },
              { key: 'tap_and_shade' as const, label: 'Tap and shade ok' },
              { key: 'existing_marks' as const, label: 'Existing marks noted' },
            ].map((item) => {
              const checked = job.checklist?.[item.key] ?? false;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => {
                    triggerHaptic('light');
                    updateJobChecklist(job.id, { [item.key]: !checked });
                  }}
                  className={`min-h-[44px] px-3.5 py-2 rounded-[12px] inline-flex items-center gap-2 text-[15px] font-medium transition-colors ${
                    checked
                      ? 'bg-[#34C759]/15 text-[#248A3D] dark:text-[#34C759]'
                      : 'bg-[var(--bg-secondary)] text-[var(--text-primary)]'
                  }`}
                >
                  {checked && <Check className="w-4 h-4" strokeWidth={2.25} />}
                  <span>{item.label}</span>
                </button>
              );
            })}

            <button
              type="button"
              onClick={() => photoInputRef.current?.click()}
              className="min-h-[44px] px-3.5 py-2 rounded-[12px] inline-flex items-center gap-2 text-[15px] font-medium bg-[#007AFF]/12 text-[#007AFF]"
            >
              <Camera className="w-4 h-4" />
              <span>
                {job.photos_before.length > 0
                  ? `Photos (${job.photos_before.length})`
                  : 'Take before photo'}
              </span>
            </button>
          </div>

          {job.photos_before.length > 0 && (
            <div className="flex gap-2 overflow-x-auto pt-1">
              {job.photos_before.map((src, idx) => (
                <img
                  key={idx}
                  src={src}
                  alt={`Before wash ${idx + 1}`}
                  className="w-16 h-16 rounded-[10px] object-cover hairline-all shrink-0"
                  referrerPolicy="no-referrer"
                />
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Bottom Primary Thumb Controls */}
      <div className="px-4 pt-3 pb-4 pb-safe hairline-t bg-[var(--bg-surface)] max-w-[560px] w-full mx-auto">
        <div className="grid grid-cols-2 gap-3">
          <Button
            variant="tinted"
            className="!h-[50px]"
            icon={isRunning ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
            onClick={() => {
              if (isRunning) pauseJob(job.id);
              else resumeJob(job.id);
            }}
          >
            {isRunning ? 'Pause' : 'Resume'}
          </Button>
          <Button
            variant="primary"
            onClick={() => {
              if (isRunning) pauseJob(job.id);
              onRequestFinish(job);
            }}
          >
            Finish
          </Button>
        </div>
      </div>
    </div>
  );
};
