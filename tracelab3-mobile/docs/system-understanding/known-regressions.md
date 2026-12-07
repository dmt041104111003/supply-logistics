# Known regressions and operational failures

## Mapbox-based builds: satellite tiles return HTTP 429 on Android

Last verified: 2026-12-07. Scope: map rendering; type: external rate limiting.

- **Observed:** Native INATrace logcat reports `OnMapLoadError: Tile` with
  source `mapbox://mapbox.satellite`, followed by the `RNMBXMapView` error.
  The error does not prevent INATrace from starting. This confirms tile
  throttling, not why the request rate was reached.
- **Reproduce:** Open a native map that uses the satellite style and check the
  Android log for the source and status above. A healthy check is that imagery
  renders while panning and zooming and no new 429 errors occur. Do not log
  access tokens or full request URLs.
- **Affected dependency:** In Mapbox-based builds, `components/plots/MapView.tsx` and
  `app/(app)/map-download.tsx` use the satellite style. The download screen
  also uses that style for its offline packs.
- **Recovery:** Check the Mapbox runtime account and traffic for the affected
  endpoint; the SDK download token does not control runtime tile requests.
  Do not treat filtering LogBox or switching to another token to bypass a
  limit as a resolution. If replacing the tile source, verify polygon editing
  and rendering a freshly downloaded area with network disabled, in addition
  to the online map. An OpenStreetMap vector basemap is not satellite imagery.
- **Replacement:** The MapLibre/OpenFreeMap migration removes this endpoint
  from the default native configuration. This requires an updated native APK;
  rebuilding the JavaScript alone does not replace the old SDK.

## Windows debug builds: Ninja object paths exceed 260 characters

- **Observed:** `:app:buildCMakeDebug[arm64-v8a]` fails with
  `Filename longer than 260 characters` in the gesture-handler codegen target,
  before an APK is available. ADB can still show a connected device.
- **Local recovery for this workspace:** In generated `android/app/build.gradle`,
  set `arguments "-DCMAKE_OBJECT_PATH_MAX=245"` under
  `android.defaultConfig.externalNativeBuild.cmake`. Configure the arm64 build
  and check the absolute object paths in its `build.ninja` before assembling.
  This reduced the longest generated path to 243 characters here. The value
  `180` was too low for the existing target directory names and did not fix
  the failure. Expo clean prebuild can regenerate this local setting.
- **Verified:** The arm64 debug APK built successfully and was installed as an
  update with `adb install -r`. INATrace rendered Home after reloading against
  a healthy development Metro instance. A connected ADB device and an open
   Android activity alone do not prove that the JavaScript app started.

## BlueStacks: guest Sync data opened the API address in Chrome

- **Observed:** The guest action used the current API base URL as a browser
  link. In BlueStacks, `localhost:8080` refers to the Android device unless
  that port is forwarded to the host. Even with forwarding, the Java API
  root is not the Angular web application.
- **Behavior:** The guest or signed-out action now opens the native sign-in
  screen. Pending offline records are read only after authentication, not
  merely because a previously stored user object has hydrated.
- **Local transport:** On the connected Android device, forward the backend
  with `adb reverse tcp:8080 tcp:8080` when using `http://localhost:8080`
  as the API URL. The Metro reverse mapping is separate.

## Guest Farmer: nested vertical list warning

- **Trigger:** Open the Guest Farmer screen in the Android debug app.
  `FarmerInformationGuest` used to put the plot `FlatList` inside a vertical
  `ScrollView`, producing `VirtualizedLists should never be nested`.
- **Fix:** The plot list is the only screen-level scrolling container.
  Guest actions and farmer details are rendered in `ListHeaderComponent`.
- **Verified:** The guest list regression test passed; BlueStacks showed
  Guest Farmer, Add new plot, Edit, and List/Map controls with no nested-list
  warning in the current Android process.

## Mobile plot map: loading spinner waits for GPS

- **Trigger:** Open Guest Farmer → Map view while the GPS watcher has not
  reported a position. The old screen mounted the map only when a position
  existed; its own load event therefore could not dismiss the spinner.
- **Fix:** Mount the basemap independently of location permission and GPS.
  Place controls over the map instead of competing with it for layout space,
  and distinguish a basemap load error from waiting for a tile.
- **Verified:** Regression test covers denied permission and the style error
  and recovery callbacks. BlueStacks displayed actual OpenFreeMap streets
  and labels in Guest Farmer → Map view.

## Android debug: warning banner overlaps Save plot

- **Observed:** The DevTools warning banner overlapped the Save plot action
  on BlueStacks. The action was enabled, but the banner intercepted taps
  and attempted to open DevTools.
- **Fix:** Place Save plot immediately after the form in scrollable content
  rather than pinning it to the screen bottom. This does not hide warnings
  or change validation. Reload only after preserving any unsaved draft.

## Concurrent offline reads: Cannot access realm that has been closed

- **Observed:** Guest plot list could fail with `Failed to load plots` and
  `Cannot access realm that has been closed`. Two overlapping operations on
  the same file can share a native handle; the first close invalidates it for
  the other operation.
- **Fix:** `realm/localRealmFile.ts` gives each file a queue slot until its
  operation closes the handle. Account/session checks also run after queueing.
  Legacy recovery uses the same queue. This does not change the file names,
  schemas or stored records.
- **Regression:** `__tests__/realm-lifecycle.test.js` reproduces the overlap
  with a shared handle and checks that a failed open unblocks the next
  operation and an expired session does not open its file.

## Plot capture: a cached location is not a GPS measurement

- The plot screen assigned a last-known position to the same state as live
  GPS updates. A cached position with a small reported accuracy could be
  captured before a live fix arrived, even if it was from a different place.
- A recent cached position is now only used for camera navigation; capture
  requires a live watcher position no more than 15 seconds old, with valid
  coordinates and accuracy of 10 m or better. Emulator locations are not
  evidence of real field accuracy.
