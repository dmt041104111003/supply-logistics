const PUBLIC_MAP_STYLE = 'https://tiles.openfreemap.org/styles/liberty';

// The native bulk downloader does not enforce the public service's download
// limits. Only enable it with a separately managed, offline-capable style.
const managedStyle = process.env.EXPO_PUBLIC_MANAGED_MAP_STYLE?.trim();

function validateManagedStyle(value?: string): string | undefined {
  if (!value) return;
  try {
    const url = new URL(value);
    const host = url.hostname.toLowerCase().replace(/\.$/, '');
    if (url.protocol === 'https:' && !url.username && !url.password &&
        !url.search && !url.hash && url.pathname !== '/' &&
        host && host !== 'openfreemap.org' && !host.endsWith('.openfreemap.org') &&
        host !== 'mapbox.com' && !host.endsWith('.mapbox.com')) {
      return url.href;
    }
  } catch {
    // Invalid deployment config falls back to the public online map.
  }
}

const validManagedStyle = validateManagedStyle(managedStyle);
export const mapStyle = validManagedStyle ?? PUBLIC_MAP_STYLE;
export const offlineDownloadsEnabled = !!validManagedStyle;

/** Offline styles must not delegate resource downloads to the public service. */
export function hasManagedResources(style: unknown, styleUrl: string): boolean {
  if (!style || typeof style !== 'object') return false;
  const document = style as {
    version?: number;
    imports?: unknown;
    glyphs?: unknown;
    sprite?: unknown;
    sources?: Record<string, { type?: string; url?: unknown; tiles?: unknown; data?: unknown }>;
  };
  if (document.version !== 8 || document.imports || !document.sources ||
      typeof document.sources !== 'object') return false;
  const origin = new URL(styleUrl).origin;
  const onOrigin = (value: unknown) => {
    if (typeof value !== 'string') return false;
    try {
      const url = new URL(value);
      return url.origin === origin && !url.username && !url.password;
    } catch {
      return false;
    }
  };
  if (document.glyphs !== undefined && !onOrigin(document.glyphs)) return false;
  const sprite = document.sprite;
  if (sprite !== undefined && !(Array.isArray(sprite)
    ? sprite.every(entry => onOrigin(entry?.url))
    : onOrigin(sprite))) return false;
  return Object.values(document.sources).every(source => {
    // A TileJSON URL can declare additional arbitrary hosts; use inline tiles.
    if (!source || source.url !== undefined) return false;
    if (source.type === 'geojson') {
      return typeof source.data === 'string' ? onOrigin(source.data) : !!source.data;
    }
    return ['vector', 'raster', 'raster-dem'].includes(source.type ?? '') &&
      Array.isArray(source.tiles) && source.tiles.length > 0 && source.tiles.every(onOrigin);
  });
}
