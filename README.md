# iRacing Mechanic

An overlay for iRacing that records your lap times against the car setup they were driven on,
so you can see which setup is actually faster.

- Detects every setup change made in the iRacing garage and starts a new group for it.
  Several edits in one garage visit count as one setup. A setup is only saved once a lap is completed on it.
- Starts a new stint whenever tyres are changed, and keeps tyre compounds apart.
- Records a lap only if the track was fully dry for the whole lap and the car is on dry tyres.
  At any other iRacing wetness level (mostly dry through extremely wet), or on wet tyres, laps are
  ignored and the overlay says recording is off.
- Averages only representative laps. Excluded automatically: out-laps and pit laps, off-tracks,
  incidents, tyre warm-up laps (first N flying laps of a stint), and laps slower than that setup's
  best by more than a cutoff (default 3%). Click any lap to include or exclude it by hand.
- Shows what changed between any two setups.

The overlay only reads from iRacing. Setup values can only be changed in the iRacing garage.
All data stays on your PC as JSON files, one per car and track, in `%APPDATA%\iracing-mechanic\data`.

## Using it (Windows)

```
npm install
npm run dist     # installer in dist/
npm run dev      # or run from source
```

Run iRacing in **borderless windowed** mode so the overlay can sit on top.
Drag the title bar to move the overlay and drag its edges to resize it; position and size
(one size per view) are remembered.

| Hotkey | Action |
| --- | --- |
| Ctrl+Shift+M | Switch between the compact strip and the comparison table |
| Ctrl+Shift+L | Lock / unlock (locked = clicks pass through to the sim) |
| Ctrl+Shift+H | Show / hide |

The tray icon has the same actions plus "Open data folder".

Start with `--log-tyres` to write `tyre-log.csv` (tyre carcass temperatures once a second) next to
the settings file. It exists to check whether iRacing updates tyre temperatures while on track.

## Updates and releases

Installed copies check GitHub Releases on start and every few hours, download a newer version in
the background, and install it when the app quits. The comparison view's footer shows the current
version, and a "Restart to update" button once a download is ready. Nothing restarts by itself.

To publish a version:

```
npm version patch        # or minor / major: bumps package.json and creates the tag
git push --follow-tags
```

The tag triggers `.github/workflows/release.yml`, which builds the installer on Windows and
publishes it as a release, together with the `latest.yml` that installed copies read. Builds are unsigned, so Windows SmartScreen warns on a first install.

## Development (any OS)

```
npm test           # unit tests for the core logic
npm run dev:mock   # run the overlay against a scripted session, no iRacing needed
npm run typecheck
```

- `src/core` — pure logic: setup fingerprint and diff, lap and stint tracking, statistics, session simulator.
- `src/main` — Electron main process: telemetry sources (iRacing, mock), JSON store, window, tray, hotkeys.
- `src/renderer` — the overlay UI (React).

Setup identity ignores values iRacing changes by itself (tyre wear and temperature readouts,
corner weights, fuel level). The list is in `src/core/setupFingerprint.ts`; if a car produces a
"new setup" without you changing anything, a key is missing from it.
