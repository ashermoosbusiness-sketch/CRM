import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  Calendar,
  Dog,
  Droplets,
  Link2,
  MapPin,
  MessageCircle,
  Navigation,
  Route,
  Sun,
} from 'lucide-react';
import { EstateMapCanvas } from '../components/EstateMapCanvas';
import {
  BottomSheet,
  Button,
  EmptyState,
  InsetGroup,
  InsetRow,
  PageHeader,
  ProgressRing,
  PullToRefresh,
  SegmentedControl,
  StatusBadge,
} from '../components/ui';
import { useApp } from '../store/AppContext';
import type { BookingRequest, Client, Job } from '../types/domain';
import type { GrowthSubTab } from './GrowthScreen';
import {
  addDaysToISO,
  addMinutesToHHMM,
  formatFriendlyDate,
  formatWhatsAppUrl,
  formatZAR,
  getTodayISO,
  parseMapCoordinates,
} from '../utils/format';
import { triggerHaptic } from '../utils/haptics';
import {
  calculateClientDistance,
  formatNavigateUrl,
  hasClientLocation,
  previewRouteOptimisation,
} from '../utils/location';
import { CATEGORY_LABELS } from '../utils/pricing';
import { evaluateHourWeather } from '../utils/weatherAdvice';

interface ScheduleScreenProps {
  onOpenAddClient: () => void;
  onOpenAddJob?: (opts?: {
    mode?: 'book' | 'log';
    clientId?: string;
    leadId?: string;
    rescheduleJobId?: string;
  }) => void;
  onOpenGrowth?: (tab?: GrowthSubTab) => void;
  onApproveRequestToBook?: (clientId: string, req: BookingRequest) => void;
}

type ScheduleTab = 'route' | 'locations' | 'streets';

