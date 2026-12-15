import React, { useState } from 'react';
import {
  Award,
  Calendar,
  Check,
  ChevronRight,
  Flame,
  Heart,
  Plus,
  RefreshCw,
  Share2,
  Shield,
  Sparkles,
  Target,
  TrendingUp,
  UserCheck,
  Users,
} from 'lucide-react';
import { useApp } from '../store/AppContext';
import {
  BottomSheet,
  Button,
  InsetGroup,
  InsetRow,
  PageHeader,
  ProgressRing,
  SegmentedControl,
  SelectableChips,
  StatusBadge,
  Switch,
} from '../components/ui';
import {
  calculateGoalWizard,
  evaluateGoalLadder,
  computeDailyRings,
  computeStreaksWithRestTokens,
  computeXPAndBadges,
  evaluateIfThenRules,
  computeWeeklyComparison,
  buildPartnerSummaryPayload,
  encodePartnerSummaryToken,
  formatPartnerSummaryEmailText,
  computeWinsFeed,
  computeYearInReview,
  computeStaffWeeklyScore,
  RAIN_ADMIN_TASKS,
} from '../utils/phase8';
import {
  formatFriendlyDate,
  formatZAR,
  getTodayISO,
} from '../utils/format';
import { triggerHaptic } from '../utils/haptics';

interface GoalsScreenProps {
  onBack?: () => void;
  onOpenInsights?: () => void;
}

