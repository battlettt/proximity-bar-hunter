# Proximity Bar Hunter

Know what a drink costs before you walk in.

Not a discovery app — Google Maps already tells you where the bars are. This tells you
which one is charging tourist rates, and buzzes when you walk past a cheap one.

Full reasoning lives in the Obsidian vault:
`01 Projects/Proximity Bar Hunter/` — Product Spec, Technical Architecture, Data Strategy.

## What's here

| File | What it is | Runs? |
|---|---|---|
| `index.html` | Working prototype — map, prices, filters, contribution, simulated Hunt Mode | **Yes**, open it |
| `native/geofencing.ts` | The real Expo background-geofencing implementation | No — needs an Expo app + dev build |
| `schema.sql` | Postgres + PostGIS schema, the nearby query, seed SKUs | Yes, against Supabase |

## Run the prototype

No build step, no dependencies, no network. Just open it:

```bash
open ~/Projects/proximity-bar-hunter/index.html
```

Or serve it, which you'll want for the GPS mode (browsers gate geolocation on a secure
context, and `localhost` counts as one):

```bash
python3 -m http.server 5177 --directory ~/Projects/proximity-bar-hunter
```

### What works

- **Map** — 52 generated venues, priced against 15 standardised SKUs. Green = under
  your cap, grey = over, hollow = no price yet. The ringed dot is the cheapest in range.
- **Drag the blue dot** to walk around. Everything recomputes live.
- **Price spread panel** — this is the validation test from Data Strategy, built in.
  It reports cheapest / median / dearest / spread for the selected drink and tells you
  outright whether the premise holds in that area.
- **Hunt Mode** — arms geofences on the nearest 18 matches plus a boundary fence. Walk
  into one and it buzzes with the price. Leave the boundary and it re-arms.
- **Contribute** — two taps and a number, under 20 seconds, no free text anywhere.
  Warns on implausible values instead of blocking them.
- **Freshness** — every price shows report count and age, colour-coded. Stale prices
  admit they're stale rather than pretending.
- **"Use my GPS"** — `watchPosition` works in a foreground tab, so you can take this on
  the actual validation walk. Screen stays on; it is not a background service.

### What it deliberately isn't

The web build **cannot** buzz from your pocket. Browser geolocation only runs while the
page is open and focused — that's a platform limit, not a missing feature. The
pocket-buzz version needs the native build; `native/geofencing.ts` is that code.

Venues and prices are **generated demo data**. Fictional names, so no real business gets
a made-up price attached to it. Real venues import from OpenStreetMap
(`amenity=pub|bar`, ODbL, attribution required); real prices come from the seeding walk.

## Porting to native

1. `npx create-expo-app pbh --template blank-typescript`
2. `npx expo install expo-location expo-notifications expo-task-manager`
3. Drop in `native/geofencing.ts`, wire `setCandidateSource()` to the Supabase query
4. Add the background-location plist/manifest entries Expo prompts for
5. `eas build --platform android --profile preview` — cloud build, no Android Studio needed

**Android first.** EAS removes the need for Xcode, not the need for a $99/yr Apple
Developer account. Android has no equivalent gate.

## Data model notes

Three decisions that are hard to retrofit, so they're baked in from the start:

- **Money is integer minor units.** Never floats.
- **Price reports are append-only.** Never mutate a price — insert a new observation.
  Price history, staleness detection and abuse rollback all fall out of this for free.
- **Consensus is the median, not the mean.** One person typing £45.00 for a pint
  shouldn't move the number, and with a median it doesn't.
