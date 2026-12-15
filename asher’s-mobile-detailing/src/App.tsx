import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BarChart3,
  Calendar,
  Ellipsis,
  Plus,
  Sun,
  Target,
  Timer,
  TrendingUp,
  Users,
  Wallet,
} from 'lucide-react';
import { AddClientSheet } from './components/AddClientSheet';
import { AddJobSheet } from './components/AddJobSheet';
import { FinishJobSheet } from './components/FinishJobSheet';
import { JobInProgressSheet } from './components/JobInProgressSheet';
import { NeighbourBookingPage } from './components/NeighbourBookingPage';
import { OnboardingFlow } from './components/OnboardingFlow';
import { Toast } from './components/ui';
import { ClientsScreen } from './screens/ClientsScreen';
import { GoalsScreen } from './screens/GoalsScreen';
import { GrowthScreen } from './screens/GrowthScreen';
import type { GrowthSubTab } from './screens/GrowthScreen';
import { InsightsScreen } from './screens/InsightsScreen';
import { MoneyScreen } from './screens/MoneyScreen';
import { MoreScreen } from './screens/MoreScreen';
import type { SettingsSubPage } from './screens/MoreScreen';
import { ScheduleScreen } from './screens/ScheduleScreen';
import { TodayScreen } from './screens/TodayScreen';
import { AppProvider, getElapsedJobMs, useApp } from './store/AppContext';
import type { Job } from './types/domain';
import { formatElapsedHMS, getSAHourMinute, getTodayISO } from './utils/format';
import { triggerHaptic } from './utils/haptics';

type TabKey = 'today' | 'schedule' | 'clients' | 'insights' | 'goals' | 'more';

const ALL_TABS: { key: TabKey; label: string }[] = [
  { key: 'today', label: 'Today' },
  { key: 'schedule', label: 'Schedule' },
  { key: 'clients', label: 'Clients' },
  { key: 'insights', label: 'Insights' },
  { key: 'goals', label: 'Goals' },
  { key: 'more', label: 'More' },
];

const TabIcon: React.FC<{ tab: TabKey; active: boolean }> = ({ tab, active }) => {
  const strokeWidth = active ? 2 : 1.5;
  const fill = active ? 'currentColor' : 'none';

  switch (tab) {
    case 'today':
      return <Sun className="w-[22px] h-[22px]" strokeWidth={strokeWidth} fill={fill} />;
    case 'schedule':
      return (
        <Calendar
          className="w-[22px] h-[22px]"
          strokeWidth={strokeWidth}
          fill={active ? 'currentColor' : 'none'}
          fillOpacity={active ? 0.18 : 0}
        />
      );
    case 'clients':
      return <Users className="w-[22px] h-[22px]" strokeWidth={strokeWidth} fill={fill} />;
    case 'insights':
      return (
        <BarChart3
          className="w-[22px] h-[22px]"
          strokeWidth={strokeWidth}
          fill={active ? 'currentColor' : 'none'}
          fillOpacity={active ? 0.18 : 0}
        />
      );
    case 'goals':
      return <Target className="w-[22px] h-[22px]" strokeWidth={strokeWidth} fill={fill} />;
    case 'more':
      return (
        <span
          className={`w-[22px] h-[22px] rounded-full flex items-center justify-center ${
            active ? 'bg-[#007AFF] text-white' : ''
          }`}
        >
          <Ellipsis className="w-[18px] h-[18px]" strokeWidth={2} />
        </span>
      );
  }
};

