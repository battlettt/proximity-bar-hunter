# Proximity Bar Hunter

Know what a drink costs before you walk in.

Google Maps already tells you where the bars are. Proximity Bar Hunter tells you which bar is charging tourist rates, which one has the cheapest pint nearby, and buzzes in your pocket when you walk past a deal.

## What is in this repo

| Path | What it is | Runs locally? |
|---|---|---|
| `mobile/` | Expo / React Native mobile app with Hunt Mode background geofencing (`App.tsx`, `HuntScreen`, `NearbyBarsScreen`, `ReportPriceScreen`, `src/geofencing.ts`, `src/core/engine.ts`) | Yes, with Expo (`cd mobile && npm install && npm start`) |
| `bot/` | Zero-dependency Node Quick-Price Capture Bot, CLI, and JSON API (`server.ts`, `parser.ts`, `store.ts`, `replies.ts`, `cli.ts`) | **Yes**, `npm run bot` or `npm run bot:cli` (Node >= 22.6) |
| `tests/` | Automated test suite (40 tests, zero external dependencies or network calls) | **Yes**, `npm test` |
| `schema.sql` | Postgres + PostGIS schema, `current_prices` materialized view, `nearby_venues` query, and 15 canonical SKUs | Yes, against Supabase / Postgres |
| `index.html` | Interactive browser prototype: map, price spread panel, simulated Hunt Mode, and GPS walk mode | **Yes**, open directly or run `npm run web` |
| `native/geofencing.ts` | Original standalone Expo geofencing reference module | Reference (integrated into `mobile/src/geofencing.ts`) |

## Quick start

### 1. Run the automated test suite

Requires Node 22.6+ (no `npm install` needed at the root):

```bash
npm test
```

This runs `node --test tests/*.test.ts` (40 tests across 9 suites) covering:
- Haversine great-circle distance and walking time estimates
- CoreLocation 18+1 region budgeting, distance ranking, price-cap filtering, and 1 km boundary re-registration
- Canonical SKU normalization and disambiguation across all 15 SKUs
- Median consensus, outlier resistance, 120-day consensus window, 30-day staleness, and tourist-trap flagging (`> 25%` above local median)
- Casual 3-second price message parsing across currencies (`GBP`, `USD`, `EUR`, `CAD`, `AUD`, `JPY`, `CZK`, `PLN`), delimiters, and error cases
- Live HTTP round-trips for Telegram webhooks, Twilio TwiML SMS webhooks, JSON API endpoints, and mobile API client integration
- `mobile/app.json`, `mobile/package.json`, `schema.sql` parity, seed data invariants, and TypeScript syntax validation via `node --check`

### 2. Run the Quick-Price Capture Bot

Start the HTTP server (default port `8787`, optional JSON persistence via `PBH_DATA_FILE`):

```bash
npm run bot
```

Endpoints:
- `GET /health` - server status and counts
- `GET /api/skus` - the 15 canonical drink SKUs
- `GET /api/nearby?sku=guinness&sortBy=price&capMinor=550` - ranked nearby venues with area median and deal / fair / tourist-trap verdicts
- `POST /api/report` - accepts either casual `{ "text": "The Crown - Guinness pint £5.20" }` or structured `{ "venueName", "skuId", "priceMinor", "currency" }`
- `POST /webhooks/telegram` - Telegram Bot API webhook returning a `sendMessage` payload (supports price texts, `/nearby <drink>`, and `/help`)
- `POST /webhooks/sms` - Twilio SMS webhook accepting form-encoded or JSON payloads and returning XML-escaped TwiML (`<Response><Message>...</Message></Response>`)

Or use the CLI directly:

```bash
node bot/cli.ts "The Crown - Guinness pint £5.20"
node bot/cli.ts --parse "O'Malley's IPA 16oz $6.50"
node bot/cli.ts --nearby "Guinness pint"
```

### 3. Run the Expo / React Native Mobile App

The mobile app in `mobile/` shares the pure TypeScript engine (`mobile/src/core/engine.ts`) with the bot and wires it to `expo-location`, `expo-notifications`, and `expo-task-manager`:

```bash
cd mobile
npm install
npm start
```

For real background pocket-buzz geofencing on a physical device, create a dev build with EAS (`eas build --platform android --profile preview` or iOS with an Apple Developer account). `mobile/app.json` already configures:
- iOS `NSLocationWhenInUseUsageDescription`, `NSLocationAlwaysAndWhenInUseUsageDescription`, and `UIBackgroundModes: ["location"]`
- Android `ACCESS_FINE_LOCATION`, `ACCESS_BACKGROUND_LOCATION`, `POST_NOTIFICATIONS`, and foreground service location permissions
- Expo config plugins for `expo-location`, `expo-notifications`, and `expo-task-manager`

**CoreLocation 18+1 region budget:** iOS enforces a hard limit of 20 monitored geofence regions per app. Hunt Mode registers the 18 nearest matching venues (`75m` enter radius) plus 1 boundary exit fence (`1000m` exit radius) centered on your start point, keeping 1 spare slot so re-registration races never exceed the OS ceiling. The app sleeps while you stay inside the boundary and wakes once per kilometre to re-arm around your new position.

### 4. Open the web prototype

No build step or dependencies:

```bash
npm run web
# then open http://localhost:5177
```

Browser geolocation only runs while a tab is open and focused, so the web build simulates Hunt Mode while `mobile/` handles true background geofencing. Demo venues use fictional names so no real business receives a synthetic price.

## Data model notes

Three decisions baked into `schema.sql`, `mobile/src/core/engine.ts`, and `bot/store.ts`:

- **Money is integer minor units.** Never floats (e.g. `520` for `£5.20`, `700` for `¥700`).
- **Price reports are append-only.** Observations are never overwritten, giving price history, staleness detection (`> 30 days`), and abuse rollback for free.
- **Consensus is the median, not the mean.** One typo like `£45.00` for a pint does not skew the local price, and venues more than `25%` above the local median are flagged as `TOURIST TRAP` while venues at least `10%` below are flagged as `DEAL`.