export const GoalsScreen: React.FC<GoalsScreenProps> = ({ onBack, onOpenInsights }) => {
  const { state, updateSettings, addManualWin, saveWeeklyReview, showToast, weather } = useApp();
  const isStaff = state.settings.active_role === 'staff';
  const todayISO = getTodayISO();

  const [activeSubTab, setActiveSubTab] = useState<
    'goals' | 'streaks' | 'badges' | 'review' | 'partner' | 'wins' | 'year'
  >('goals');

  // Goal Wizard target edit state
  const [editingTarget, setEditingTarget] = useState(false);
  const [takeHomeInput, setTakeHomeInput] = useState(
    String(state.settings.monthly_take_home_target || 8000),
  );

  // Weekly review sheet / modal state
  const [reviewOpen, setReviewOpen] = useState(false);
  const [win1, setWin1] = useState('');
  const [win2, setWin2] = useState('');
  const [win3, setWin3] = useState('');
  const [problemText, setProblemText] = useState('');
  const [prio1, setPrio1] = useState('');
  const [prio2, setPrio2] = useState('');
  const [prio3, setPrio3] = useState('');
  const [energyScore, setEnergyScore] = useState<1 | 2 | 3 | 4 | 5>(4);

  // Accountability partner sheet
  const [partnerName, setPartnerName] = useState(
    state.settings.accountability_partner?.name ?? '',
  );
  const [partnerEmail, setPartnerEmail] = useState(
    state.settings.accountability_partner?.email ?? '',
  );

  // Manual win sheet
  const [manualWinOpen, setManualWinOpen] = useState(false);
  const [manualWinText, setManualWinText] = useState('');

  const currentHour =
    weather?.hourly.find((h) => h.time.startsWith(todayISO)) ?? weather?.hourly[0] ?? null;
  const goalStats = calculateGoalWizard(state, todayISO);
  const goalLadder = evaluateGoalLadder(state, goalStats);
  const dailyRings = computeDailyRings(state, null, currentHour, todayISO);
  const streaks = computeStreaksWithRestTokens(state, goalStats, todayISO);
  const xp = computeXPAndBadges(state, todayISO);
  const triggeredRules = evaluateIfThenRules(state, goalStats, null, currentHour, todayISO);
  const weeklyComp = computeWeeklyComparison(state, streaks, todayISO);
  const winsFeed = computeWinsFeed(state, xp);
  const yearReview = computeYearInReview(state, streaks, todayISO);
  const staffScore = computeStaffWeeklyScore(state, todayISO);

  const handleSaveTarget = () => {
    const val = parseInt(takeHomeInput, 10);
    if (Number.isFinite(val) && val >= 0) {
      updateSettings({ monthly_take_home_target: val }, 'Take-home target updated');
      setEditingTarget(false);
    }
  };

  const handleSaveWeeklyReview = () => {
    const newRev = {
      id: `wr_${Date.now()}`,
      week_start: weeklyComp.weekStart,
      week_end: weeklyComp.weekEnd,
      created_at: new Date().toISOString(),
      revenue: weeklyComp.revenue,
      prev_revenue: weeklyComp.prevRevenue,
      jobs_count: weeklyComp.jobsCount,
      prev_jobs_count: weeklyComp.prevJobsCount,
      r_per_hour: weeklyComp.rPerHour,
      prev_r_per_hour: weeklyComp.prevRPerHour,
      new_clients: weeklyComp.newClients,
      prev_new_clients: weeklyComp.prevNewClients,
      paid_pct: weeklyComp.paidPct,
      prev_paid_pct: weeklyComp.prevPaidPct,
      streaks_snapshot: weeklyComp.streaksSnapshot,
      wins: [win1, win2, win3] as [string, string, string],
      problem: problemText,
      priorities: [prio1, prio2, prio3] as [string, string, string],
      energy_score: energyScore,
      shared_to_partner: false,
    };
    saveWeeklyReview(newRev, [prio1, prio2, prio3]);
    setReviewOpen(false);
    triggerHaptic('success');
  };

  const partnerPayload = buildPartnerSummaryPayload(state, goalStats, streaks, weeklyComp);
  const partnerShareToken = encodePartnerSummaryToken(partnerPayload);
  const partnerEmailText = formatPartnerSummaryEmailText(partnerPayload);

  return (
    <div className="min-h-[100dvh] bg-[var(--bg-grouped)] pb-28 md:pb-12 animate-ios-slide">
      <PageHeader
        title="Goals & Habits"
        backLabel="Insights"
        onBack={onBack ?? onOpenInsights}
        rightAction={
          <button
            type="button"
            onClick={() => setReviewOpen(true)}
            className="min-h-[38px] px-3 rounded-[10px] bg-[#007AFF]/12 text-[#007AFF] text-[13px] font-semibold inline-flex items-center gap-1.5"
          >
            <Calendar className="w-3.5 h-3.5" />
            <span>Weekly Review</span>
          </button>
        }
      />

      <div className="px-4 max-w-[960px] mx-auto space-y-5">
        {/* Staff view restriction notice */}
        {isStaff && !state.settings.staff_score_enabled && (
          <div className="p-4 rounded-[16px] bg-[var(--bg-surface)] hairline-all text-center space-y-2">
            <div className="text-[16px] font-semibold text-[var(--text-primary)]">
              Staff weekly score
            </div>
            <div className="text-[28px] font-bold tabular-nums text-[#34C759]">
              {staffScore.overallPct}%
            </div>
            <p className="text-[13px] text-[var(--text-secondary)]">
              Checklists {staffScore.checklistPct}% · Photos {staffScore.photosPct}% · On-time starts{' '}
              {staffScore.onTimePct}% ({staffScore.jobsCount} washes this week).
            </p>
          </div>
        )}

        {!isStaff && (
          <>
            {/* Sub-tabs */}
            <SegmentedControl
              value={activeSubTab}
              onChange={(v) => setActiveSubTab(v)}
              options={[
                { value: 'goals', label: 'Goals' },
                { value: 'streaks', label: 'Streaks' },
                { value: 'badges', label: 'Badges' },
                { value: 'review', label: 'Review' },
                { value: 'partner', label: 'Partner' },
                { value: 'wins', label: 'Wins' },
                { value: 'year', label: 'Wrapped' },
              ]}
            />

            {/* DAILY RINGS SUMMARY CARD */}
            <section className="bg-[var(--bg-surface)] rounded-[16px] hairline-all p-4 space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <div className="text-[16px] font-semibold text-[var(--text-primary)]">
                    Daily activity rings
                  </div>
                  <div className="text-[13px] text-[var(--text-secondary)]">
                    {formatFriendlyDate(todayISO)}{' '}
                    {dailyRings.isHotDay ? '· Hot day (Care required)' : '· Cool day'}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      const cur = state.settings.daily_habits?.[todayISO]?.mvd_active ?? false;
                      const nextMap = {
                        ...(state.settings.daily_habits ?? {}),
                        [todayISO]: {
                          ...(state.settings.daily_habits?.[todayISO] ?? { date: todayISO }),
                          mvd_active: !cur,
                        },
                      };
                      updateSettings(
                        { daily_habits: nextMap },
                        !cur ? 'Minimum viable day active' : 'Full day active',
                      );
                    }}
                    className={`h-[32px] px-2.5 rounded-[8px] text-[12px] font-medium ${
                      dailyRings.mvdActive
                        ? 'bg-[#34C759] text-white'
                        : 'bg-[var(--bg-secondary)] text-[var(--text-primary)]'
                    }`}
                  >
                    MVD {dailyRings.mvdActive ? 'ON' : 'OFF'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const cur = dailyRings.rainModeActive;
                      const nextMap = {
                        ...(state.settings.daily_habits ?? {}),
                        [todayISO]: {
                          ...(state.settings.daily_habits?.[todayISO] ?? { date: todayISO }),
                          rain_mode_active: !cur,
                        },
                      };
                      updateSettings(
                        { daily_habits: nextMap },
                        !cur ? 'Rain-day mode swapped in' : 'Standard mode',
                      );
                    }}
                    className={`h-[32px] px-2.5 rounded-[8px] text-[12px] font-medium ${
                      dailyRings.rainModeActive
                        ? 'bg-[#007AFF] text-white'
                        : 'bg-[var(--bg-secondary)] text-[var(--text-primary)]'
                    }`}
                  >
                    Rain mode {dailyRings.rainModeActive ? 'ON' : 'OFF'}
                  </button>
                </div>
              </div>

              {/* Three Rings */}
              <div className="grid grid-cols-3 gap-3">
                <div className="p-3 rounded-[12px] bg-[var(--bg-secondary)] flex flex-col items-center text-center space-y-2">
                  <ProgressRing
                    progress={dailyRings.work.progress}
                    size={64}
                    strokeWidth={6}
                    color="#007AFF"
                    label={`${Math.round(dailyRings.work.progress * 100)}%`}
                  />
                  <div>
                    <div className="text-[14px] font-semibold text-[var(--text-primary)]">Work</div>
                    <div className="text-[11px] text-[var(--text-secondary)] truncate">
                      {dailyRings.work.summary}
                    </div>
                  </div>
                </div>

                <div className="p-3 rounded-[12px] bg-[var(--bg-secondary)] flex flex-col items-center text-center space-y-2">
                  <ProgressRing
                    progress={dailyRings.growth.progress}
                    size={64}
                    strokeWidth={6}
                    color="#34C759"
                    label={`${Math.round(dailyRings.growth.progress * 100)}%`}
                  />
                  <div>
                    <div className="text-[14px] font-semibold text-[var(--text-primary)]">Growth</div>
                    <div className="text-[11px] text-[var(--text-secondary)] truncate">
                      {dailyRings.growth.summary}
                    </div>
                  </div>
                </div>

                <div className="p-3 rounded-[12px] bg-[var(--bg-secondary)] flex flex-col items-center text-center space-y-2">
                  <ProgressRing
                    progress={dailyRings.care.progress}
                    size={64}
                    strokeWidth={6}
                    color="#FF9500"
                    label={`${Math.round(dailyRings.care.progress * 100)}%`}
                  />
                  <div>
                    <div className="text-[14px] font-semibold text-[var(--text-primary)]">Care</div>
                    <div className="text-[11px] text-[var(--text-secondary)] truncate">
                      {dailyRings.care.summary}
                    </div>
                  </div>
                </div>
              </div>

              {dailyRings.isHotDay && !dailyRings.care.closed && (
                <div className="p-3 rounded-[12px] bg-[#FF9500]/10 space-y-2">
                  <div className="text-[13px] font-medium text-[#C97000] dark:text-[#FF9F0A] flex items-center gap-1.5">
                    <Flame className="w-4 h-4" />
                    <span>Hot day heat-safety checks</span>
                  </div>
                  <div className="space-y-1.5">
                    <label className="flex items-center gap-2.5 text-[14px] text-[var(--text-primary)] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={dailyRings.habit.care_water_plan}
                        onChange={(e) => {
                          const nextMap = {
                            ...(state.settings.daily_habits ?? {}),
                            [todayISO]: {
                              ...(state.settings.daily_habits?.[todayISO] ?? { date: todayISO }),
                              care_water_plan: e.target.checked,
                            },
                          };
                          updateSettings({ daily_habits: nextMap });
                        }}
                        className="w-4 h-4 rounded text-[#007AFF]"
                      />
                      <span>Water plan followed (bottles / hydration)</span>
                    </label>
                    <label className="flex items-center gap-2.5 text-[14px] text-[var(--text-primary)] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={dailyRings.habit.care_hat_sunscreen}
                        onChange={(e) => {
                          const nextMap = {
                            ...(state.settings.daily_habits ?? {}),
                            [todayISO]: {
                              ...(state.settings.daily_habits?.[todayISO] ?? { date: todayISO }),
                              care_hat_sunscreen: e.target.checked,
                            },
                          };
                          updateSettings({ daily_habits: nextMap });
                        }}
                        className="w-4 h-4 rounded text-[#007AFF]"
                      />
                      <span>Hat and sunscreen ticked</span>
                    </label>
                    <label className="flex items-center gap-2.5 text-[14px] text-[var(--text-primary)] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={dailyRings.habit.care_break_taken}
                        onChange={(e) => {
                          const nextMap = {
                            ...(state.settings.daily_habits ?? {}),
                            [todayISO]: {
                              ...(state.settings.daily_habits?.[todayISO] ?? { date: todayISO }),
                              care_break_taken: e.target.checked,
                            },
                          };
                          updateSettings({ daily_habits: nextMap });
                        }}
                        className="w-4 h-4 rounded text-[#007AFF]"
                      />
                      <span>Shade / cool break taken</span>
                    </label>
                  </div>
                </div>
              )}
            </section>

            {/* IF-THEN BANNERS */}
            {triggeredRules.map((rule) => (
              <div
                key={rule.id}
                className={`p-4 rounded-[16px] hairline-all flex items-center justify-between gap-3 ${
                  rule.tone === 'blue'
                    ? 'bg-[#007AFF]/10 text-[#007AFF]'
                    : rule.tone === 'orange'
                    ? 'bg-[#FF9500]/10 text-[#C97000] dark:text-[#FF9F0A]'
                    : 'bg-[#34C759]/10 text-[#248A3D] dark:text-[#34C759]'
                }`}
              >
                <div className="min-w-0 space-y-0.5">
                  <div className="text-[15px] font-semibold">{rule.title}</div>
                  <div className="text-[13px] text-[var(--text-primary)]">{rule.detail}</div>
                </div>
                <Button
                  variant="tinted"
                  className="!h-[36px] !px-3 !text-[13px] shrink-0"
                  onClick={() => {
                    if (rule.key === 'rain_day_admin') {
                      const nextMap = {
                        ...(state.settings.daily_habits ?? {}),
                        [todayISO]: {
                          ...(state.settings.daily_habits?.[todayISO] ?? { date: todayISO }),
                          rain_mode_active: true,
                        },
                      };
                      updateSettings({ daily_habits: nextMap }, 'Switched to Rain-day mode');
                    } else if (onOpenInsights) {
                      onOpenInsights();
                    }
                  }}
                >
                  {rule.actionLabel}
                </Button>
              </div>
            ))}

            {/* TAB 1: GOALS */}
            {activeSubTab === 'goals' && (
              <div className="space-y-5">
                <div className="bg-[var(--bg-surface)] rounded-[16px] hairline-all p-5 space-y-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <div className="text-[13px] text-[var(--text-secondary)]">Goal wizard</div>
                      <div className="text-[20px] font-bold text-[var(--text-primary)]">
                        {formatZAR(goalStats.takeHomeTarget)} take-home target
                      </div>
                    </div>
                    <Button
                      variant="tinted"
                      className="!h-[36px] !px-3 !text-[13px]"
                      onClick={() => setEditingTarget((v) => !v)}
                    >
                      {editingTarget ? 'Close' : 'Edit target'}
                    </Button>
                  </div>

                  {editingTarget && (
                    <div className="p-3.5 rounded-[12px] bg-[var(--bg-secondary)] space-y-3">
                      <label className="block text-[13px] text-[var(--text-secondary)]">
                        Monthly take-home target (R)
                      </label>
                      <input
                        type="number"
                        inputMode="numeric"
                        value={takeHomeInput}
                        onChange={(e) => setTakeHomeInput(e.target.value)}
                        className="w-full h-[44px] px-3 rounded-[10px] bg-[var(--bg-surface)] text-[16px] tabular-nums"
                      />
                      <Button variant="primary" fullWidth onClick={handleSaveTarget}>
                        Save target & recalculate
                      </Button>
                    </div>
                  )}

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <div className="p-3 rounded-[12px] bg-[var(--bg-secondary)]">
                      <div className="text-[11px] text-[var(--text-secondary)]">
                        Avg monthly expenses
                      </div>
                      <div className="text-[15px] font-semibold tabular-nums text-[var(--text-primary)]">
                        {formatZAR(goalStats.avgMonthlyExpenses)}
                      </div>
                    </div>
                    <div className="p-3 rounded-[12px] bg-[var(--bg-secondary)]">
                      <div className="text-[11px] text-[var(--text-secondary)]">
                        Required revenue
                      </div>
                      <div className="text-[15px] font-semibold tabular-nums text-[var(--text-primary)]">
                        {formatZAR(goalStats.requiredRevenue)}
                      </div>
                    </div>
                    <div className="p-3 rounded-[12px] bg-[var(--bg-secondary)]">
                      <div className="text-[11px] text-[var(--text-secondary)]">Weekly target</div>
                      <div className="text-[15px] font-semibold tabular-nums text-[var(--text-primary)]">
                        {formatZAR(goalStats.weeklyRevenueTarget)}
                      </div>
                    </div>
                    <div className="p-3 rounded-[12px] bg-[var(--bg-secondary)]">
                      <div className="text-[11px] text-[var(--text-secondary)]">Regulars needed</div>
                      <div className="text-[15px] font-semibold tabular-nums text-[var(--text-primary)]">
                        {goalStats.regularsNeeded} regulars
                      </div>
                    </div>
                  </div>

                  <div className="p-3.5 rounded-[12px] bg-[#007AFF]/10 text-[#007AFF] text-[14px] font-medium text-center">
                    {goalStats.todayLine}
                  </div>
                </div>

                <InsetGroup header="Goal ladder (editable)">
                  {goalLadder.map(({ item, progress, currentLabel, achieved }) => (
                    <div key={item.id} className="p-4 bg-[var(--bg-surface)] space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <div>
                          <div className="text-[15px] font-semibold text-[var(--text-primary)]">
                            {item.title}
                          </div>
                          <div className="text-[12px] text-[var(--text-secondary)]">
                            Target date: {item.target_date} · Next: {item.next_step}
                          </div>
                        </div>
                        <StatusBadge
                          label={achieved ? 'Achieved' : `${Math.round(progress * 100)}%`}
                          tone={achieved ? 'green' : 'blue'}
                        />
                      </div>
                      <div className="flex items-center justify-between text-[13px] tabular-nums">
                        <span className="text-[var(--text-secondary)]">{currentLabel}</span>
                        <span className="text-[var(--text-primary)] font-medium">
                          Goal: {item.target_value} {item.unit}
                        </span>
                      </div>
                      <div className="h-2 rounded-full bg-[var(--bg-secondary)] overflow-hidden">
                        <div
                          className="h-full rounded-full bg-[#007AFF]"
                          style={{ width: `${Math.round(progress * 100)}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </InsetGroup>
              </div>
            )}

            {/* TAB 2: STREAKS */}
            {activeSubTab === 'streaks' && (
              <div className="space-y-5">
                <InsetGroup
                  header="Streaks with rest tokens"
                  footer="Rain cancellations and up to 2 declared rest days a week never break a streak."
                >
                  <div className="p-4 bg-[var(--bg-surface)] space-y-3">
                    <div className="flex items-center justify-between text-[14px]">
                      <span className="text-[var(--text-secondary)]">Rest tokens this week</span>
                      <span className="font-semibold tabular-nums text-[var(--text-primary)]">
                        {streaks.restTokensUsed}/2 used ({streaks.restTokensRemaining} remaining)
                      </span>
                    </div>
                    <Button
                      variant="tinted"
                      fullWidth
                      onClick={() => {
                        const nextRest = Array.from(
                          new Set([...(state.settings.rest_day_dates ?? []), todayISO]),
                        ).sort();
                        updateSettings({ rest_day_dates: nextRest }, 'Declared rest day for today');
                      }}
                    >
                      Declare today a rest day (protect streaks)
                    </Button>
                  </div>

                  {streaks.items.map((st) => (
                    <InsetRow
                      key={st.key}
                      title={st.label}
                      subtitle={`Longest streak: ${st.longest} ${st.unit}`}
                      trailingValue={`${st.current} ${st.unit}`}
                    />
                  ))}
                </InsetGroup>
              </div>
            )}

            {/* TAB 3: BADGES */}
            {activeSubTab === 'badges' && (
              <div className="space-y-5">
                <div className="bg-[var(--bg-surface)] rounded-[16px] hairline-all p-5 space-y-3">
                  <div className="flex items-center justify-between">
                    <div>
                      <div className="text-[13px] text-[var(--text-secondary)]">Current Level</div>
                      <div className="text-[22px] font-bold text-[var(--text-primary)]">
                        {xp.levelName}
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="text-[13px] text-[var(--text-secondary)]">Total XP</div>
                      <div className="text-[20px] font-bold tabular-nums text-[#007AFF]">
                        {xp.totalXP} XP
                      </div>
                    </div>
                  </div>
                  {xp.nextLevelName && (
                    <div className="space-y-1">
                      <div className="flex justify-between text-[12px] text-[var(--text-secondary)]">
                        <span>Next: {xp.nextLevelName}</span>
                        <span className="tabular-nums">{xp.xpToNextLevel} XP needed</span>
                      </div>
                      <div className="h-2 rounded-full bg-[var(--bg-secondary)] overflow-hidden">
                        <div
                          className="h-full rounded-full bg-[#007AFF]"
                          style={{ width: `${Math.round(xp.levelProgress * 100)}%` }}
                        />
                      </div>
                    </div>
                  )}
                </div>

                <InsetGroup header="Badges & milestones">
                  <div className="p-4 bg-[var(--bg-surface)] grid grid-cols-2 sm:grid-cols-3 gap-3">
                    {xp.badges.map((b) => (
                      <div
                        key={b.id}
                        className={`p-3.5 rounded-[14px] flex flex-col justify-between space-y-2 ${
                          b.unlocked
                            ? 'bg-[#007AFF]/10 border border-[#007AFF]/30 animate-[goldRingPulse_2s_infinite]'
                            : 'bg-[var(--bg-secondary)] opacity-60'
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <Award
                            className={`w-5 h-5 ${
                              b.unlocked ? 'text-[#007AFF]' : 'text-[var(--text-tertiary)]'
                            }`}
                          />
                          <StatusBadge
                            label={b.progressText}
                            tone={b.unlocked ? 'green' : 'neutral'}
                          />
                        </div>
                        <div>
                          <div className="text-[14px] font-semibold text-[var(--text-primary)]">
                            {b.title}
                          </div>
                          <div className="text-[11px] text-[var(--text-secondary)]">
                            {b.subtitle}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </InsetGroup>
              </div>
            )}

            {/* TAB 4: REVIEW */}
            {activeSubTab === 'review' && (
              <div className="space-y-5">
                <InsetGroup header="Weekly review history">
                  <div className="p-4 bg-[var(--bg-surface)] space-y-3">
                    <Button variant="primary" fullWidth onClick={() => setReviewOpen(true)}>
                      Start Sunday Weekly Review
                    </Button>
                  </div>

                  {state.weekly_reviews.length === 0 ? (
                    <InsetRow
                      title="No weekly reviews saved yet"
                      subtitle="Complete your first review on Sunday at 18:00"
                    />
                  ) : (
                    state.weekly_reviews.map((wr) => (
                      <div key={wr.id} className="p-4 bg-[var(--bg-surface)] space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="text-[15px] font-semibold text-[var(--text-primary)]">
                            Week {wr.week_start} to {wr.week_end}
                          </span>
                          <span className="text-[13px] tabular-nums text-[#34C759] font-medium">
                            {formatZAR(wr.revenue)} · Energy {wr.energy_score}/5
                          </span>
                        </div>
                        <div className="text-[13px] text-[var(--text-secondary)]">
                          Wins: {wr.wins.filter(Boolean).join(' · ')}
                        </div>
                        {wr.problem && (
                          <div className="text-[13px] text-[var(--text-secondary)]">
                            Problem: {wr.problem}
                          </div>
                        )}
                      </div>
                    ))
                  )}
                </InsetGroup>
              </div>
            )}

            {/* TAB 5: PARTNER */}
            {activeSubTab === 'partner' && (
              <div className="space-y-5">
                <InsetGroup
                  header="Accountability partner"
                  footer="Every Sunday they receive your weekly summary with totals only (revenue, jobs, streaks, commitments and score), never client names or phone numbers."
                >
                  {state.settings.accountability_partner ? (
                    <div className="p-4 bg-[var(--bg-surface)] space-y-3">
                      <div className="flex items-center justify-between">
                        <div>
                          <div className="text-[16px] font-semibold text-[var(--text-primary)]">
                            {state.settings.accountability_partner.name}
                          </div>
                          <div className="text-[13px] text-[var(--text-secondary)]">
                            {state.settings.accountability_partner.email} ·{' '}
                            {state.settings.accountability_partner.paused ? 'Paused' : 'Active'}
                          </div>
                        </div>
                        <Button
                          variant="tinted"
                          onClick={() =>
                            updateSettings({
                              accountability_partner: {
                                ...state.settings.accountability_partner!,
                                paused: !state.settings.accountability_partner!.paused,
                              },
                            })
                          }
                        >
                          {state.settings.accountability_partner.paused ? 'Resume' : 'Pause'}
                        </Button>
                      </div>

                      <div className="space-y-1.5 pt-2 hairline-t">
                        <div className="text-[13px] font-medium text-[var(--text-secondary)]">
                          Read-only totals-only share preview
                        </div>
                        <pre className="p-3 rounded-[10px] bg-[var(--bg-secondary)] text-[12px] tabular-nums text-[var(--text-primary)] whitespace-pre-wrap overflow-x-auto">
                          {partnerEmailText}
                        </pre>
                      </div>

                      <div className="flex gap-2 pt-1">
                        <Button
                          variant="primary"
                          fullWidth
                          onClick={() => {
                            if (navigator.clipboard) {
                              navigator.clipboard.writeText(partnerEmailText);
                              showToast('Partner summary copied to clipboard');
                            }
                          }}
                        >
                          Copy summary (totals only)
                        </Button>
                        <Button
                          variant="destructive"
                          onClick={() => {
                            updateSettings(
                              { accountability_partner: null },
                              'Accountability partner removed',
                            );
                          }}
                        >
                          Remove
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <div className="p-4 bg-[var(--bg-surface)] space-y-3">
                      <input
                        type="text"
                        value={partnerName}
                        onChange={(e) => setPartnerName(e.target.value)}
                        placeholder="Partner name (e.g. Brother / Friend)"
                        className="w-full h-[44px] px-3 rounded-[10px] bg-[var(--bg-secondary)] text-[15px]"
                      />
                      <input
                        type="email"
                        value={partnerEmail}
                        onChange={(e) => setPartnerEmail(e.target.value)}
                        placeholder="Partner email address"
                        className="w-full h-[44px] px-3 rounded-[10px] bg-[var(--bg-secondary)] text-[15px]"
                      />
                      <Button
                        variant="primary"
                        fullWidth
                        disabled={!partnerName.trim() || !partnerEmail.trim()}
                        onClick={() => {
                          updateSettings(
                            {
                              accountability_partner: {
                                name: partnerName.trim(),
                                email: partnerEmail.trim(),
                                paused: false,
                                added_date: todayISO,
                                last_sent_date: null,
                                share_token: partnerShareToken,
                              },
                            },
                            'Accountability partner added',
                          );
                        }}
                      >
                        Add partner
                      </Button>
                    </div>
                  )}
                </InsetGroup>
              </div>
            )}

            {/* TAB 6: WINS */}
            {activeSubTab === 'wins' && (
              <div className="space-y-5">
                <InsetGroup
                  header="Wins feed"
                  footer="Saved milestones, 5-star ratings and testimonials to read on slow days."
                >
                  <div className="p-3 bg-[var(--bg-surface)]">
                    <Button variant="tinted" fullWidth onClick={() => setManualWinOpen(true)}>
                      Record personal win
                    </Button>
                  </div>

                  {winsFeed.length === 0 ? (
                    <InsetRow
                      title="No wins recorded yet"
                      subtitle="Add a personal win or log 5-star ratings"
                    />
                  ) : (
                    winsFeed.map((w) => (
                      <InsetRow
                        key={w.id}
                        title={w.title}
                        subtitle={`${w.date} · ${w.detail}`}
                        trailingValue={w.kind === 'rating' ? '5★' : undefined}
                      />
                    ))
                  )}
                </InsetGroup>
              </div>
            )}

            {/* TAB 7: WRAPPED */}
            {activeSubTab === 'year' && (
              <div className="space-y-5">
                <div className="bg-gradient-to-br from-[#007AFF] to-[#5856D6] text-white rounded-[20px] p-6 space-y-6">
                  <div>
                    <div className="text-[13px] uppercase tracking-wider text-white/80">
                      Wrapped {yearReview.year}
                    </div>
                    <div className="text-[32px] font-bold">{yearReview.totalWashes} total washes</div>
                  </div>

                  <div className="grid grid-cols-2 gap-4">
                    <div className="p-3.5 rounded-[14px] bg-white/15">
                      <div className="text-[12px] text-white/80">Best day revenue</div>
                      <div className="text-[20px] font-bold tabular-nums">
                        {formatZAR(yearReview.bestDayRevenue)}
                      </div>
                    </div>
                    <div className="p-3.5 rounded-[14px] bg-white/15">
                      <div className="text-[12px] text-white/80">Best month revenue</div>
                      <div className="text-[20px] font-bold tabular-nums">
                        {formatZAR(yearReview.bestMonthRevenue)}
                      </div>
                    </div>
                    <div className="p-3.5 rounded-[14px] bg-white/15">
                      <div className="text-[12px] text-white/80">Longest streak</div>
                      <div className="text-[20px] font-bold tabular-nums">
                        {yearReview.longestStreakDays} days
                      </div>
                    </div>
                    <div className="p-3.5 rounded-[14px] bg-white/15">
                      <div className="text-[12px] text-white/80">Best street</div>
                      <div className="text-[18px] font-bold truncate">
                        {yearReview.bestStreet?.name ?? '—'}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </>
        )}
      </div>

      {/* WEEKLY REVIEW SHEET */}
      <BottomSheet
        open={reviewOpen}
        onClose={() => setReviewOpen(false)}
        title="Weekly Review (Sunday)"
        height="large"
        footer={
          <Button variant="primary" fullWidth onClick={handleSaveWeeklyReview}>
            Save weekly review & commitments
          </Button>
        }
      >
        <div className="space-y-5">
          <div className="p-3.5 rounded-[14px] bg-[var(--bg-secondary)] space-y-2">
            <div className="text-[14px] font-semibold text-[var(--text-primary)]">
              Week {weeklyComp.weekStart} to {weeklyComp.weekEnd}
            </div>
            <div className="grid grid-cols-3 gap-2 text-[13px] tabular-nums">
              <div>Revenue: {formatZAR(weeklyComp.revenue)}</div>
              <div>Washes: {weeklyComp.jobsCount}</div>
              <div>R/hour: R{Math.round(weeklyComp.rPerHour)}/h</div>
            </div>
          </div>

          <div className="space-y-3">
            <div className="text-[14px] font-medium text-[var(--text-primary)]">
              Three wins for the week
            </div>
            <input
              type="text"
              value={win1}
              onChange={(e) => setWin1(e.target.value)}
              placeholder="Win 1"
              className="w-full h-[40px] px-3 rounded-[10px] bg-[var(--bg-secondary)] text-[14px]"
            />
            <input
              type="text"
              value={win2}
              onChange={(e) => setWin2(e.target.value)}
              placeholder="Win 2"
              className="w-full h-[40px] px-3 rounded-[10px] bg-[var(--bg-secondary)] text-[14px]"
            />
            <input
              type="text"
              value={win3}
              onChange={(e) => setWin3(e.target.value)}
              placeholder="Win 3"
              className="w-full h-[40px] px-3 rounded-[10px] bg-[var(--bg-secondary)] text-[14px]"
            />
          </div>

          <div className="space-y-1.5">
            <label className="block text-[14px] font-medium text-[var(--text-primary)]">
              One main problem or bottleneck
            </label>
            <input
              type="text"
              value={problemText}
              onChange={(e) => setProblemText(e.target.value)}
              placeholder="e.g. Rain slowed down Thursday"
              className="w-full h-[40px] px-3 rounded-[10px] bg-[var(--bg-secondary)] text-[14px]"
            />
          </div>

          <div className="space-y-3">
            <div className="text-[14px] font-medium text-[var(--text-primary)]">
              Three commitments for next week
            </div>
            <input
              type="text"
              value={prio1}
              onChange={(e) => setPrio1(e.target.value)}
              placeholder="Commitment 1"
              className="w-full h-[40px] px-3 rounded-[10px] bg-[var(--bg-secondary)] text-[14px]"
            />
            <input
              type="text"
              value={prio2}
              onChange={(e) => setPrio2(e.target.value)}
              placeholder="Commitment 2"
              className="w-full h-[40px] px-3 rounded-[10px] bg-[var(--bg-secondary)] text-[14px]"
            />
            <input
              type="text"
              value={prio3}
              onChange={(e) => setPrio3(e.target.value)}
              placeholder="Commitment 3"
              className="w-full h-[40px] px-3 rounded-[10px] bg-[var(--bg-secondary)] text-[14px]"
            />
          </div>

          <div className="space-y-2">
            <label className="block text-[14px] font-medium text-[var(--text-primary)]">
              Energy score (1 to 5)
            </label>
            <SelectableChips
              options={[
                { value: '1', label: '1 - Drained' },
                { value: '2', label: '2 - Low' },
                { value: '3', label: '3 - Steady' },
                { value: '4', label: '4 - Strong' },
                { value: '5', label: '5 - Energised' },
              ]}
              value={String(energyScore)}
              onChange={(v) => setEnergyScore(Number(v) as 1 | 2 | 3 | 4 | 5)}
            />
          </div>
        </div>
      </BottomSheet>

      {/* MANUAL WIN SHEET */}
      <BottomSheet
        open={manualWinOpen}
        onClose={() => setManualWinOpen(false)}
        title="Record personal win"
        height="medium"
        footer={
          <Button
            variant="primary"
            fullWidth
            disabled={!manualWinText.trim()}
            onClick={() => {
              addManualWin(manualWinText);
              setManualWinText('');
              setManualWinOpen(false);
            }}
          >
            Save to Wins Feed
          </Button>
        }
      >
        <div className="space-y-3">
          <textarea
            rows={3}
            value={manualWinText}
            onChange={(e) => setManualWinText(e.target.value)}
            placeholder="e.g. Finished all washes before the afternoon storm!"
            className="w-full p-3 rounded-[12px] bg-[var(--bg-secondary)] text-[15px]"
          />
        </div>
      </BottomSheet>
    </div>
  );
};
