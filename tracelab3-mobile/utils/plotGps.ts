import type { LocationObject } from 'expo-location';

export const PLOT_GPS_MAX_AGE_MS = 15_000;
export const PLOT_GPS_MAX_ACCURACY_METERS = 10;

export function canCapturePlotPoint(location: LocationObject | null, now = Date.now()): boolean {
  if (!location) return false;
  const { accuracy, latitude, longitude } = location.coords;
  const age = now - location.timestamp;
  return Number.isFinite(latitude) && Math.abs(latitude) <= 90 &&
    Number.isFinite(longitude) && Math.abs(longitude) <= 180 &&
    accuracy != null && accuracy >= 0 && accuracy <= PLOT_GPS_MAX_ACCURACY_METERS &&
    age >= 0 && age <= PLOT_GPS_MAX_AGE_MS;
}
