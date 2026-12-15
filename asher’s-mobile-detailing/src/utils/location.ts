import type { Client, EstateMapConfig, Job, Settings, Street } from '../types/domain';
import { addMinutesToHHMM } from './format';

export type DistanceSource =
  | 'GPS'
  | 'Estate map'
  | 'Pasted link'
  | 'Same street'
  | 'Neighbouring street'
  | 'Unknown';

export interface DistanceResult {
  meters: number | null;
  walkMinutes: number;
  driveMinutes: number;
  source: DistanceSource;
}

function haversineMeters(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return Math.round(R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
}

/**
 * Unified Distance Engine following exact priority order:
 * 1. GPS coordinates
 * 2. Estate map pins (scaled)
 * 3. Pasted link coordinates
 * 4. Same street
 * 5. Neighbouring streets
 */
export function calculateClientDistance(
  clientA: Client,
  clientB: Client,
  estateMap: EstateMapConfig,
  streets: Street[],
): DistanceResult {
  if (clientA.id === clientB.id) {
    return { meters: 0, walkMinutes: 0, driveMinutes: 0, source: 'Same street' };
  }

  const hasCoordsA = clientA.latitude !== null && clientA.longitude !== null;
  const hasCoordsB = clientB.latitude !== null && clientB.longitude !== null;

  // 1. GPS coordinates (both from GPS)
  if (
    hasCoordsA &&
    hasCoordsB &&
    clientA.location_source === 'gps' &&
    clientB.location_source === 'gps'
  ) {
    const meters = haversineMeters(
      clientA.latitude!,
      clientA.longitude!,
      clientB.latitude!,
      clientB.longitude!,
    );
    return {
      meters,
      walkMinutes: Math.max(1, Math.round(meters / 75)),
      driveMinutes: Math.max(1, Math.round(meters / 350)),
      source: 'GPS',
    };
  }

  // 2. Estate map pins (scaled)
  const pinA = estateMap.pins.find((p) => p.client_id === clientA.id);
  const pinB = estateMap.pins.find((p) => p.client_id === clientB.id);
  if (pinA && pinB && estateMap.meters_per_unit) {
    const aspect =
      estateMap.width > 0 && estateMap.height > 0 ? estateMap.height / estateMap.width : 1;
    const dx = pinB.x - pinA.x;
    const dy = (pinB.y - pinA.y) * aspect;
    const meters = Math.round(Math.hypot(dx, dy) * estateMap.meters_per_unit);
    return {
      meters,
      walkMinutes: Math.max(1, Math.round(meters / 75)),
      driveMinutes: Math.max(1, Math.round(meters / 350)),
      source: 'Estate map',
    };
  }

  // 3. Pasted link coordinates (or mixed GPS + pasted link)
  if (hasCoordsA && hasCoordsB) {
    const meters = haversineMeters(
      clientA.latitude!,
      clientA.longitude!,
      clientB.latitude!,
      clientB.longitude!,
    );
    return {
      meters,
      walkMinutes: Math.max(1, Math.round(meters / 75)),
      driveMinutes: Math.max(1, Math.round(meters / 350)),
      source: 'Pasted link',
    };
  }

  // 4. Same street
  if (
    clientA.street_id === clientB.street_id ||
    (clientA.street && clientB.street && clientA.street.toLowerCase() === clientB.street.toLowerCase())
  ) {
    const standA = parseInt(clientA.stand_number, 10);
    const standB = parseInt(clientB.stand_number, 10);
    const meters =
      Number.isFinite(standA) && Number.isFinite(standB)
        ? Math.max(25, Math.abs(standA - standB) * 25)
        : 70;
    return {
      meters,
      walkMinutes: Math.max(1, Math.round(meters / 75)),
      driveMinutes: 1,
      source: 'Same street',
    };
  }

  // 5. Neighbouring streets
  const streetA = streets.find((s) => s.id === clientA.street_id);
  const streetB = streets.find((s) => s.id === clientB.street_id);
  if (
    streetA?.neighbours?.includes(clientB.street_id) ||
    streetB?.neighbours?.includes(clientA.street_id)
  ) {
    return {
      meters: 140,
      walkMinutes: 2,
      driveMinutes: 1,
      source: 'Neighbouring street',
    };
  }

  return {
    meters: null,
    walkMinutes: 6,
    driveMinutes: 2,
    source: 'Unknown',
  };
}

export function isClientNearby(
  clientA: Client,
  clientB: Client,
  estateMap: EstateMapConfig,
  streets: Street[],
  settings: Pick<Settings, 'nearby_distance_m'>,
): { nearby: boolean; distance: DistanceResult } {
  const distance = calculateClientDistance(clientA, clientB, estateMap, streets);
  const nearby =
    distance.source === 'Same street' ||
    (distance.meters !== null && distance.meters <= settings.nearby_distance_m);
  return { nearby, distance };
}

export function hasClientLocation(client: Client, estateMap: EstateMapConfig): boolean {
  if (client.latitude !== null && client.longitude !== null) return true;
  if (estateMap.pins.some((p) => p.client_id === client.id)) return true;
  return false;
}

export function formatNavigateUrl(client: Client): string | null {
  if (client.latitude !== null && client.longitude !== null) {
    return `https://www.google.com/maps/dir/?api=1&destination=${client.latitude},${client.longitude}`;
  }
  return null;
}

export interface RouteStop {
  job: Job;
  client: Client;
  walkMinutesToNext: number;
  driveMinutesToNext: number;
  distanceMetersToNext: number | null;
  distanceSourceToNext: DistanceSource | null;
  isFixed: boolean;
}

export interface RouteOptimisationPreview {
  beforeOrder: Job[];
  afterOrder: Job[];
  beforeWalkMin: number;
  afterWalkMin: number;
  beforeFinish: string;
  afterFinish: string;
  changed: boolean;
}

function computeTotalWalkMinutes(
  orderedJobs: Job[],
  clients: Client[],
  estateMap: EstateMapConfig,
  streets: Street[],
): number {
  let total = 0;
  for (let i = 0; i < orderedJobs.length - 1; i++) {
    const cA = clients.find((c) => c.id === orderedJobs[i].client_id);
    const cB = clients.find((c) => c.id === orderedJobs[i + 1].client_id);
    if (cA && cB) {
      total += calculateClientDistance(cA, cB, estateMap, streets).walkMinutes;
    }
  }
  return total;
}

function computeFinishTime(orderedJobs: Job[], settings: Settings): string {
  if (orderedJobs.length === 0) return '—';
  let cursor = orderedJobs[0].scheduled_start.slice(11, 16) || settings.day_start;
  orderedJobs.forEach((j, idx) => {
    const slotTime = j.scheduled_start.slice(11, 16) || cursor;
    if (idx === 0) {
      cursor = addMinutesToHHMM(
        slotTime,
        j.duration_minutes + settings.setup_minutes + settings.pack_down_minutes,
      );
    } else {
      const start = slotTime > cursor ? slotTime : cursor;
      cursor = addMinutesToHHMM(
        start,
        j.duration_minutes + settings.setup_minutes + settings.pack_down_minutes + settings.travel_buffer_minutes,
      );
    }
  });
  return cursor;
}

export function previewRouteOptimisation(
  dayJobs: Job[],
  clients: Client[],
  estateMap: EstateMapConfig,
  streets: Street[],
  settings: Settings,
): RouteOptimisationPreview {
  const active = [...dayJobs]
    .filter((j) => j.status === 'scheduled' || j.status === 'in_progress')
    .sort((a, b) => a.scheduled_start.localeCompare(b.scheduled_start));

  if (active.length <= 1) {
    const fin = computeFinishTime(active, settings);
    return {
      beforeOrder: active,
      afterOrder: active,
      beforeWalkMin: 0,
      afterWalkMin: 0,
      beforeFinish: fin,
      afterFinish: fin,
      changed: false,
    };
  }

  // Keep in_progress and standing-slot clients fixed; reorder flexible scheduled jobs by nearest neighbour
  const fixedIndices = new Set<number>();
  active.forEach((j, idx) => {
    const cl = clients.find((c) => c.id === j.client_id);
    if (j.status === 'in_progress' || (cl && cl.standing_slot !== 'none')) {
      fixedIndices.add(idx);
    }
  });

  // Nearest-neighbour pass over flexible jobs
  const flexiblePool = active.filter((_, idx) => !fixedIndices.has(idx));
  const afterOrder: (Job | null)[] = active.map((j, idx) => (fixedIndices.has(idx) ? j : null));

  let anchorClient: Client | undefined = clients.find((c) => c.id === active[0].client_id);

  for (let idx = 0; idx < afterOrder.length; idx++) {
    if (afterOrder[idx] !== null) {
      anchorClient = clients.find((c) => c.id === afterOrder[idx]!.client_id);
      continue;
    }
    if (flexiblePool.length === 0) break;
    let bestIdx = 0;
    let bestMeters = Infinity;
    flexiblePool.forEach((cand, pIdx) => {
      const candClient = clients.find((c) => c.id === cand.client_id);
      if (!anchorClient || !candClient) return;
      const d = calculateClientDistance(anchorClient, candClient, estateMap, streets);
      const scoreMeters = d.meters ?? d.walkMinutes * 75;
      if (scoreMeters < bestMeters) {
        bestMeters = scoreMeters;
        bestIdx = pIdx;
      }
    });
    const picked = flexiblePool.splice(bestIdx, 1)[0];
    afterOrder[idx] = picked;
    anchorClient = clients.find((c) => c.id === picked.client_id);
  }

  const finalAfter = afterOrder.filter((j): j is Job => Boolean(j));
  // Reassign time slots sequentially in the new order while preserving each fixed job's slot
  const reassignedAfter = finalAfter.map((job, idx) => ({
    ...job,
    scheduled_start: active[idx].scheduled_start,
  }));

  const beforeWalkMin = computeTotalWalkMinutes(active, clients, estateMap, streets);
  const afterWalkMin = computeTotalWalkMinutes(reassignedAfter, clients, estateMap, streets);
  const beforeFinish = computeFinishTime(active, settings);
  const afterFinish = computeFinishTime(reassignedAfter, settings);
  const changed = active.some((j, idx) => j.id !== reassignedAfter[idx]?.id);

  return {
    beforeOrder: active,
    afterOrder: reassignedAfter,
    beforeWalkMin,
    afterWalkMin,
    beforeFinish,
    afterFinish,
    changed,
  };
}
