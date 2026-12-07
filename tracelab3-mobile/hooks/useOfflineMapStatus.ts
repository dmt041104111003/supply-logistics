import { useCallback, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { getManagedPacks } from '@/utils/mapOffline';
import { offlineDownloadsEnabled } from '@/utils/basemap';

import {
  classifyOfflinePacks,
  type OfflineMapStatus,
} from '@/utils/offlineMaps';

/**
 * Reads offline packs for the configured managed source on focus.
 *
 * The last known status is kept while a new query runs and when the query
 * fails, so the notice neither flickers nor claims that no map exists just
 * because the SDK could not answer. Responses that arrive after the screen
 * loses focus are ignored.
 */
export function useOfflineMapStatus(): OfflineMapStatus {
  const [status, setStatus] = useState<OfflineMapStatus>('unknown');

  useFocusEffect(
    useCallback(() => {
      if (!offlineDownloadsEnabled) return;
      let active = true;

      getManagedPacks()
        .then((packs) => {
          if (!active) return;
          setStatus(classifyOfflinePacks(packs.map(({ status }) => status)));
        })
        .catch((error) => {
          if (!active) return;
          // Keep the previous status: a failed check must not report that no
          // map is available.
          console.error('Error fetching offline packs:', error);
        });

      return () => {
        active = false;
      };
    }, [])
  );

  return status;
}
