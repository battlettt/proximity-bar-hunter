/**
 * Runtime-agnostic Hunt Mode geofencing controller.
 *
 * Encapsulates the 18+1 CoreLocation region lifecycle so Expo's native layer
 * (mobile/src/geofencing.ts) and automated tests execute the exact same logic.
 */
import {
  BOUNDARY_ID,
  BOUNDARY_RADIUS_M,
  FENCE_LIMIT,
  FENCE_RADIUS_M,
  buildAlertPayload,
  computeAreaStats,
  planGeofenceRegions,
} from './engine.ts';
import type {
  AlertPayload,
  Coordinates,
  FenceBudgetStatus,
  GeofenceCandidate,
  GeofencePlan,
  GeofenceRegionSpec,
} from './engine.ts';

export const HUNT_TASK = 'pbh-hunt-geofence';

export type GeofenceEventKind = 'enter' | 'exit';

export type GeofencingAdapter = {
  requestForegroundPermission: () => Promise<boolean>;
  requestBackgroundPermission: () => Promise<boolean>;
  startGeofencing: (taskName: string, regions: GeofenceRegionSpec[]) => Promise<void>;
  stopGeofencing: (taskName: string) => Promise<void>;
  isTaskRegistered: (taskName: string) => Promise<boolean>;
  getCurrentPosition: () => Promise<Coordinates>;
  scheduleNotification: (payload: AlertPayload) => Promise<void>;
};

export type CandidateSource = (origin: Coordinates) => Promise<GeofenceCandidate[]>;

export type HuntSnapshot = {
  active: boolean;
  centre: Coordinates | null;
  armedVenues: Array<GeofenceCandidate & { distanceM: number }>;
  budget: FenceBudgetStatus;
  lastAlert: AlertPayload | null;
  rearmCount: number;
};

export function createGeofencingController(adapter: GeofencingAdapter) {
  let active = false;
  let centre: Coordinates | null = null;
  let armedVenues: Array<GeofenceCandidate & { distanceM: number }> = [];
  let lastBudget: FenceBudgetStatus = {
    armedVenues: 0,
    boundaryFences: 0,
    totalRegistered: 0,
    maxRegions: 20,
    reserveSlots: 20,
    droppedByCap: 0,
    fenceRadiusM: FENCE_RADIUS_M,
    boundaryRadiusM: BOUNDARY_RADIUS_M,
  };
  let lastAlert: AlertPayload | null = null;
  let rearmCount = 0;
  let activeCapMinor: number | null = null;
  let fetchCandidates: CandidateSource = async () => [];

  function setCandidateSource(fn: CandidateSource): void {
    fetchCandidates = fn;
  }

  async function requestPermissions(): Promise<boolean> {
    const fgGranted = await adapter.requestForegroundPermission();
    if (!fgGranted) return false;
    return adapter.requestBackgroundPermission();
  }

  async function startHunt(
    origin: Coordinates,
    candidates: readonly GeofenceCandidate[],
    options?: { capMinor?: number | null; requirePrice?: boolean; fenceLimit?: number }
  ): Promise<GeofencePlan> {
    activeCapMinor = options?.capMinor ?? null;
    const plan = planGeofenceRegions(origin, candidates, {
      capMinor: activeCapMinor,
      requirePrice: options?.requirePrice ?? true,
      fenceLimit: options?.fenceLimit ?? FENCE_LIMIT,
      fenceRadiusM: FENCE_RADIUS_M,
      boundaryRadiusM: BOUNDARY_RADIUS_M,
    });

    armedVenues = plan.armedVenues;
    centre = origin;
    lastBudget = plan.budget;
    active = true;

    await adapter.startGeofencing(HUNT_TASK, plan.allRegions);
    return plan;
  }

  async function stopHunt(): Promise<void> {
    if (await adapter.isTaskRegistered(HUNT_TASK)) {
      await adapter.stopGeofencing(HUNT_TASK);
    }
    active = false;
    centre = null;
    armedVenues = [];
    lastBudget = {
      armedVenues: 0,
      boundaryFences: 0,
      totalRegistered: 0,
      maxRegions: 20,
      reserveSlots: 20,
      droppedByCap: 0,
      fenceRadiusM: FENCE_RADIUS_M,
      boundaryRadiusM: BOUNDARY_RADIUS_M,
    };
  }

  async function handleGeofenceEvent(
    eventKind: GeofenceEventKind,
    regionIdentifier: string
  ): Promise<{ action: 'rearmed' | 'alerted' | 'ignored'; alert?: AlertPayload; plan?: GeofencePlan }> {
    // Exited the 1 km boundary fence: wake up once, re-query, and re-arm around new centre.
    if (regionIdentifier === BOUNDARY_ID) {
      if (eventKind !== 'exit') return { action: 'ignored' };
      const here = await adapter.getCurrentPosition();
      const fresh = await fetchCandidates(here);
      if (await adapter.isTaskRegistered(HUNT_TASK)) {
        await adapter.stopGeofencing(HUNT_TASK);
      }
      const plan = await startHunt(here, fresh, { capMinor: activeCapMinor, requirePrice: true });
      rearmCount += 1;
      return { action: 'rearmed', plan };
    }

    if (eventKind !== 'enter') return { action: 'ignored' };

    const venue = armedVenues.find((v) => v.id === regionIdentifier);
    if (!venue || venue.priceMinor == null) return { action: 'ignored' };

    const areaStats = computeAreaStats(
      armedVenues
        .map((v) => v.priceMinor)
        .filter((p): p is number => p != null)
    );
    const payload = buildAlertPayload(venue, armedVenues, areaStats.medianMinor);
    if (!payload) return { action: 'ignored' };

    lastAlert = payload;
    await adapter.scheduleNotification(payload);
    return { action: 'alerted', alert: payload };
  }

  function getSnapshot(): HuntSnapshot {
    return {
      active,
      centre,
      armedVenues: [...armedVenues],
      budget: { ...lastBudget },
      lastAlert,
      rearmCount,
    };
  }

  return {
    requestPermissions,
    startHunt,
    stopHunt,
    setCandidateSource,
    handleGeofenceEvent,
    getSnapshot,
  };
}
