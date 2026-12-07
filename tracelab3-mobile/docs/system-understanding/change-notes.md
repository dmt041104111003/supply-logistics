# Change notes

## Fixed backend for mobile

- The login form no longer exposes backend discovery, selection or the
  default address. The application uses `EXPO_PUBLIC_API_URI`.
- Cached sessions bound to a different backend are cleared before restoring
  or starting a session. Offline files are kept and not reassigned to a new
  server. Signing in on the fixed backend is required after such an upgrade.

## Vietnamese-only mobile interface

- Mobile uses a fixed Vietnamese catalog; login and settings no longer
  offer a language selector. Server locale, API enum values and stored
  records are unchanged.
- Back navigation, date picker labels, sample crop and the guest profile
  label are translated. Map labels and server-provided names may retain
  their original language.
- Checkbox values are independent of translated text so switching the
  custom address field does not change validation behavior.
- Plot save errors now show a message and rejected API responses do not
  update the displayed plot list.
- The prior Realm queue remains in place; when no operation is ahead of a
  caller, opening the file starts immediately and still checks the session
  again before accessing records.

## Street basemap without Mapbox

- The Angular plot map and native mobile plot map now use MapLibre and
  OpenFreeMap for online display, not the Mapbox satellite service.
- Existing GeoJSON overlays, coordinate payloads and Realm records are not
  migrated. Old Mapbox offline packs are not treated as MapLibre packs.
- Native bulk downloads are unavailable with the public style. An operator
  may supply an authorized, managed HTTPS style through
  `EXPO_PUBLIC_MANAGED_MAP_STYLE`. Status and downloads are scoped to that
  style; do not point any of its sources at the public OpenFreeMap service.
- Release checks: verify tiles and attribution on Angular and on a rebuilt
  Android/iOS app; draw and edit a plot, then confirm its coordinate payload.
  If deploying a managed style, download a test region and verify its coverage
  in airplane mode before field rollout.