const AppShell: React.FC = () => {
  const { state, weather, startJob } = useApp();
  const [activeTab, setActiveTab] = useState<TabKey>('today');
  const [moreInitialPage, setMoreInitialPage] = useState<SettingsSubPage>(null);
  const [showGrowth, setShowGrowth] = useState(false);
  const [growthInitialTab, setGrowthInitialTab] = useState<GrowthSubTab>('leads');
  const [showMoney, setShowMoney] = useState(false);
  const [workspaceReturnTab, setWorkspaceReturnTab] = useState<TabKey>('insights');
  const [bookingPreviewOpen, setBookingPreviewOpen] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);
  const [tabHistories] = useState<Record<TabKey, { stack: string[]; pointer: number }>>({
    today: { stack: ['main'], pointer: 0 },
    schedule: { stack: ['main'], pointer: 0 },
    clients: { stack: ['main'], pointer: 0 },
    insights: { stack: ['main'], pointer: 0 },
    goals: { stack: ['main'], pointer: 0 },
    more: { stack: ['main'], pointer: 0 },
  });

  const isStaff = state.settings.active_role === 'staff';
  const visibleTabs = useMemo(
    () => (isStaff ? ALL_TABS.filter((t) => t.key !== 'insights' && t.key !== 'clients') : ALL_TABS),
    [isStaff],
  );

  // Strict Staff view isolation: block Clients, Insights, Growth, Money & Preview
  useEffect(() => {
    if (isStaff) {
      if (activeTab === 'insights' || activeTab === 'clients') {
        setActiveTab('today');
      }
      if (showGrowth) setShowGrowth(false);
      if (showMoney) setShowMoney(false);
      if (bookingPreviewOpen) setBookingPreviewOpen(false);
    }
  }, [activeTab, bookingPreviewOpen, isStaff, showGrowth, showMoney]);

  // Sheets
  const [addClientOpen, setAddClientOpen] = useState(false);
  const [addJobState, setAddJobState] = useState<{
    open: boolean;
    mode: 'book' | 'log';
    clientId: string | null;
    leadId: string | null;
    rescheduleJobId: string | null;
  }>({ open: false, mode: 'book', clientId: null, leadId: null, rescheduleJobId: null });

  const [activeJobId, setActiveJobId] = useState<string | null>(null);
  const [finishJobId, setFinishJobId] = useState<string | null>(null);

  const runningJob = useMemo(
    () => state.jobs.find((j) => j.status === 'in_progress') ?? null,
    [state.jobs],
  );

  useEffect(() => {
    if (!runningJob || activeJobId === runningJob.id) return;
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [activeJobId, runningJob]);

  const currentHourWeather = useMemo(() => {
    if (!weather || weather.hourly.length === 0) return null;
    const todayISO = getTodayISO();
    const { hour } = getSAHourMinute();
    const prefix = `${todayISO}T${String(hour).padStart(2, '0')}`;
    return weather.hourly.find((h) => h.time.startsWith(prefix)) ?? weather.hourly[0];
  }, [weather]);

  const activeJob = useMemo(
    () => (activeJobId ? state.jobs.find((j) => j.id === activeJobId) ?? null : null),
    [activeJobId, state.jobs],
  );

  const finishJobObj = useMemo(
    () => (finishJobId ? state.jobs.find((j) => j.id === finishJobId) ?? null : null),
    [finishJobId, state.jobs],
  );

  if (!state.settings.onboarding_completed) {
    return (
      <>
        <OnboardingFlow />
        <Toast />
      </>
    );
  }

  const switchTab = (tab: TabKey) => {
    triggerHaptic('light');
    setShowGrowth(false);
    setShowMoney(false);
    setBookingPreviewOpen(false);
    setMoreInitialPage(null);
    if (tab !== activeTab) {
      setActiveTab(tab);
      window.scrollTo({ top: 0 });
    }
  };

  const openGrowth = (tab: GrowthSubTab = 'leads', fromTab: TabKey = activeTab) => {
    if (isStaff) return;
    triggerHaptic('light');
    setGrowthInitialTab(tab);
    setWorkspaceReturnTab(fromTab);
    setBookingPreviewOpen(false);
    setShowMoney(false);
    setShowGrowth(true);
    window.scrollTo({ top: 0 });
  };

  const openMoney = (fromTab: TabKey = activeTab) => {
    if (isStaff) return;
    triggerHaptic('light');
    setWorkspaceReturnTab(fromTab);
    setBookingPreviewOpen(false);
    setShowGrowth(false);
    setShowMoney(true);
    window.scrollTo({ top: 0 });
  };

  const openAddJob = (opts?: {
    mode?: 'book' | 'log';
    clientId?: string;
    leadId?: string;
    rescheduleJobId?: string;
  }) => {
    setAddJobState({
      open: true,
      mode: opts?.mode ?? 'book',
      clientId: opts?.clientId ?? null,
      leadId: opts?.leadId ?? null,
      rescheduleJobId: opts?.rescheduleJobId ?? null,
    });
  };

  const handleStartAndOpenJob = (job: Job) => {
    if (job.status === 'scheduled') {
      startJob(job.id);
    }
    setActiveJobId(job.id);
  };

  const showFloatingAdd =
    !showGrowth &&
    !showMoney &&
    !bookingPreviewOpen &&
    (activeTab === 'today' || activeTab === 'schedule');
  const runningClient = runningJob
    ? state.clients.find((c) => c.id === runningJob.client_id)
    : null;

  if (bookingPreviewOpen && !isStaff) {
    return (
      <>
        <NeighbourBookingPage
          previewMode
          onExitPreview={() => setBookingPreviewOpen(false)}
        />
        <Toast />
      </>
    );
  }

  const returnLabel =
    workspaceReturnTab === 'more'
      ? 'More'
      : workspaceReturnTab === 'clients'
      ? 'Clients'
      : workspaceReturnTab === 'schedule'
      ? 'Schedule'
      : 'Insights';

  return (
    <div className="min-h-[100dvh] bg-[var(--bg-page)] md:flex">
      {/* Desktop Slim Left Sidebar */}
      <aside
        aria-label="Primary navigation"
        className="hidden md:flex md:flex-col md:w-56 md:shrink-0 md:sticky md:top-0 md:h-[100dvh] bg-[var(--bg-surface)] border-r-[0.5px] border-[var(--separator)] px-3 py-6"
      >
        <div className="px-3 pb-6">
          <div className="text-[17px] font-semibold text-[var(--text-primary)] leading-[22px]">
            {state.settings.business_name}
          </div>
          <div className="text-[13px] text-[var(--text-secondary)] mt-0.5 truncate">
            {state.settings.estate_name}
          </div>
        </div>

        <nav className="space-y-1 flex-1">
          {visibleTabs.map((t) => {
            const active = !showGrowth && !showMoney && activeTab === t.key;
            return (
              <button
                key={t.key}
                type="button"
                onClick={() => switchTab(t.key)}
                className={`w-full min-h-[44px] px-3 rounded-[10px] flex items-center gap-3 text-[16px] font-medium transition-colors ${
                  active
                    ? 'bg-[#007AFF]/12 text-[#007AFF]'
                    : 'text-[var(--text-secondary)] hover:bg-[var(--bg-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <TabIcon tab={t.key} active={active} />
                <span>{t.label}</span>
              </button>
            );
          })}

          {!isStaff && (
            <div className="pt-4 mt-4 hairline-t space-y-1">
              <div className="px-3 pb-1 text-[11px] font-semibold text-[var(--text-tertiary)] uppercase tracking-wider">
                Workspaces
              </div>
              <button
                type="button"
                onClick={() => openGrowth('leads', 'insights')}
                className={`w-full min-h-[44px] px-3 rounded-[10px] flex items-center gap-3 text-[15px] font-medium transition-colors ${
                  showGrowth
                    ? 'bg-[#34C759]/12 text-[#248A3D] dark:text-[#34C759]'
                    : 'text-[var(--text-secondary)] hover:bg-[var(--bg-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <TrendingUp className="w-[20px] h-[20px]" strokeWidth={1.75} />
                <span>Growth</span>
              </button>
              <button
                type="button"
                onClick={() => openMoney('insights')}
                className={`w-full min-h-[44px] px-3 rounded-[10px] flex items-center gap-3 text-[15px] font-medium transition-colors ${
                  showMoney
                    ? 'bg-[#007AFF]/12 text-[#007AFF]'
                    : 'text-[var(--text-secondary)] hover:bg-[var(--bg-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <Wallet className="w-[20px] h-[20px]" strokeWidth={1.75} />
                <span>Money</span>
              </button>
            </div>
          )}
        </nav>
      </aside>

      {/* Main Content Area */}
      <main className="flex-1 min-w-0">
        {runningJob && activeJobId !== runningJob.id && (
          <button
            type="button"
            onClick={() => setActiveJobId(runningJob.id)}
            className="w-full bg-[#007AFF] text-white px-4 py-2 flex items-center justify-between text-[14px] font-medium"
          >
            <span className="inline-flex items-center gap-2 truncate">
              <Timer className="w-4 h-4 shrink-0" />
              <span className="truncate">
                Wash open: {runningClient?.preferred_name ?? 'Client'}
              </span>
            </span>
            <span className="tabular-nums font-semibold shrink-0 ml-2">
              {formatElapsedHMS(getElapsedJobMs(runningJob, nowMs))} · Open
            </span>
          </button>
        )}

        <div
          key={showGrowth ? 'growth' : showMoney ? 'money' : activeTab}
          className="animate-ios-slide"
        >
          {showGrowth && !isStaff ? (
            <GrowthScreen
              initialTab={growthInitialTab}
              backLabel={returnLabel}
              onBack={() => {
                setShowGrowth(false);
                setActiveTab(workspaceReturnTab);
              }}
              onOpenClientsTab={() => {
                setShowGrowth(false);
                setActiveTab('clients');
              }}
              onOpenBookingPreview={() => setBookingPreviewOpen(true)}
              onApproveRequestToBook={(clientId) => {
                setShowGrowth(false);
                setActiveTab('schedule');
                openAddJob({ mode: 'book', clientId });
              }}
            />
          ) : showMoney && !isStaff ? (
            <MoneyScreen
              backLabel={returnLabel}
              onBack={() => {
                setShowMoney(false);
                setActiveTab(workspaceReturnTab);
              }}
              onOpenPrices={() => {
                setShowMoney(false);
                setMoreInitialPage('prices');
                setActiveTab('more');
              }}
            />
          ) : (
            <div
              onTouchStart={(e) => {
                touchStartRef.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
              }}
              onTouchEnd={(e) => {
                if (!touchStartRef.current) return;
                const dx = e.changedTouches[0].clientX - touchStartRef.current.x;
                const dy = e.changedTouches[0].clientY - touchStartRef.current.y;
                const startX = touchStartRef.current.x;
                touchStartRef.current = null;

                if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) {
                  const isLeftHalf = startX < window.innerWidth / 2;
                  const isRightHalf = startX > window.innerWidth / 2;

                  const hist = tabHistories[activeTab];
                  if (isLeftHalf && dx > 0 && hist.pointer > 0) {
                    triggerHaptic('light');
                  } else if (isRightHalf && dx < 0 && hist.pointer < hist.stack.length - 1) {
                    triggerHaptic('light');
                  }
                }
              }}
            >
              {activeTab === 'today' && (
                <TodayScreen
                  onOpenAddJob={openAddJob}
                  onStartAndOpenJob={handleStartAndOpenJob}
                  onFinishJob={(job) => setFinishJobId(job.id)}
                  onOpenScheduleRoute={() => switchTab('schedule')}
                />
              )}
              {activeTab === 'schedule' && (
                <ScheduleScreen
                  onOpenAddClient={() => setAddClientOpen(true)}
                  onOpenAddJob={openAddJob}
                  onOpenGrowth={(gTab) => openGrowth(gTab, 'schedule')}
                  onApproveRequestToBook={(clientId) => openAddJob({ mode: 'book', clientId })}
                />
              )}
              {activeTab === 'clients' && !isStaff && (
                <ClientsScreen
                  onOpenAddClient={() => setAddClientOpen(true)}
                  onBookWashForClient={(cid) => openAddJob({ mode: 'book', clientId: cid })}
                  onLogWashForClient={(cid) => openAddJob({ mode: 'log', clientId: cid })}
                  onOpenGrowth={(gTab) => openGrowth(gTab, 'clients')}
                />
              )}
              {activeTab === 'insights' && !isStaff && (
                <InsightsScreen
                  onOpenMoneyWorkspace={() => openMoney('insights')}
                  onOpenGrowthWorkspace={(gTab) => openGrowth(gTab ?? 'leads', 'insights')}
                  onOpenScheduleTab={() => switchTab('schedule')}
                  onOpenClientsTab={() => switchTab('clients')}
                  onOpenLogWash={() => openAddJob({ mode: 'log' })}
                />
              )}
              {activeTab === 'goals' && !isStaff && (
                <GoalsScreen
                  onOpenInsights={() => switchTab('insights')}
                />
              )}
              {activeTab === 'more' && (
                <MoreScreen
                  initialPage={moreInitialPage}
                  onOpenGrowth={(gTab) => openGrowth(gTab, 'more')}
                  onOpenInsights={() => switchTab('insights')}
                  onOpenMoney={() => openMoney('more')}
                />
              )}
            </div>
          )}
        </div>
      </main>

      {/* Floating Blue Add Button (Today & Schedule) */}
      {showFloatingAdd && (
        <button
          type="button"
          onClick={() => {
            triggerHaptic('light');
            openAddJob({ mode: 'book' });
          }}
          aria-label="Book wash"
          style={{ boxShadow: 'var(--shadow-float)' }}
          className="fixed right-4 bottom-[82px] md:right-8 md:bottom-8 z-40 w-[56px] h-[56px] rounded-full bg-[#007AFF] text-white flex items-center justify-center hover:bg-[#0066D6] active:scale-95 transition-all"
        >
          <Plus className="w-7 h-7" strokeWidth={2.25} />
        </button>
      )}

      {/* Mobile Translucent Blurred Bottom Tab Bar */}
      <nav
        aria-label="Bottom navigation"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-[var(--bar-bg)] backdrop-blur-md hairline-t pb-safe"
      >
        <div
          className={`grid ${isStaff ? 'grid-cols-3' : 'grid-cols-5'} h-[58px] items-center`}
        >
          {visibleTabs.map((t) => {
            const active =
              (!showGrowth && !showMoney && activeTab === t.key) ||
              ((showGrowth || showMoney) && t.key === 'insights');
            return (
              <button
                key={t.key}
                type="button"
                onClick={() => switchTab(t.key)}
                className={`h-full flex flex-col items-center justify-center gap-0.5 transition-colors ${
                  active ? 'text-[#007AFF]' : 'text-[var(--text-tertiary)]'
                }`}
              >
                <TabIcon tab={t.key} active={active} />
                <span className="text-[11px] leading-[13px] font-medium tracking-[-0.01em]">
                  {t.label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Smart Add Job / Log Wash Sheet */}
      <AddJobSheet
        open={addJobState.open}
        initialMode={addJobState.mode}
        initialClientId={addJobState.clientId}
        initialLeadId={addJobState.leadId}
        rescheduleJobId={addJobState.rescheduleJobId}
        onClose={() =>
          setAddJobState({
            open: false,
            mode: 'book',
            clientId: null,
            leadId: null,
            rescheduleJobId: null,
          })
        }
      />

      {/* Add Client Sheet */}
      <AddClientSheet open={addClientOpen} onClose={() => setAddClientOpen(false)} />

      {/* Job In Progress Full-Screen Sheet */}
      <JobInProgressSheet
        job={activeJob}
        currentWeather={currentHourWeather}
        onClose={() => setActiveJobId(null)}
        onRequestFinish={(job) => {
          setActiveJobId(null);
          setFinishJobId(job.id);
        }}
      />

      {/* Finish & Payment Sheet */}
      <FinishJobSheet
        job={finishJobObj}
        open={Boolean(finishJobObj)}
        currentWeather={currentHourWeather}
        onClose={() => setFinishJobId(null)}
        onFinished={() => setFinishJobId(null)}
      />

      <Toast />
    </div>
  );
};

export default function App() {
  const { isPublicBooking, refCode } = useMemo(() => {
    if (typeof window === 'undefined') {
      return { isPublicBooking: false, refCode: '' };
    }
    const params = new URLSearchParams(window.location.search);
    const hash = window.location.hash || '';
    const isBook =
      params.get('book') === '1' ||
      params.get('book') === 'true' ||
      hash.startsWith('#/book') ||
      hash === '#book';
    let ref = params.get('ref') ?? '';
    if (!ref && hash.includes('?')) {
      const hParams = new URLSearchParams(hash.split('?')[1]);
      ref = hParams.get('ref') ?? '';
    }
    return { isPublicBooking: isBook, refCode: ref.toUpperCase() };
  }, []);

  return (
    <AppProvider>
      {isPublicBooking ? (
        <>
          <NeighbourBookingPage initialReferralCode={refCode} />
          <Toast />
        </>
      ) : (
        <AppShell />
      )}
    </AppProvider>
  );
}
