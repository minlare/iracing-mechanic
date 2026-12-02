# Notes: searching and loading community setups

Status: idea only, nothing built. Researched 2 December 2026 from web searches; details marked
"unverified" were reported by third-party pages and need checking against the source itself.

## The idea

From the overlay, search for setups other drivers have shared for the current car and track,
download one, and compare its lap times against your own setups using the existing tracking.

## What "loading" can mean

iRacing has no way for an outside app to apply a setup to the car. The furthest an app can go:

1. Save the `.sto` file into `Documents\iRacing\setups\<car folder>\`.
2. The driver opens the garage, picks the file under "My Setups" and applies it.
3. The overlay then sees the new setup through the session info, exactly as it does today, and
   starts a group for it. The file name comes through as `DriverSetupName`, so the group can be
   linked back to the download.

So the feature is "search, download to the right folder, tell the driver which file to pick".
Every existing tool found works this way.

Things to work out:

- The car folder name (e.g. `mx5 mx52016`) comes from `DriverInfo.Drivers[].CarPath`, which the
  SDK already provides.
- `.sto` files are an undocumented binary format. We do not need to read them to install them,
  but showing a diff *before* download would need either a parser or the source's own data.
  No open-source `.sto` parser turned up. `parasyte/cartunes` compares setups but works from the
  HTML export the iRacing garage produces, not from `.sto`.
- Setups go stale: iRacing changes cars most seasons, so each result needs its season/date shown.

## Sources

### Garage 61 — best candidate

- <https://garage61.net> — lap and telemetry sharing; drivers and teams can share the setup used
  for a lap. The setup-history page the idea came from: <https://garage61.net/app/setup-history>.
- Has a real API: OpenAPI spec at <https://garage61.net/api/openapi/v1.json>, developer pages at
  `garage61.net/developer/authentication` and `garage61.net/developer/endpoints`.
- Auth: personal access tokens (from "My Applications" in the developer portal) and OAuth2
  authorization code flow with PKCE. Unverified: one project reports OAuth client credentials
  have to be requested from Garage 61 support rather than self-registered.
- A personal access token pasted into settings would be enough for a single-user tool and avoids
  the OAuth client question.
- To check: whether the API exposes setup files or only laps/telemetry, what a free account can
  access, rate limits, and whether the terms allow a third-party app to download setups.
- Existing wrapper for reference: `KuzmaLesnoy/garage61api` (Python).

### iRacing Setup Sync — closest to the feature itself

- Free community tool (by Nick Thissen) that watches iRacing, detects car and track, and
  downloads matching setups into the right folder. Library is drawn from iRacing forum setup
  shops plus user uploads; no account needed to download from its website.
- Worth studying as prior art. No public API was found; using its library would mean asking
  the author. Reported to run on a small shared server, so it should not be scraped.

### iRacing's own shared setups

- In a hosted or team session, setups other drivers share appear in the garage under
  "Shared Setups". Nothing to download, and once applied the overlay already tracks them.
- The iRacing forums host "setup shops" where drivers post free setups. Login required, no API.

### Free, but no API found

- **Majors Garage** — free "Baseline+" setups (iRacing baselines, improved) plus paid ones.
- **Free Speed** — community that shares setups free through its Discord.
- **VRS (Virtual Racing School)** — free tier with a limited sample of setups and data.
- **SimRacingSetup.com** — mix of free and paid setups, website downloads.
- **Trading Paints** — reported to have a shared-setups section (unverified).

These could only be supported as "open the site for this car and track" links.

### Paid — out of scope for "open source", listed for completeness

Coach Dave Academy (its Delta app auto-installs setups for subscribers), GO Setups, Grid & Go,
HYMO, Apex Racing Academy, Pure Driving School. All subscription-gated; none should be
integrated without an agreement.

## Suggested order if this gets built

1. Read the Garage 61 OpenAPI spec and terms; confirm setups are downloadable via the API.
2. Smallest useful version: a "Find setups" tab that lists Garage 61 results for the current car
   and track, with driver, lap time, date and season; "Download" saves the `.sto` to the car
   folder and shows the file name to pick in the garage.
3. Tag a setup group as "downloaded from …" when its file name matches a download.
4. Later: per-site "open in browser" links for the sources without an API.

## Links

- Garage 61 developer / Postman guide: <https://garage61.net/developer/postman>
- Garage 61 changelog: <https://garage61.net/whatsnew>
- Garage 61 API discussion (auth details): <https://github.com/SpeedHQ/RaceIQ/issues/240>
- Python wrapper: <https://github.com/KuzmaLesnoy/garage61api>
- iRacing Setup Sync write-up: <https://www.bsimracing.com/?p=50118>
- iRacing: loading custom setups: <https://support.iracing.com/support/solutions/articles/31000133513-load-custom-setups-onto-your-racecar->
- Free setup round-ups: <https://boxthislap.org/iracing-free-setups-for-beginners/>, <https://simracingsetup.com/iracing/best-iracing-setups-free-paid/>
- Free Speed: <https://www.patreon.com/FreeSpeed/about>
- Coach Dave Delta auto-install: <https://coachdaveacademy.com/announcements/setups-on-demand-come-to-delta-with-coach-dave/>
- cartunes (setup comparison from garage exports): <https://github.com/parasyte/cartunes>
