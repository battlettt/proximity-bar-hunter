/**
 * Real Expo background-geofencing service for Proximity Bar Hunter.
 *
 * Bridges expo-location, expo-notifications, and expo-task-manager with the
 * shared 18+1 CoreLocation budget planner in ./core/engine.
 */
import * as Location from 'expo-location';
import * as Notifications from 'expo-notifications';
import * as TaskManager from 'expo-task-manager';

import {
  BOUNDARY_ID,
  BOUNDARY_RADIUS_M,
  CORELOCATION_MAX_REGIONS,
  FENCE_LIMIT,
  FENCE_RADIUS_M,
  haversineMeters,
} from './core/engine';
import type {
  AlertPayload,
  Coordinates,
  GeofenceCandidate,
  GeofencePlan,
  GeofenceRegionSpec,
} from './core/engine';
import {
  HUNT_TASK,
  createGeofencingController,
} from './core/geofencingController';
import type {
  CandidateSource,
  GeofencingAdapter,
  HuntSnapshot,
} from './core/geofencingController';

export {
  BOUNDARY_ID,
  BOUNDARY_RADIUS_M,
  CORELOCATION_MAX_REGIONS,
  FENCE_LIMIT,
  FENCE_RADIUS_M,
  HUNT_TASK,
  haversineMeters,
};
export type {
  AlertPayload,
  CandidateSource,
  Coordinates,
  GeofenceCandidate,
  GeofencePlan,
  GeofenceRegionSpec,
  HuntSnapshot,
};

const expoAdapter: GeofencingAdapter = {
  async requestForegroundPermission(): Promise<boolean> {
    const fg = await Location.requestForegroundPermissionsAsync();
    return fg.status === 'granted';
  },
  async requestBackgroundPermission(): Promise<boolean> {
    const bg = await Location.requestBackgroundPermissionsAsync();
    return bg.status === 'granted';
  },
  async startGeofencing(taskName: string, regions: GeofenceRegionSpec[]): Promise<void> {
    await Location.startGeofencingAsync(taskName, regions);
  },
  async stopGeofencing(taskName: string): Promise<void> {
    await Location.stopGeofencingAsync(taskName);
  },
  async isTaskRegistered(taskName: string): Promise<boolean> {
    return TaskManager.isTaskRegisteredAsync(taskName);
  },
  async getCurrentPosition(): Promise<Coordinates> {
    const pos = await Location.getCurrentPositionAsync({
      accuracy: Location.Accuracy.Balanced,
    });
    return {
      lat: pos.coords.latitude,
      lng: pos.coords.longitude,
    };
  },
  async scheduleNotification(payload: AlertPayload): Promise<void> {
    await Notifications.scheduleNotificationAsync({
      content: {
        title: payload.title,
        body: payload.body,
        data: payload.data,
      },
      trigger: null,
    });
  },
};

const controller = createGeofencingController(expoAdapter);

export const requestPermissions = controller.requestPermissions;
export const startHunt = controller.startHunt;
export const stopHunt = controller.stopHunt;
export const setCandidateSource = controller.setCandidateSource;
export const handleGeofenceEvent = controller.handleGeofenceEvent;
export const getHuntSnapshot = controller.getSnapshot;

type GeofencingTaskPayload = {
  eventType: Location.GeofencingEventType;
  region: Location.LocationRegion;
};

TaskManager.defineTask(HUNT_TASK, async ({ data, error }) => {
  if (error || !data) return;
  const payload = data as GeofencingTaskPayload;
  if (!payload.region?.identifier) return;

  const eventKind =
    payload.eventType === Location.GeofencingEventType.Exit
      ? 'exit'
      : payload.eventType === Location.GeofencingEventType.Enter
        ? 'enter'
        : null;

  if (!eventKind) return;
  await controller.handleGeofenceEvent(eventKind, payload.region.identifier);
});
