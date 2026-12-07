import React from 'react';
import renderer, { act } from 'react-test-renderer';

import { getManagedPacks } from '@/utils/mapOffline';
import { useOfflineMapStatus } from '@/hooks/useOfflineMapStatus';

const mockFocusCallbacks = [];
let mockOfflineDownloadsEnabled = true;

jest.mock('expo-router', () => ({
  useFocusEffect: (callback) => {
    mockFocusCallbacks.push(callback);
  },
}));

jest.mock('@/utils/mapOffline', () => ({ getManagedPacks: jest.fn() }));
jest.mock('@/utils/basemap', () => ({
  get offlineDownloadsEnabled() { return mockOfflineDownloadsEnabled; },
}));

global.IS_REACT_ACT_ENVIRONMENT = true;
beforeEach(() => {
  jest.clearAllMocks();
  mockOfflineDownloadsEnabled = true;
  mockFocusCallbacks.length = 0;
});

const statuses = [];
function Host() {
  statuses.push(useOfflineMapStatus());
  return null;
}

function latestStatus() {
  return statuses[statuses.length - 1];
}

async function renderHost() {
  let tree;
  await act(async () => {
    tree = renderer.create(<Host />);
  });
  return tree;
}

async function focus() {
  await act(async () => {
    mockFocusCallbacks[mockFocusCallbacks.length - 1]();
  });
}

test('does not claim that no map exists before the first check', async () => {
  getManagedPacks.mockResolvedValue([]);
  await renderHost();
  expect(latestStatus()).toBe('unknown');
});

test('classifies the packs read on focus', async () => {
  getManagedPacks.mockResolvedValue([
    { status: { state: 'active' } },
  ]);
  await renderHost();
  await focus();
  expect(latestStatus()).toBe('downloading');
});

test('re-reads the packs when the screen regains focus', async () => {
  getManagedPacks.mockResolvedValue([]);
  await renderHost();
  await focus();
  expect(latestStatus()).toBe('none');

  getManagedPacks.mockResolvedValue([
    { status: { state: 'complete' } },
  ]);
  await focus();
  expect(latestStatus()).toBe('ready');
});

test('keeps the previous status when the query fails', async () => {
  getManagedPacks.mockResolvedValue([]);
  await renderHost();
  await focus();
  expect(latestStatus()).toBe('none');

  getManagedPacks.mockRejectedValue(new Error('offline'));
  await focus();
  expect(latestStatus()).toBe('none');
});

test('ignores a response that arrives after the screen lost focus', async () => {
  getManagedPacks.mockResolvedValue([]);
  await renderHost();
  await focus();
  expect(latestStatus()).toBe('none');

  let resolvePacks;
  getManagedPacks.mockReturnValue(
    new Promise((resolve) => {
      resolvePacks = resolve;
    })
  );

  let cleanup;
  await act(async () => {
    cleanup = mockFocusCallbacks[mockFocusCallbacks.length - 1]();
  });
  await act(async () => {
    cleanup();
    resolvePacks([{ status: { state: 'complete' } }]);
  });

  expect(latestStatus()).toBe('none');
});

test('does not query offline packs for the public basemap', async () => {
  mockOfflineDownloadsEnabled = false;
  await renderHost();
  await focus();
  expect(latestStatus()).toBe('unknown');
  expect(getManagedPacks).not.toHaveBeenCalled();
});
