import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Camera, FileText, MessageCircle, Star } from 'lucide-react';
import { getElapsedJobMs, useApp } from '../store/AppContext';
import type { ClientIssue, HourlyWeatherPoint, Job, PaymentMethod } from '../types/domain';
import {
  addDaysToISO,
  compressPhotoFile,
  formatMinutes,
  formatZAR,
} from '../utils/format';
import { triggerHaptic } from '../utils/haptics';
import { calculateHourlyRate } from '../utils/pricing';
import { fillMessageTemplate } from '../utils/retention';
import { buildWeatherSnapshot } from '../utils/weather';
import { ReceiptSheet } from './ReceiptSheet';
import { BottomSheet, Button, MoneyInput, SelectableChips, Switch } from './ui';
import { WhatsAppPreviewSheet } from './WhatsAppPreviewSheet';

interface FinishJobSheetProps {
  job: Job | null;
  open: boolean;
  currentWeather: HourlyWeatherPoint | null;
  onClose: () => void;
  onFinished: () => void;
}

const FEEDBACK_TAG_OPTIONS = [
  'On time',
  'Spotless',
  'Great value',
  'Missed a spot',
];

export const FinishJobSheet: React.FC<FinishJobSheetProps> = ({
  job,
  open,
  currentWeather,
  onClose,
  onFinished,
}) => {
  const { state, finishJob, markIssueRecoverySent, showToast } = useApp();
  const isStaff = state.settings.active_role === 'staff';
  const canSeePhones = !isStaff || state.settings.staff_can_see_phones;

  const client = useMemo(
    () => (job ? state.clients.find((c) => c.id === job.client_id) ?? null : null),
    [job, state.clients],
  );

  const [payMethod, setPayMethod] = useState<PaymentMethod>('eft');
  const [paid, setPaid] = useState(true);
  const [partialMode, setPartialMode] = useState(false);
  const [partialAmount, setPartialAmount] = useState(0);
  const [paymentRef, setPaymentRef] = useState('');
  const [equipmentUsedIds, setEquipmentUsedIds] = useState<string[]>([]);
  const [tipChoice, setTipChoice] = useState<'0' | '10' | '20' | '50' | 'other'>('0');
  const [customTip, setCustomTip] = useState(0);
  const [rebook, setRebook] = useState<'none' | 'weekly' | 'fortnightly'>('none');
  const [afterPhotos, setAfterPhotos] = useState<string[]>([]);
  const [completedSnapshot, setCompletedSnapshot] = useState<Job | null>(null);
  const [learnedNote, setLearnedNote] = useState<string | null>(null);
  const [createdIssue, setCreatedIssue] = useState<ClientIssue | null>(null);
  const [showReceipt, setShowReceipt] = useState(false);

  // Rating & feedback tags
  const [rating, setRating] = useState<number | null>(null);
  const [feedbackTags, setFeedbackTags] = useState<string[]>([]);
  const [issueNote, setIssueNote] = useState('');

  // WhatsApp preview state
  const [waPreview, setWaPreview] = useState<{
    open: boolean;
    templateKey: string;
    title: string;
    text: string;
    onSent?: () => void;
  }>({ open: false, templateKey: 'review_request', title: 'Message preview', text: '' });

  const photoRef = useRef<HTMLInputElement>(null);

  const boughtEquipment = useMemo(
    () => state.equipment_wishlist.filter((e) => e.status === 'bought'),
    [state.equipment_wishlist],
  );

  // Bug fix: reset all local state whenever sheet opens or switches to a different job
  useEffect(() => {
    if (!open || !job) return;
    setPayMethod(
      client?.usual_payment_method && client.usual_payment_method !== 'unknown'
        ? client.usual_payment_method
        : 'eft',
    );
    setPaid(true);
    setPartialMode(false);
    setPartialAmount(job.final_price);
    setPaymentRef('');
    setEquipmentUsedIds(job.equipment_used_ids ?? boughtEquipment.map((b) => b.id));
    setTipChoice('0');
    setCustomTip(0);
    setRebook('none');
    setAfterPhotos([]);
    setCompletedSnapshot(null);
    setLearnedNote(null);
    setCreatedIssue(null);
    setShowReceipt(false);
    setRating(job.rating ?? null);
    setFeedbackTags(job.feedback_tags ?? []);
    setIssueNote('');
  }, [boughtEquipment, client?.usual_payment_method, job, open]);

  if (!job) return null;

  const tipAmount = tipChoice === 'other' ? customTip : parseInt(tipChoice, 10) || 0;
  const activeElapsedMs = getElapsedJobMs(job, Date.now());
  const actualMins = Math.max(10, Math.round(activeElapsedMs / 60000) || job.duration_minutes);
  const totalEarned = job.final_price + tipAmount;
  const hourly = calculateHourlyRate(totalEarned, actualMins);
  const hourlyColor =
    hourly >= state.settings.hourly_floor
      ? 'text-[#34C759]'
      : hourly >= state.settings.hourly_floor * 0.8
      ? 'text-[#FF9500]'
      : 'text-[#FF3B30]';

  const handleAfterPhoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressPhotoFile(file);
      setAfterPhotos((prev) => [...prev, compressed]);
      showToast('After photo added');
    } catch {
      showToast('Could not read photo');
    }
    e.target.value = '';
  };

  const handleComplete = () => {
    const baseDate = job.scheduled_start.slice(0, 10);
    const timePart = job.scheduled_start.slice(11, 16) || '08:00';
    const rebookDate =
      rebook === 'weekly'
        ? `${addDaysToISO(baseDate, 7)}T${timePart}`
        : rebook === 'fortnightly'
        ? `${addDaysToISO(baseDate, 14)}T${timePart}`
        : undefined;

    const result = finishJob({
      job_id: job.id,
      payment_method: payMethod,
      paid: isStaff ? job.payment_status === 'paid' : paid && (!partialMode || partialAmount >= job.final_price),
      paid_amount: isStaff ? undefined : paid ? (partialMode ? partialAmount : job.final_price) : 0,
      payment_reference: isStaff ? undefined : paymentRef,
      tip: isStaff ? 0 : tipAmount,
      photos_after: afterPhotos,
      rebook_option: rebook,
      rebook_scheduled_start: rebookDate,
      weather_snapshot: buildWeatherSnapshot(currentWeather),
      rating,
      feedback_tags: feedbackTags,
      issue_note: issueNote,
      equipment_used_ids: equipmentUsedIds,
    });

    triggerHaptic('success');
    if (result) {
      setCompletedSnapshot(result.finishedJob);
      setLearnedNote(result.learnedNote);
      setCreatedIssue(result.createdIssue);
    }
  };

  const handleOpenRatingPreview = () => {
    if (!client) return;
    const veh = state.vehicles.find((v) => v.id === job.vehicle_id);
    const text = fillMessageTemplate(state.settings.message_templates.review_request, {
      first_name: client.preferred_name,
      vehicle: veh ? `${veh.make} ${veh.model}` : 'your car',
    });
    setWaPreview({
      open: true,
      templateKey: 'review_request',
      title: 'Rating request preview',
      text,
    });
  };

  const handleOpenRecoveryPreview = () => {
    if (!client || !createdIssue) return;
    const text = `Hi ${client.preferred_name}, thanks for your honest feedback today. I take real pride in my work and want to make sure your car looks 100%. Can I pop back at no charge to fix what we missed?`;
    setWaPreview({
      open: true,
      templateKey: 'recovery',
      title: 'Recovery message',
      text,
      onSent: () => markIssueRecoverySent(createdIssue.id),
    });
  };

  const isSaved = Boolean(completedSnapshot);

  return (
    <>
      <BottomSheet
        open={open}
        onClose={() => {
          setCompletedSnapshot(null);
          onClose();
        }}
        title={isSaved ? 'Wash complete' : isStaff ? 'Finish wash' : 'Finish and payment'}
        height="large"
        footer={
          isSaved ? (
            <Button
              variant="primary"
              fullWidth
              onClick={() => {
                setCompletedSnapshot(null);
                onFinished();
              }}
            >
              Done
            </Button>
          ) : (
            <Button variant="primary" fullWidth onClick={handleComplete}>
              Complete wash
            </Button>
          )
        }
      >
        <input
          ref={photoRef}
          type="file"
          accept="image/*"
          capture="environment"
          onChange={handleAfterPhoto}
          className="hidden"
        />

        <div className="space-y-5">
          {/* Result summary */}
          <div className="p-4 rounded-[14px] bg-[var(--bg-secondary)]/70 text-center space-y-1">
            <div
              className={`text-[18px] font-semibold tabular-nums ${
                isStaff ? 'text-[var(--text-primary)]' : hourlyColor
              }`}
            >
              Finished in {formatMinutes(actualMins)}
              {!isStaff ? ` · ${formatZAR(hourly)} per hour` : ''}
            </div>
            {!isStaff && (
              <div className="text-[13px] text-[var(--text-secondary)] tabular-nums">
                Total {formatZAR(totalEarned)} (wash {formatZAR(job.final_price)}
                {tipAmount > 0 ? ` + ${formatZAR(tipAmount)} tip` : ''})
              </div>
            )}
            {learnedNote && (
              <div className="text-[13px] text-[#007AFF] font-medium pt-0.5">{learnedNote}</div>
            )}
          </div>

          {!isSaved ? (
            <>
              {/* Payment (hidden in Staff view) */}
              {!isStaff && (
                <>
                  <div className="rounded-[14px] bg-[var(--bg-surface)] hairline-all p-4 space-y-3">
                    <div className="flex items-center justify-between">
                      <div>
                        <div className="text-[16px] text-[var(--text-primary)]">Paid</div>
                        <div className="text-[13px] text-[var(--text-secondary)]">
                          Pay on completion
                        </div>
                      </div>
                      <Switch checked={paid} onChange={setPaid} label="Paid" />
                    </div>

                    {paid && (
                      <>
                        <SelectableChips
                          options={[
                            { value: 'eft', label: 'EFT' },
                            { value: 'cash', label: 'Cash' },
                            { value: 'other', label: 'Other' },
                          ]}
                          value={payMethod}
                          onChange={setPayMethod}
                        />

                        <div className="flex items-center justify-between pt-1">
                          <button
                            type="button"
                            onClick={() => {
                              setPartialMode((v) => !v);
                              setPartialAmount(Math.round(job.final_price / 2));
                            }}
                            className="text-[13px] font-medium text-[#007AFF]"
                          >
                            {partialMode ? 'Use full payment' : 'Partial payment'}
                          </button>
                        </div>

                        {partialMode && (
                          <MoneyInput
                            label="Amount paid today"
                            value={partialAmount}
                            onChange={setPartialAmount}
                          />
                        )}

                        <input
                          type="text"
                          value={paymentRef}
                          onChange={(e) => setPaymentRef(e.target.value)}
                          placeholder="Payment reference (optional)"
                          className="w-full h-[40px] px-3 rounded-[10px] bg-[var(--bg-secondary)] text-[14px] text-[var(--text-primary)] placeholder:text-[var(--text-tertiary)]"
                        />
                      </>
                    )}
                  </div>

                  {/* Tip chips */}
                  <div className="space-y-2">
                    <div className="text-[14px] font-medium text-[var(--text-secondary)]">Tip</div>
                    <SelectableChips
                      options={[
                        { value: '0', label: 'R0' },
                        { value: '10', label: 'R10' },
                        { value: '20', label: 'R20' },
                        { value: '50', label: 'R50' },
                        { value: 'other', label: 'Other' },
                      ]}
                      value={tipChoice}
                      onChange={setTipChoice}
                    />
                    {tipChoice === 'other' && (
                      <MoneyInput label="Custom tip" value={customTip} onChange={setCustomTip} />
                    )}
                  </div>
                </>
              )}

              {/* Quick rating & feedback tags */}
              {!isStaff && (
                <div className="rounded-[14px] bg-[var(--bg-surface)] hairline-all p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-[14px] font-medium text-[var(--text-secondary)]">
                      Client rating (optional)
                    </span>
                    {rating !== null && (
                      <button
                        type="button"
                        onClick={() => {
                          setRating(null);
                          setIssueNote('');
                        }}
                        className="text-[13px] text-[#007AFF]"
                      >
                        Clear
                      </button>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    {[1, 2, 3, 4, 5].map((star) => {
                      const active = rating !== null && star <= rating;
                      return (
                        <button
                          key={star}
                          type="button"
                          onClick={() => {
                            triggerHaptic('light');
                            setRating(star);
                          }}
                          aria-label={`Rate ${star} out of 5`}
                          className={`flex-1 h-[42px] rounded-[10px] flex items-center justify-center gap-1 text-[14px] font-semibold transition-colors ${
                            active
                              ? star <= 3 && rating !== null && rating <= 3
                                ? 'bg-[#FF3B30]/12 text-[#D70015] dark:text-[#FF453A]'
                                : 'bg-[#FF9500]/15 text-[#C97000] dark:text-[#FF9F0A]'
                              : 'bg-[var(--bg-secondary)] text-[var(--text-tertiary)]'
                          }`}
                        >
                          <Star
                            className="w-4 h-4"
                            fill={active ? 'currentColor' : 'none'}
                            strokeWidth={2}
                          />
                          <span>{star}</span>
                        </button>
                      );
                    })}
                  </div>

                  <SelectableChips
                    mode="multi"
                    options={FEEDBACK_TAG_OPTIONS.map((t) => ({ value: t, label: t }))}
                    value={feedbackTags}
                    onChange={setFeedbackTags}
                  />

                  {rating !== null && rating <= 3 && (
                    <div className="space-y-1.5 pt-1">
                      <div className="text-[13px] font-medium text-[#D70015] dark:text-[#FF453A]">
                        What went wrong? Logs an Issue with a 2-day follow-up reminder.
                      </div>
                      <input
                        type="text"
                        value={issueNote}
                        onChange={(e) => setIssueNote(e.target.value)}
                        placeholder="Short note (e.g. missed rear windscreen corner)"
                        className="w-full h-[42px] px-3 rounded-[10px] bg-[var(--bg-secondary)] text-[14px] text-[var(--text-primary)] placeholder:text-[var(--text-tertiary)]"
                      />
                    </div>
                  )}
                </div>
              )}

              {/* After photo */}
              <div className="space-y-2">
                <Button
                  variant="tinted"
                  fullWidth
                  icon={<Camera className="w-4 h-4" />}
                  onClick={() => photoRef.current?.click()}
                >
                  {afterPhotos.length > 0
                    ? `Add after photo (${afterPhotos.length})`
                    : 'After photo'}
                </Button>
                {afterPhotos.length > 0 && (
                  <div className="flex gap-2 overflow-x-auto">
                    {afterPhotos.map((src, i) => (
                      <img
                        key={i}
                        src={src}
                        alt={`After wash ${i + 1}`}
                        className="w-16 h-16 rounded-[10px] object-cover hairline-all shrink-0"
                        referrerPolicy="no-referrer"
                      />
                    ))}
                  </div>
                )}
              </div>

              {/* Equipment used (if any bought gear tracked) */}
              {!isStaff && boughtEquipment.length > 0 && (
                <div className="space-y-2">
                  <div className="text-[14px] font-medium text-[var(--text-secondary)]">
                    Equipment used (for payback tracking)
                  </div>
                  <SelectableChips
                    mode="multi"
                    options={boughtEquipment.map((eq) => ({ value: eq.id, label: eq.name }))}
                    value={equipmentUsedIds}
                    onChange={setEquipmentUsedIds}
                  />
                </div>
              )}

              {/* Rebook */}
              <div className="space-y-2">
                <div className="text-[14px] font-medium text-[var(--text-secondary)]">
                  Rebook next wash
                </div>
                <SelectableChips
                  options={[
                    { value: 'weekly', label: 'Same time next week' },
                    { value: 'fortnightly', label: 'In 2 weeks' },
                    { value: 'none', label: 'Not now' },
                  ]}
                  value={rebook}
                  onChange={setRebook}
                />
              </div>
            </>
          ) : (
            <div className="space-y-3">
              {createdIssue && (
                <div className="p-3.5 rounded-[14px] bg-[#FF3B30]/10 space-y-2.5">
                  <div className="text-[14px] font-semibold text-[#D70015] dark:text-[#FF453A]">
                    Issue logged — follow up in 2 days ({createdIssue.follow_up_date})
                  </div>
                  {client && !client.do_not_contact && canSeePhones && (
                    <Button
                      variant="tinted"
                      fullWidth
                      icon={<MessageCircle className="w-4 h-4" />}
                      onClick={handleOpenRecoveryPreview}
                    >
                      Draft recovery WhatsApp
                    </Button>
                  )}
                </div>
              )}

              {!isStaff && (
                <Button
                  variant="tinted"
                  fullWidth
                  icon={<FileText className="w-4 h-4" />}
                  onClick={() => setShowReceipt(true)}
                >
                  Receipt
                </Button>
              )}

              {client && !client.do_not_contact && canSeePhones && !createdIssue && (
                <Button
                  variant="tinted"
                  fullWidth
                  icon={<MessageCircle className="w-4 h-4" />}
                  onClick={handleOpenRatingPreview}
                >
                  Send rating request
                </Button>
              )}
            </div>
          )}
        </div>
      </BottomSheet>

      <ReceiptSheet
        job={completedSnapshot}
        open={showReceipt}
        onClose={() => setShowReceipt(false)}
      />

      <WhatsAppPreviewSheet
        open={waPreview.open}
        onClose={() => setWaPreview((p) => ({ ...p, open: false }))}
        client={client}
        templateKey={waPreview.templateKey}
        title={waPreview.title}
        initialText={waPreview.text}
        onOpened={waPreview.onSent}
      />
    </>
  );
};
