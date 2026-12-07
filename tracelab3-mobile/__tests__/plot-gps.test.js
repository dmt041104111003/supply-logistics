import { canCapturePlotPoint } from '@/utils/plotGps';

const now = 100_000;
const location = (timestamp, accuracy, latitude = 10, longitude = 106) => ({
  timestamp,
  coords: { accuracy, latitude, longitude },
});

test('allows a fresh GPS point with an accuracy of 10 metres', () => {
  expect(canCapturePlotPoint(location(now - 1000, 10), now)).toBe(true);
});

test.each([
  null,
  location(now - 15_001, 2),
  location(now + 10, 2),
  location(now, 11),
  location(now, null),
  location(now, 3, 91),
  location(now, 3, 10, -181),
])('rejects stale, inaccurate or invalid GPS positions (%j)', (point) => {
  expect(canCapturePlotPoint(point, now)).toBe(false);
});
