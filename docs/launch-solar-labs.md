# Launch Lab and Solar System Lab

Both labs are available in the application sidebar, beside Meteor Lab.

## Run locally

Use `npm run dev` or `npm run build` followed by `npm run preview`.
Both Vite servers install `/api/ephemeris/:planet?epoch=<UTC ISO hour>` for
orbit outlines and `/api/ephemeris-history/:planet?epoch=<UTC ISO hour>` for
the past 24 hours. No API key is needed. A static-only upload of `dist/` does **not**
include that endpoint; deployment needs an equivalent server route using
`server/ephemeris.ts`. No deployment is part of this change.

## Launch model

`src/launch-physics.ts` shares Earth's constants and orbital-element functions
with Meteor Lab. It supplies an instantaneous initial velocity at the selected
altitude, then integrates gravity and optional drag with adaptive RK4. Elevation
is measured above local horizontal. The surface is not silently moved above the
atmosphere. Impact and apogee events are resolved within a time step.

Rocket-only insertion applies a separately reported idealized circularizing
impulse at the first apogee at least 120 km above Earth. There is no continuous
engine, fuel, guidance or staging simulation. Cannonballs/custom objects coast.
Two complete revolutions with a clear perigee are required for the orbit label.
Finite observation windows are labeled unresolved. See the in-app model notes
for all assumptions and NASA references.

## Solar-system data

- NASA/JPL Horizons returns the actual ephemeris vectors; the app does not
  propagate or integrate planet positions locally.
- Planet centers: 199, 299, 399, 499, 599, 699, 799, 899. Center: Sun (500@10).
  Geometric states, J2000 ecliptic, UTC time, AU and AU/day.
- The first orbit-guide sample is midnight UTC on the window-end date. An additional 180 samples span
  approximately one nominal orbital period for that planet. Every orbit trace
  therefore has a different end date; it is not a simultaneous time sequence
  shared across all planets. Nominal periods only set API sampling windows.
- The lazy-loaded Three.js WebGL scene uses full XYZ coordinates for markers
  and orbit paths. Mouse drag orbits the camera, wheel zooms, right-drag pans;
  keyboard arrows rotate, +/- zoom, Home resets. Top/side/3D presets are provided.
  Camera state survives playback, selection, scale and data changes.
- Position XYZ, velocity VX/VY/VZ, ecliptic longitude/latitude and instantaneous
  angular-momentum-plane inclination are available in the side panel.
- Linear distance is proportional. Log distance uses
  `log10(1 + radius3D / 0.1 AU)` and scales XYZ equally, preserving direction
  and inclination at 1× height. Markers, paths and reference rings use the same
  transform. Optional 5×/20× Z exaggeration is visibly labeled and affects only
  rendering. Planet sizes and Saturn's decorative ring orientation are schematic.
- The backend serializes JPL requests across clients, deduplicates requests,
  caches responses in `.cache/solar-system/`, and backs off after errors.
- The verified endpoint currently returns API signature **1.2**, although the
  documentation describes **1.3**. Both versions use the checked CSV schema;
  unknown versions, malformed tables and mismatched epochs are rejected.
- A history window contains 25 inclusive hourly samples per planet, spanning
  the 24 hours before the selected UTC hour. `TLIST` requests only absent or
  expired hours, including non-contiguous gaps, in one upstream request per
  planet. Up to 1,000 hourly samples per planet persist under
  `.cache/solar-system/hourly/`; entries expire after 30 days. Updates are atomic
  and serialized per planet; identical simultaneous client requests deduplicate.
- Full-orbit guides are fetched once per UTC date. Refreshing within that date
  reuses the guides and fills only missing history hours.
- The UI replaces data only when all eight orbit guides and history windows
  are complete. Errors retain the previous complete dataset with its timestamp,
  or show no planet positions when none has loaded. Local-storage cache data is
  validated for complete hourly coverage before use.
- Play/pause, reverse, loop, speed selection, single-hour stepping and scrubbing
  operate entirely on the loaded history. Default playback is 24h in 20 seconds.
  Linear display interpolation uses adjacent hourly XYZ/velocity samples and is
  explicitly labeled; cached samples are never modified or treated as new API
  data. No local orbital propagation runs. Camera, scale and playback changes
  make no API calls. Vite ignores cache writes to avoid interrupting the UI.
- Date selection covers 2000–2035 and rounds to UTC hours. “Now” requests the
  current UTC hour. There is no background polling or local interpolation.

Sources: [Horizons API](https://ssd-api.jpl.nasa.gov/doc/horizons.html),
[JPL API fair use](https://ssd-api.jpl.nasa.gov/doc/),
[Horizons manual](https://ssd.jpl.nasa.gov/horizons/manual.html),
[NASA planetary facts](https://nssdc.gsfc.nasa.gov/planetary/factsheet/).

## Validation — 2026-11-08

- 26 targeted tests passed across `launch-physics.test.ts`,
  `solar-system.test.ts`, `server/ephemeris.test.ts`, and the existing
  `science-models.test.ts`. Backend tests use isolated temporary caches and
  mocked upstream responses to verify gap filling, persistence, concurrent
  deduplication, global serialization and incomplete-window rejection/backoff.
- Production build passed. The existing large-bundle advisory remains.
- Real backend requests returned HTTP 200 and 181 vectors for all eight planets.
- Real hourly histories returned 25 samples per planet. An existing Earth
  window reported `filledHours: 0`; shifting to a window with one uncached hour
  reported `filledHours: 1`; returning to the current window reported 0 again.
- Browser verified ground-launch orbit insertion through the final result:
  initial 8 km/s at 30°, extra 1.871 km/s at apogee about 3,412 km, followed by
  two circular revolutions. This is a simplified two-impulse demonstration.
- Browser verified eight loaded planets, linear/log views, inner-planet view,
  planet selection, historical date 2026-11-07 18:00 UTC, and return to the
  current-hour snapshot. Historical and current Earth coordinates differed.
- 3D acceptance: native mouse drag changed camera azimuth/elevation from
  35°/35° to -48°/63°; native wheel zoom changed 1.00× to 1.18×. Animation
  advanced UTC time and XYZ values while preserving the rotated camera.
  Pause, reverse (06:00 → 05:58), timeline scrubbing, top/side presets, height
  exaggeration and 390 px responsive rendering were checked. No browser
  error/warning logs were reported during these checks.
- The new history UI successfully loaded a window ending 18:00 UTC, reporting
  seven missing planet-hour samples (Earth was already cached), and restored
  the 19:00 window with zero missing samples. Full-orbit guide data was reused.
- Desktop and 390 px mobile layouts visually checked. Fixed the shared lab
  header so wrapping view controls remain visible on mobile.
- Screenshots are in `output/playwright/launch-solar/` (ignored artifacts).
  3D screenshots are in `output/playwright/solar-3d/`.

The repository's unrelated existing untracked files were preserved.
