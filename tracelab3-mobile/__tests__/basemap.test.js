function readConfiguration(value) {
  const original = process.env.EXPO_PUBLIC_MANAGED_MAP_STYLE;
  if (value === undefined) delete process.env.EXPO_PUBLIC_MANAGED_MAP_STYLE;
  else process.env.EXPO_PUBLIC_MANAGED_MAP_STYLE = value;
  try {
    let result;
    jest.isolateModules(() => { result = require('@/utils/basemap'); });
    return result;
  } finally {
    if (original === undefined) delete process.env.EXPO_PUBLIC_MANAGED_MAP_STYLE;
    else process.env.EXPO_PUBLIC_MANAGED_MAP_STYLE = original;
  }
}

test.each([
  undefined,
  'https://tiles.OpenFreeMap.org./styles/liberty',
  'https://api.mapbox.com/styles/v1/example',
  'http://maps.example.org/styles/field',
  'https://person:secret@maps.example.org/styles/field',
])('uses public online-only maps for an absent or unsupported offline source (%s)', value => {
  expect(readConfiguration(value)).toMatchObject({
    mapStyle: 'https://tiles.openfreemap.org/styles/liberty',
    offlineDownloadsEnabled: false,
  });
});

test('allows an explicitly configured managed HTTPS style', () => {
  expect(readConfiguration('https://maps.example.org/styles/field')).toMatchObject({
    mapStyle: 'https://maps.example.org/styles/field',
    offlineDownloadsEnabled: true,
  });
});

test('rejects copied styles with public tiles or fonts, and external TileJSON', () => {
  const url = 'https://maps.example.org/styles/field';
  const { hasManagedResources } = readConfiguration(url);
  const managed = {
    version: 8,
    glyphs: 'https://maps.example.org/fonts/{fontstack}/{range}.pbf',
    sources: { base: { type: 'vector', tiles: ['https://maps.example.org/tiles/{z}/{x}/{y}.pbf'] } },
  };
  expect(hasManagedResources(managed, url)).toBe(true);
  expect(hasManagedResources({ ...managed, glyphs: 'https://tiles.openfreemap.org/fonts/{range}.pbf' }, url))
    .toBe(false);
  expect(hasManagedResources({ ...managed, sources: { base: { type: 'vector', tiles: ['https://tiles.openfreemap.org/tiles/{z}.pbf'] } } }, url))
    .toBe(false);
  expect(hasManagedResources({ ...managed, sources: { base: { url: 'https://maps.example.org/tilejson' } } }, url))
    .toBe(false);
});
