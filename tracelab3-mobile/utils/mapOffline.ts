import { OfflineManager } from '@maplibre/maplibre-react-native';
import { hasManagedResources, mapStyle, offlineDownloadsEnabled } from './basemap';

export async function verifyManagedStyle() {
  if (!offlineDownloadsEnabled) throw new Error('Offline map source is not configured');
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10000);
  try {
    const response = await fetch(mapStyle, { signal: controller.signal });
    if (!response.ok || (response.url && new URL(response.url).origin !== new URL(mapStyle).origin) ||
        !hasManagedResources(await response.json(), mapStyle)) {
      throw new Error('Offline style must serve its map resources from the configured origin');
    }
  } finally {
    clearTimeout(timer);
  }
}

export async function getManagedPacks() {
  if (!offlineDownloadsEnabled) return [];
  const packs = (await OfflineManager.getPacks())
    .filter(pack => pack.metadata.style === mapStyle);
  return Promise.all(packs.map(async pack => ({
    pack,
    name: String(pack.metadata.name ?? ''),
    status: await pack.status(),
  })));
}