export const ScheduleScreen: React.FC<ScheduleScreenProps> = ({
  onOpenAddClient,
  onOpenAddJob,
  onOpenGrowth,
  onApproveRequestToBook,
}) => {
  const {
    state,
    estateMapImage,
    weather,
    applyOptimisedRoute,
    updateClient,
    approveBookingRequest,
    declineBookingRequest,
    showToast,
  } = useApp();

  const [tab, setTab] = useState<ScheduleTab>('route');
  const todayISO = getTodayISO();
  const [selectedDate, setSelectedDate] = useState(todayISO);

  // Optimise modal
  const [showOptimiseSheet, setShowOptimiseSheet] = useState(false);

  // Location capture helpers
  const [gpsConfirmClient, setGpsConfirmClient] = useState<Client | null>(null);
  const [pinClient, setPinClient] = useState<Client | null>(null);
  const [linkClient, setLinkClient] = useState<Client | null>(null);
  const [linkInput, setLinkInput] = useState('');

  const isStaff = state.settings.active_role === 'staff';
  const pendingBookingRequests = useMemo(
    () => state.booking_requests.filter((r) => r.status === 'pending'),
    [state.booking_requests],
  );

  // Upcoming days with jobs or Today/Tomorrow
  const dayOptions = useMemo(() => {
    const dates = new Set<string>([todayISO, addDaysToISO(todayISO, 1)]);
    for (const j of state.jobs) {
      if (j.status === 'scheduled' || j.status === 'in_progress') {
        const d = j.scheduled_start.slice(0, 10);
        if (d >= todayISO) dates.add(d);
      }
    }
    return Array.from(dates).sort().slice(0, 6);
  }, [state.jobs, todayISO]);

  // Day's route jobs
  const dayJobs = useMemo(() => {
    return state.jobs
      .filter(
        (j) =>
          j.scheduled_start.startsWith(selectedDate) &&
          (j.status === 'scheduled' || j.status === 'in_progress'),
      )
      .sort((a, b) => a.scheduled_start.localeCompare(b.scheduled_start));
  }, [selectedDate, state.jobs]);

  const routeStops = useMemo(() => {
    return dayJobs
      .map((job, idx) => {
        const client = state.clients.find((c) => c.id === job.client_id);
        if (!client) return null;
        const vehicle = state.vehicles.find((v) => v.id === job.vehicle_id) ?? null;
        const nextJob = dayJobs[idx + 1];
        const nextClient = nextJob
          ? state.clients.find((c) => c.id === nextJob.client_id) ?? null
          : null;
        const dist = nextClient
          ? calculateClientDistance(client, nextClient, state.estate_map, state.streets)
          : null;
        const isFixed = job.status === 'in_progress' || client.standing_slot !== 'none';

        const hrPrefix = job.scheduled_start.slice(0, 13);
        const hPt = weather?.hourly.find((h) => h.time.startsWith(hrPrefix)) ?? null;
        const hEval = hPt ? evaluateHourWeather(hPt, state.settings, [], job.category) : null;

        const finishTime = addMinutesToHHMM(
          job.scheduled_start.slice(11, 16),
          job.duration_minutes + state.settings.setup_minutes + state.settings.pack_down_minutes,
        );

        return {
          job,
          client,
          vehicle,
          dist,
          isFixed,
          hEval,
          finishTime,
        };
      })
      .filter((x): x is NonNullable<typeof x> => Boolean(x));
  }, [dayJobs, state.clients, state.estate_map, state.settings, state.streets, state.vehicles, weather]);

  const optimisationPreview = useMemo(
    () =>
      previewRouteOptimisation(
        dayJobs,
        state.clients,
        state.estate_map,
        state.streets,
        state.settings,
      ),
    [dayJobs, state.clients, state.estate_map, state.settings, state.streets],
  );

  // Pins on estate map for today's route
  const routePins = useMemo(() => {
    return routeStops
      .map((stop, idx) => {
        const pin = state.estate_map.pins.find((p) => p.client_id === stop.client.id);
        return pin ? { stopNumber: idx + 1, pin, client: stop.client } : null;
      })
      .filter((x): x is NonNullable<typeof x> => Boolean(x));
  }, [routeStops, state.estate_map.pins]);

  // Locations coverage (active clients + any lead with an active booking)
  const { savedClients, missingClients, locationTrackedCount } = useMemo(() => {
    const activeBookedClientIds = new Set(
      state.jobs
        .filter((j) => j.status === 'scheduled' || j.status === 'in_progress')
        .map((j) => j.client_id),
    );
    const tracked = state.clients.filter(
      (c) => c.status !== 'lead' || activeBookedClientIds.has(c.id),
    );
    const saved: Client[] = [];
    const missing: Client[] = [];
    for (const c of tracked) {
      if (hasClientLocation(c, state.estate_map)) saved.push(c);
      else missing.push(c);
    }
    return { savedClients: saved, missingClients: missing, locationTrackedCount: tracked.length };
  }, [state.clients, state.estate_map, state.jobs]);

  const locationProgress =
    locationTrackedCount > 0 ? savedClients.length / locationTrackedCount : 0;

  // Street clusters (clients + leads on each street)
  const streetClusters = useMemo(() => {
    const unlinkedLeads = state.leads.filter(
      (l) =>
        !l.linked_client_id &&
        !l.is_existing_client &&
        !l.opted_out &&
        !l.do_not_contact &&
        l.stage !== 'opted_out' &&
        l.stage !== 'client',
    );

    return state.streets.map((street) => {
      const members = state.clients.filter((c) => c.street_id === street.id);
      const streetLeads = unlinkedLeads.filter(
        (l) =>
          l.street_id === street.id ||
          (!l.street_id && l.street.trim().toLowerCase() === street.name.toLowerCase()),
      );
      const clientCount = members.filter((c) => c.status !== 'lead').length;
      const leadCount = members.filter((c) => c.status === 'lead').length + streetLeads.length;
      const withLoc = members.filter((c) => hasClientLocation(c, state.estate_map)).length;
      const upcomingJobs = state.jobs
        .filter(
          (j) =>
            j.status === 'scheduled' &&
            j.scheduled_start.slice(0, 10) >= todayISO &&
            members.some((m) => m.id === j.client_id),
        )
        .sort((a, b) => a.scheduled_start.localeCompare(b.scheduled_start));
      return {
        street,
        members,
        streetLeads,
        clientCount,
        leadCount,
        withLoc,
        nextJob: upcomingJobs[0] ?? null,
      };
    });
  }, [state.clients, state.estate_map, state.jobs, state.leads, state.streets, todayISO]);

  const handleConfirmGPS = () => {
    if (!gpsConfirmClient) return;
    const target = gpsConfirmClient;
    setGpsConfirmClient(null);
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      showToast('Location is unavailable in this browser');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const acc = Math.round(pos.coords.accuracy || 0);
        updateClient(target.id, {
          latitude: Number(pos.coords.latitude.toFixed(6)),
          longitude: Number(pos.coords.longitude.toFixed(6)),
          location_accuracy_m: acc,
          location_source: 'gps',
        });
        showToast(
          acc > 50
            ? `Saved (${acc} m) — step outside and retry for a closer pin`
            : `House location saved (${acc} m)`,
        );
      },
      () => showToast('Allow location permission or paste a map link'),
      { enableHighAccuracy: true, timeout: 10000 },
    );
  };

  const handleSaveLink = () => {
    if (!linkClient) return;
    const coords = parseMapCoordinates(linkInput);
    if (!coords) {
      showToast('Paste a Google or Apple Maps link with coordinates');
      return;
    }
    updateClient(linkClient.id, {
      latitude: Number(coords.lat.toFixed(6)),
      longitude: Number(coords.lng.toFixed(6)),
      location_accuracy_m: null,
      location_source: 'pasted_link',
    });
    setLinkInput('');
    setLinkClient(null);
    showToast('Coordinates saved');
  };

  return (
    <div className="min-h-[100dvh] bg-[var(--bg-grouped)] pb-28 md:pb-12">
      <PageHeader title="Schedule" />

      <PullToRefresh
        onRefresh={() => {
          showToast('Schedule updated');
        }}
      >
        <div className="px-4 max-w-[960px] mx-auto space-y-5">
          <SegmentedControl
            value={tab}
            onChange={setTab}
            options={[
              { value: 'route', label: 'Route' },
              {
                value: 'locations',
                label:
                  missingClients.length > 0
                    ? `Locations (${missingClients.length})`
                    : 'Locations',
              },
              { value: 'streets', label: 'Streets' },
            ]}
          />

          {/* ROUTE TAB */}
          {tab === 'route' && (
            <div className="space-y-4">
              {!isStaff && pendingBookingRequests.length > 0 && (
                <InsetGroup
                  header={`Booking requests (${pendingBookingRequests.length})`}
                  footer="Submitted via your neighbour booking page."
                >
                  {pendingBookingRequests.map((req) => (
                    <div key={req.id} className="p-4 bg-[var(--bg-surface)] space-y-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="text-[15px] font-semibold text-[var(--text-primary)]">
                            {req.name}
                          </div>
                          <div className="text-[13px] text-[var(--text-secondary)]">
                            {req.street}
                            {req.stand_number ? ` · Stand ${req.stand_number}` : ''} ·{' '}
                            {req.vehicle_make_model || CATEGORY_LABELS[req.category]}
                          </div>
                          <div className="text-[12px] text-[#007AFF] mt-0.5">
                            {req.preferred_day} · {req.preferred_time_window}
                          </div>
                        </div>
                        {req.recognised_client_id && (
                          <StatusBadge label="Existing client" tone="green" />
                        )}
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <Button
                          variant="primary"
                          className="!h-[36px] !px-3 !text-[13px]"
                          onClick={() => {
                            const res = approveBookingRequest(req.id);
                            if (res) {
                              if (onApproveRequestToBook) {
                                onApproveRequestToBook(res.client.id, req);
                              } else {
                                onOpenAddJob?.({ mode: 'book', clientId: res.client.id });
                              }
                            }
                          }}
                        >
                          Approve & book
                        </Button>
                        {!req.do_not_contact_preference && req.phone && (
                          <a
                            href={formatWhatsAppUrl(
                              req.phone,
                              `Hi ${req.name.split(/\s+/)[0]}, thanks for requesting a wash at ${req.street}! I have space on ${req.preferred_day} (${req.preferred_time_window}) — does that suit you?`,
                            )}
                            target="_blank"
                            rel="noreferrer"
                            className="h-[36px] px-3 rounded-[10px] bg-[#34C759]/12 text-[#248A3D] dark:text-[#34C759] text-[13px] font-semibold inline-flex items-center gap-1.5"
                          >
                            <MessageCircle className="w-3.5 h-3.5" />
                            <span>WhatsApp</span>
                          </a>
                        )}
                        <Button
                          variant="plain"
                          className="!h-[36px] !px-2.5 !text-[13px] !text-[#FF3B30]"
                          onClick={() => declineBookingRequest(req.id)}
                        >
                          Decline
                        </Button>
                        {onOpenGrowth && (
                          <Button
                            variant="plain"
                            className="!h-[36px] !px-2.5 !text-[13px]"
                            onClick={() => onOpenGrowth('streets')}
                          >
                            All in Growth
                          </Button>
                        )}
                      </div>
                    </div>
                  ))}
                </InsetGroup>
              )}

              {/* Day switcher */}
              <div className="flex gap-2 overflow-x-auto no-scrollbar pb-1">
                {dayOptions.map((d) => {
                  const active = d === selectedDate;
                  const count = state.jobs.filter(
                    (j) =>
                      j.scheduled_start.startsWith(d) &&
                      (j.status === 'scheduled' || j.status === 'in_progress'),
                  ).length;
                  return (
                    <button
                      key={d}
                      type="button"
                      onClick={() => setSelectedDate(d)}
                      className={`min-h-[40px] px-3.5 py-1.5 rounded-[12px] text-[14px] font-medium shrink-0 transition-colors ${
                        active
                          ? 'bg-[#007AFF] text-white'
                          : 'bg-[var(--bg-surface)] hairline-all text-[var(--text-primary)]'
                      }`}
                    >
                      {formatFriendlyDate(d)} {count > 0 ? `(${count})` : ''}
                    </button>
                  );
                })}
              </div>

              {routeStops.length === 0 ? (
                <div className="bg-[var(--bg-surface)] rounded-[16px] hairline-all">
                  <EmptyState
                    illustration={
                      <div className="w-16 h-16 rounded-full bg-[#007AFF]/10 text-[#007AFF] flex items-center justify-center">
                        <Calendar className="w-8 h-8" strokeWidth={1.5} />
                      </div>
                    }
                    sentence={`No washes booked for ${formatFriendlyDate(selectedDate).toLowerCase()}.`}
                    buttonLabel={onOpenAddJob ? 'Book a wash' : 'Add a client'}
                    onAction={() =>
                      onOpenAddJob ? onOpenAddJob({ mode: 'book' }) : onOpenAddClient()
                    }
                  />
                </div>
              ) : (
                <>
                  {/* Visual route map or street sequence */}
                  {estateMapImage && routePins.length >= 2 ? (
                    <div className="bg-[var(--bg-surface)] rounded-[16px] hairline-all overflow-hidden">
                      <div className="relative w-full max-h-[220px] overflow-hidden">
                        <img
                          src={estateMapImage}
                          alt="Estate route map"
                          className="w-full h-auto block"
                          referrerPolicy="no-referrer"
                        />
                        <svg
                          viewBox="0 0 100 100"
                          preserveAspectRatio="none"
                          className="absolute inset-0 w-full h-full pointer-events-none"
                        >
                          <polyline
                            fill="none"
                            stroke="#007AFF"
                            strokeWidth="1.2"
                            strokeDasharray="2 1.5"
                            points={routePins
                              .map((rp) => `${rp.pin.x * 100},${rp.pin.y * 100}`)
                              .join(' ')}
                          />
                        </svg>
                        {routePins.map((rp) => (
                          <div
                            key={rp.pin.id}
                            style={{
                              left: `${rp.pin.x * 100}%`,
                              top: `${rp.pin.y * 100}%`,
                            }}
                            className="absolute -translate-x-1/2 -translate-y-1/2 w-6 h-6 rounded-full bg-[#007AFF] text-white text-[12px] font-bold flex items-center justify-center shadow"
                          >
                            {rp.stopNumber}
                          </div>
                        ))}
                      </div>
                    </div>
                  ) : (
                    <div className="bg-[var(--bg-surface)] rounded-[16px] hairline-all p-3.5 space-y-2">
                      <div className="text-[13px] font-medium text-[var(--text-secondary)]">
                        Street order
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5 text-[13px]">
                        {routeStops.map((stop, idx) => (
                          <React.Fragment key={stop.job.id}>
                            <span className="px-2.5 py-1 rounded-[8px] bg-[var(--bg-secondary)] font-medium text-[var(--text-primary)]">
                              {idx + 1}. {stop.client.street}
                              {stop.client.stand_number ? ` #${stop.client.stand_number}` : ''}
                            </span>
                            {stop.dist && (
                              <span className="text-[12px] text-[var(--text-secondary)] inline-flex items-center gap-0.5">
                                <ArrowRight className="w-3 h-3" />
                                <span>{stop.dist.walkMinutes}m</span>
                              </span>
                            )}
                          </React.Fragment>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Optimise bar */}
                  {routeStops.length >= 2 && (
                    <div className="flex items-center justify-between gap-3 px-1">
                      <div className="text-[13px] text-[var(--text-secondary)] tabular-nums">
                        Total walk {optimisationPreview.beforeWalkMin} min · finish about{' '}
                        {optimisationPreview.beforeFinish}
                      </div>
                      <Button
                        variant="tinted"
                        className="!h-[36px] !px-3.5 !text-[14px]"
                        icon={<Route className="w-4 h-4" />}
                        onClick={() => setShowOptimiseSheet(true)}
                      >
                        Optimise order
                      </Button>
                    </div>
                  )}

                  {/* Stops List */}
                  <div className="space-y-2.5">
                    {routeStops.map((stop, idx) => {
                      const navUrl = formatNavigateUrl(stop.client);
                      return (
                        <div key={stop.job.id} className="space-y-1.5">
                          <div className="bg-[var(--bg-surface)] rounded-[16px] hairline-all p-4 space-y-2.5">
                            <div className="flex items-start justify-between gap-3">
                              <div className="min-w-0">
                                <div className="flex items-center gap-2 flex-wrap">
                                  <span className="w-6 h-6 rounded-full bg-[#007AFF]/12 text-[#007AFF] text-[13px] font-bold inline-flex items-center justify-center tabular-nums">
                                    {idx + 1}
                                  </span>
                                  <span className="text-[15px] font-semibold tabular-nums text-[var(--text-primary)]">
                                    {stop.job.scheduled_start.slice(11, 16)}–{stop.finishTime}
                                  </span>
                                  <StatusBadge
                                    label={stop.isFixed ? 'Fixed slot' : 'Flexible'}
                                    tone={stop.isFixed ? 'blue' : 'neutral'}
                                  />
                                  {stop.client.status === 'lead' && (
                                    <StatusBadge label="Lead" tone="orange" />
                                  )}
                                </div>
                                <div className="text-[17px] font-semibold text-[var(--text-primary)] mt-1">
                                  {stop.client.preferred_name} ({stop.client.full_name})
                                </div>
                                <div className="text-[14px] text-[var(--text-secondary)]">
                                  {stop.client.street}
                                  {stop.client.stand_number
                                    ? ` · Stand ${stop.client.stand_number}`
                                    : ''}{' '}
                                  ·{' '}
                                  {stop.vehicle
                                    ? `${stop.vehicle.make} ${stop.vehicle.model}`
                                    : CATEGORY_LABELS[stop.job.category]}
                                  {!isStaff ? ` · ${formatZAR(stop.job.final_price)}` : ''}
                                </div>
                              </div>

                              {navUrl ? (
                                <Button
                                  variant="tinted"
                                  className="!h-[36px] !px-3 !text-[13px] shrink-0"
                                  icon={<Navigation className="w-3.5 h-3.5" />}
                                  onClick={() =>
                                    window.open(navUrl, '_blank', 'noopener,noreferrer')
                                  }
                                >
                                  Navigate
                                </Button>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => setGpsConfirmClient(stop.client)}
                                  className="text-[13px] font-medium text-[#007AFF] shrink-0"
                                >
                                  Add pin
                                </button>
                              )}
                            </div>

                            {/* Property notes: tap, shade, dog, weather */}
                            <div className="flex flex-wrap gap-x-4 gap-y-1 text-[13px] text-[var(--text-secondary)]">
                              {stop.client.tap_location_note && (
                                <span className="inline-flex items-center gap-1">
                                  <Droplets className="w-3.5 h-3.5 text-[#007AFF]" />
                                  <span>{stop.client.tap_location_note}</span>
                                </span>
                              )}
                              {stop.client.shade_available && (
                                <span className="inline-flex items-center gap-1 text-[#248A3D] dark:text-[#34C759]">
                                  <Sun className="w-3.5 h-3.5" />
                                  <span>Shade available</span>
                                </span>
                              )}
                              {stop.client.dog_present && (
                                <span className="inline-flex items-center gap-1 text-[#C97000] dark:text-[#FF9F0A]">
                                  <Dog className="w-3.5 h-3.5" />
                                  <span>Dog in yard</span>
                                </span>
                              )}
                              {stop.hEval && (
                                <span className="tabular-nums">
                                  {stop.hEval.feelsLike}° · {stop.hEval.rainProb}% rain
                                </span>
                              )}
                            </div>
                          </div>

                          {stop.dist && (
                            <div className="px-4 py-1 flex items-center gap-2 text-[12px] text-[var(--text-secondary)]">
                              <span className="w-0.5 h-3 bg-[var(--separator)] ml-2.5" />
                              <span>
                                Next stop: {stop.dist.walkMinutes} min walk / {stop.dist.driveMinutes} min drive
                                {stop.dist.meters !== null ? ` (${stop.dist.meters} m)` : ''} ·{' '}
                                {stop.dist.source}
                              </span>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </>
              )}
            </div>
          )}

          {/* LOCATIONS TAB */}
          {tab === 'locations' && (
            <div className="space-y-5">
              <div className="bg-[var(--bg-surface)] rounded-[16px] hairline-all p-4 flex items-center gap-4">
                <ProgressRing
                  progress={locationProgress}
                  label={`${savedClients.length}/${locationTrackedCount}`}
                />
                <div className="min-w-0">
                  <div className="text-[17px] font-semibold text-[var(--text-primary)]">
                    House locations
                  </div>
                  <div className="text-[14px] text-[var(--text-secondary)]">
                    {missingClients.length === 0
                      ? 'Every client has a saved location.'
                      : `${missingClients.length} ${
                          missingClients.length === 1 ? 'house needs' : 'houses need'
                        } a pin for walk times and Maps navigation.`}
                  </div>
                </div>
              </div>

              {missingClients.length > 0 && (
                <InsetGroup header="Houses without a location">
                  {missingClients.map((client) => (
                    <div key={client.id} className="p-4 bg-[var(--bg-surface)] space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <div>
                          <div className="text-[16px] font-semibold text-[var(--text-primary)]">
                            {client.full_name}
                          </div>
                          <div className="text-[13px] text-[var(--text-secondary)]">
                            {client.street}
                            {client.stand_number ? ` · Stand ${client.stand_number}` : ''}
                          </div>
                        </div>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <Button
                          variant="tinted"
                          className="!h-[36px] !px-3 !text-[13px]"
                          icon={<Navigation className="w-3.5 h-3.5" />}
                          onClick={() => setGpsConfirmClient(client)}
                        >
                          Save GPS
                        </Button>
                        <Button
                          variant="tinted"
                          className="!h-[36px] !px-3 !text-[13px]"
                          icon={<MapPin className="w-3.5 h-3.5" />}
                          onClick={() => setPinClient(client)}
                        >
                          Pin on map
                        </Button>
                        <Button
                          variant="tinted"
                          className="!h-[36px] !px-3 !text-[13px]"
                          icon={<Link2 className="w-3.5 h-3.5" />}
                          onClick={() => {
                            setLinkInput('');
                            setLinkClient(client);
                          }}
                        >
                          Paste link
                        </Button>
                      </div>
                    </div>
                  ))}
                </InsetGroup>
              )}

              {savedClients.length > 0 && (
                <InsetGroup header="Saved locations">
                  {savedClients.map((client) => (
                    <InsetRow
                      key={client.id}
                      leadingIcon={<MapPin className="w-4 h-4" />}
                      leadingIconBg="#34C759"
                      title={client.full_name}
                      subtitle={`${client.street}${
                        client.stand_number ? ` #${client.stand_number}` : ''
                      }`}
                      trailingValue={
                        client.location_source === 'gps' && client.location_accuracy_m
                          ? `GPS (${client.location_accuracy_m} m)`
                          : client.location_source === 'map_pin'
                          ? 'Estate map'
                          : 'Pasted link'
                      }
                    />
                  ))}
                </InsetGroup>
              )}
            </div>
          )}

          {/* STREETS TAB */}
          {tab === 'streets' && (
            <div className="space-y-4">
              {streetClusters.length === 0 ? (
                <div className="bg-[var(--bg-surface)] rounded-[16px] hairline-all">
                  <EmptyState
                    sentence="Add streets or turn on sample data to group clients by street."
                    buttonLabel="Add a client"
                    onAction={onOpenAddClient}
                  />
                </div>
              ) : (
                streetClusters.map((cluster) => (
                  <InsetGroup
                    key={cluster.street.id}
                    header={cluster.street.name}
                    footer={`${cluster.clientCount} ${cluster.clientCount === 1 ? 'client' : 'clients'}${
                      cluster.leadCount > 0
                        ? ` · ${cluster.leadCount} ${cluster.leadCount === 1 ? 'lead' : 'leads'}`
                        : ''
                    } · ${cluster.withLoc} locations saved${
                      cluster.nextJob
                        ? ` · Next wash ${formatFriendlyDate(
                            cluster.nextJob.scheduled_start.slice(0, 10),
                          )}`
                        : ''
                    }`}
                  >
                    {cluster.members.length === 0 && cluster.streetLeads.length === 0 ? (
                      <InsetRow title="No clients or leads on this street yet" />
                    ) : (
                      <>
                        {cluster.members.map((client) => {
                          const veh = state.vehicles.find((v) => v.client_id === client.id);
                          const isLead = client.status === 'lead';
                          return (
                            <InsetRow
                              key={client.id}
                              title={`${client.preferred_name}${
                                client.stand_number ? ` · Stand ${client.stand_number}` : ''
                              }`}
                              subtitle={
                                veh
                                  ? `${veh.make} ${veh.model}`
                                  : isLead
                                  ? 'Lead · no vehicle saved'
                                  : client.standing_slot
                              }
                              rightControl={
                                <div className="flex items-center gap-2">
                                  {isLead && <StatusBadge label="Lead" tone="orange" />}
                                  {onOpenAddJob && (
                                    <Button
                                      variant="tinted"
                                      className="!h-[34px] !px-3 !text-[13px]"
                                      onClick={() =>
                                        onOpenAddJob({ mode: 'book', clientId: client.id })
                                      }
                                    >
                                      Book
                                    </Button>
                                  )}
                                </div>
                              }
                            />
                          );
                        })}
                        {cluster.streetLeads.map((lead) => (
                          <InsetRow
                            key={lead.id}
                            title={`${lead.name}${
                              lead.stand_number ? ` · Stand ${lead.stand_number}` : ''
                            }`}
                            subtitle={lead.vehicle_note || 'Lead from Growth'}
                            rightControl={
                              <div className="flex items-center gap-2">
                                <StatusBadge label="Lead" tone="orange" />
                                {onOpenAddJob && (
                                  <Button
                                    variant="tinted"
                                    className="!h-[34px] !px-3 !text-[13px]"
                                    onClick={() =>
                                      onOpenAddJob({ mode: 'book', leadId: lead.id })
                                    }
                                  >
                                    Book
                                  </Button>
                                )}
                              </div>
                            }
                          />
                        ))}
                      </>
                    )}
                  </InsetGroup>
                ))
              )}
            </div>
          )}
        </div>
      </PullToRefresh>

      {/* Route Optimise Confirmation Sheet */}
      <BottomSheet
        open={showOptimiseSheet}
        onClose={() => setShowOptimiseSheet(false)}
        title="Optimise day route"
        height="medium"
        footer={
          <div className="grid grid-cols-2 gap-3">
            <Button variant="tinted" onClick={() => setShowOptimiseSheet(false)}>
              Keep current
            </Button>
            <Button
              variant="primary"
              disabled={!optimisationPreview.changed}
              onClick={() => {
                triggerHaptic('success');
                applyOptimisedRoute(optimisationPreview.afterOrder);
                setShowOptimiseSheet(false);
              }}
            >
              Apply new order
            </Button>
          </div>
        }
      >
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div className="p-3 rounded-[12px] bg-[var(--bg-secondary)]">
              <div className="text-[12px] text-[var(--text-secondary)]">Before</div>
              <div className="text-[18px] font-semibold tabular-nums text-[var(--text-primary)]">
                {optimisationPreview.beforeWalkMin} min walk
              </div>
              <div className="text-[12px] text-[var(--text-secondary)] tabular-nums">
                Finish {optimisationPreview.beforeFinish}
              </div>
            </div>
            <div className="p-3 rounded-[12px] bg-[#34C759]/12">
              <div className="text-[12px] text-[#248A3D] dark:text-[#34C759]">After</div>
              <div className="text-[18px] font-semibold tabular-nums text-[#248A3D] dark:text-[#34C759]">
                {optimisationPreview.afterWalkMin} min walk
              </div>
              <div className="text-[12px] text-[#248A3D] dark:text-[#34C759] tabular-nums">
                Finish {optimisationPreview.afterFinish}
              </div>
            </div>
          </div>

          {!optimisationPreview.changed ? (
            <p className="text-[14px] text-[var(--text-secondary)]">
              This route is already in the shortest order (standing slots and active washes stay fixed).
            </p>
          ) : (
            <div className="space-y-1.5">
              <div className="text-[13px] font-medium text-[var(--text-secondary)]">
                Suggested stop order
              </div>
              {optimisationPreview.afterOrder.map((j: Job, idx: number) => {
                const cl = state.clients.find((c) => c.id === j.client_id);
                return (
                  <div
                    key={j.id}
                    className="px-3 py-2 rounded-[10px] bg-[var(--bg-secondary)]/60 flex items-center justify-between text-[14px]"
                  >
                    <span>
                      {idx + 1}. {cl?.preferred_name ?? 'Client'} · {cl?.street}
                      {cl?.stand_number ? ` #${cl.stand_number}` : ''}
                    </span>
                    <span className="tabular-nums text-[var(--text-secondary)]">
                      {j.scheduled_start.slice(11, 16)}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </BottomSheet>

      {/* GPS Permission Explanation Sheet */}
      <BottomSheet
        open={Boolean(gpsConfirmClient)}
        onClose={() => setGpsConfirmClient(null)}
        title={`Save location for ${gpsConfirmClient?.preferred_name ?? ''}`}
        height="medium"
        footer={
          <div className="grid grid-cols-2 gap-3">
            <Button variant="tinted" onClick={() => setGpsConfirmClient(null)}>
              Cancel
            </Button>
            <Button variant="primary" onClick={handleConfirmGPS}>
              Allow and save
            </Button>
          </div>
        }
      >
        <p className="type-body text-[var(--text-primary)]">
          This reads your device’s GPS once to save {gpsConfirmClient?.preferred_name}’s driveway coordinates for walking times and Maps directions. Stand near the gate for accuracy under 50 m.
        </p>
      </BottomSheet>

      {/* Pin on Estate Map Sheet */}
      <BottomSheet
        open={Boolean(pinClient)}
        onClose={() => setPinClient(null)}
        title={`Pin ${pinClient?.preferred_name ?? ''}`}
        height="large"
      >
        {pinClient && (
          <EstateMapCanvas
            pinForClientId={pinClient.id}
            pinForClientLabel={`${pinClient.preferred_name}${
              pinClient.stand_number ? ` #${pinClient.stand_number}` : ''
            }`}
            onPinPlaced={() => setPinClient(null)}
          />
        )}
      </BottomSheet>

      {/* Paste Map Link Sheet */}
      <BottomSheet
        open={Boolean(linkClient)}
        onClose={() => setLinkClient(null)}
        title={`Paste map link for ${linkClient?.preferred_name ?? ''}`}
        height="medium"
        footer={
          <Button variant="primary" fullWidth onClick={handleSaveLink}>
            Save coordinates
          </Button>
        }
      >
        <div className="space-y-3">
          <p className="text-[14px] text-[var(--text-secondary)]">
            Paste a Google Maps or Apple Maps share link, or latitude and longitude.
          </p>
          <input
            type="text"
            value={linkInput}
            onChange={(e) => setLinkInput(e.target.value)}
            placeholder="https://maps.google.com/?q=-25.8,28.2"
            className="w-full h-[44px] px-3 rounded-[10px] bg-[var(--bg-secondary)] text-[15px] text-[var(--text-primary)]"
          />
        </div>
      </BottomSheet>
    </div>
  );
};
