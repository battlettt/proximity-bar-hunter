/**
 * Hunt Mode geofencing — the real Expo implementation.
 *
 * Not runnable on this machine (no Xcode / Android SDK). Written to be dropped into an
 * Expo app once `npx create-expo-app` has been run and a dev build exists. The web
 * prototype in ../index.html simulates this logic; this is the version that actually
 * buzzes in your pocket.
 *
 * Install:  npx expo install expo-location expo-notifications expo-task-manager
 */
import * as Location from 'expo-location';
import * as Notifications from 'expo-notifications';
import * as TaskManager from 'expo-task-manager';

/**
 * iOS monitors a maximum of 20 regions per app — a hard CoreLocation limit, not a
 * tunable. We register the 18 nearest matching venues and keep 2 in reserve: one for
 * the boundary fence, one spare so a race during re-registration can't exceed the cap.
 */
export const FENCE_LIMIT = 18;
export const FENCE_RADIUS_M = 75;   // urban GPS drifts 20–50m; tighter than this misfires
export const BOUNDARY_RADIUS_M = 1000;

const HUNT_TASK = 'pbh-hunt-geofence';
const BOUNDARY_ID = '__boundary__';

export type Venue = {
  id: string; name: string; lat: number; lng: number;
  priceMinor: number | null; skuName: string;
};

type HuntState = { venues: Venue[]; centre: { lat: number; lng: number } | null };
const state: HuntState = { venues: [], centre: null };

const money = (minor: number) => '£' + (minor / 100).toFixed(2);

/**
 * Haversine — same maths as PostGIS ST_Distance(geography). Kept local so the
 * boundary check works with no network.
 */
export function haversine(
  a: { lat: number; lng: number },
  b: { lat: number; lng: number }
): number {
  const R = 6371000, r = Math.PI / 180;
  const dLat = (b.lat - a.lat) * r, dLng = (b.lng - a.lng) * r;
  const s =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(s));
}

/**
 * Permissions. Foreground first, then background — asking for background cold gets
 * refused far more often. Hunt Mode exists partly so this ask lands immediately after
 * the user pressed a button meaning "watch for bars near me", which is the only
 * framing that reliably gets a yes (and the only one App Review accepts).
 */
export async function requestPermissions(): Promise<boolean> {
  const fg = await Location.requestForegroundPermissionsAsync();
  if (fg.status !== 'granted') return false;
  const bg = await Location.requestBackgroundPermissionsAsync();
  return bg.status === 'granted';
}

/** Register the nearest venues plus the boundary fence that triggers re-registration. */
export async function startHunt(
  origin: { lat: number; lng: number },
  candidates: Venue[]
): Promise<number> {
  const nearest = candidates
    .map(v => ({ v, d: haversine(origin, v) }))
    .sort((a, b) => a.d - b.d)
    .slice(0, FENCE_LIMIT)
    .map(x => x.v);

  state.venues = nearest;
  state.centre = origin;

  const regions: Location.LocationRegion[] = nearest.map(v => ({
    identifier: v.id,
    latitude: v.lat,
    longitude: v.lng,
    radius: FENCE_RADIUS_M,
    notifyOnEnter: true,
    notifyOnExit: false,
  }));

  // The boundary fence is the whole trick: it lets the app sleep completely while the
  // user stays put, and wakes it exactly once when they've walked far enough that the
  // nearest-18 set is stale. One wake-up per kilometre instead of continuous polling.
  regions.push({
    identifier: BOUNDARY_ID,
    latitude: origin.lat,
    longitude: origin.lng,
    radius: BOUNDARY_RADIUS_M,
    notifyOnEnter: false,
    notifyOnExit: true,
  });

  await Location.startGeofencingAsync(HUNT_TASK, regions);
  return nearest.length;
}

export async function stopHunt(): Promise<void> {
  if (await TaskManager.isTaskRegisteredAsync(HUNT_TASK)) {
    await Location.stopGeofencingAsync(HUNT_TASK);
  }
  state.venues = [];
  state.centre = null;
}

/**
 * Supplied by the app: given a position, return candidate venues matching the user's
 * current filters. Backed by the ST_DWithin query in Technical Architecture.
 */
let fetchCandidates: (p: { lat: number; lng: number }) => Promise<Venue[]> = async () => [];
export function setCandidateSource(fn: typeof fetchCandidates) { fetchCandidates = fn; }

TaskManager.defineTask(HUNT_TASK, async ({ data, error }: any) => {
  if (error) return;
  const { eventType, region } = data as {
    eventType: Location.GeofencingEventType;
    region: Location.LocationRegion;
  };

  // Left the boundary — re-query and re-register around the new position.
  if (region.identifier === BOUNDARY_ID) {
    if (eventType !== Location.GeofencingEventType.Exit) return;
    const pos = await Location.getCurrentPositionAsync({
      accuracy: Location.Accuracy.Balanced,
    });
    const here = { lat: pos.coords.latitude, lng: pos.coords.longitude };
    const fresh = await fetchCandidates(here);
    await Location.stopGeofencingAsync(HUNT_TASK);
    await startHunt(here, fresh);
    return;
  }

  if (eventType !== Location.GeofencingEventType.Enter) return;

  const venue = state.venues.find(v => v.id === region.identifier);
  if (!venue || venue.priceMinor == null) return;

  // The price IS the notification. "There's a bar near you" is worthless — the user
  // can see that. Anything that doesn't lead with the number isn't worth a buzz.
  const cheapest = state.venues
    .filter(v => v.priceMinor != null)
    .every(v => (v.priceMinor as number) >= (venue.priceMinor as number));

  await Notifications.scheduleNotificationAsync({
    content: {
      title: `${venue.name} — ${money(venue.priceMinor)}`,
      body: cheapest
        ? `${venue.skuName} · cheapest nearby`
        : `${venue.skuName} · a few steps away`,
      data: { venueId: venue.id },
    },
    trigger: null,
  });
});
