import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  BOUNDARY_ID,
  BOUNDARY_RADIUS_M,
  CANONICAL_SKUS,
  CORELOCATION_MAX_REGIONS,
  FENCE_LIMIT,
  FENCE_RADIUS_M,
  buildAlertPayload,
  classifyPrice,
  computeAreaStats,
  computeMedian,
  computeVenueConsensus,
  formatMoney,
  formatVerdictLabel,
  getSkuById,
  haversineMeters,
  matchCanonicalSku,
  matchCanonicalSkuDetailed,
  planGeofenceRegions,
  rankNearbyVenues,
  shouldReRegisterBoundary,
  validatePricePlausibility,
  walkMinutes,
} from '../mobile/src/core/engine.ts';
import type {
  AlertPayload,
  Coordinates,
  GeofenceCandidate,
  GeofenceRegionSpec,
  PriceReport,
  VenueRecord,
} from '../mobile/src/core/engine.ts';
import {
  HUNT_TASK,
  createGeofencingController,
} from '../mobile/src/core/geofencingController.ts';

describe('Haversine distance and walking estimates', () => {
  it('returns 0 for identical coordinates', () => {
    const soho = { lat: 51.5136, lng: -0.1365 };
    assert.equal(haversineMeters(soho, soho), 0);
  });

  it('matches known London to Paris great-circle distance (~343.5 km)', () => {
    const london = { lat: 51.5074, lng: -0.1278 };
    const paris = { lat: 48.8566, lng: 2.3522 };
    const dist = haversineMeters(london, paris);
    assert.ok(dist > 342_000 && dist < 345_000, `expected ~343.5 km, got ${dist}`);
  });

  it('is symmetric and accurate at city-block scale', () => {
    const a = { lat: 51.5136, lng: -0.1365 };
    const b = { lat: 51.5146, lng: -0.1365 }; // ~111m north
    const ab = haversineMeters(a, b);
    const ba = haversineMeters(b, a);
    assert.ok(Math.abs(ab - ba) < 1e-6);
    assert.ok(ab > 105 && ab < 118, `expected ~111m, got ${ab}`);
  });

  it('handles antipodal coordinates without NaN', () => {
    const dist = haversineMeters({ lat: 0, lng: 0 }, { lat: 0, lng: 180 });
    assert.ok(Number.isFinite(dist) && dist > 20_000_000);
  });

  it('computes walkMinutes with a 1 minute floor', () => {
    assert.equal(walkMinutes(10), 1);
    assert.equal(walkMinutes(80), 1);
    assert.equal(walkMinutes(400), 5);
  });
});

describe('18+1 CoreLocation geofence budgeting and boundary re-registration', () => {
  const origin: Coordinates = { lat: 51.5136, lng: -0.1365 };

  function makeCandidates(count: number): GeofenceCandidate[] {
    return Array.from({ length: count }, (_, i) => ({
      id: `v-${String(i + 1).padStart(2, '0')}`,
      name: `Pub ${i + 1}`,
      // Spread northward in 30m steps so ordering is deterministic
      lat: origin.lat + (i + 1) * 0.00027,
      lng: origin.lng,
      priceMinor: 450 + (i % 5) * 30,
      skuName: 'Pint of stout',
      currency: 'GBP',
    }));
  }

  it('caps registered venues at 18 plus 1 boundary fence, keeping 1 spare slot below 20', () => {
    const candidates = makeCandidates(30).reverse(); // reverse input to prove distance sorting
    const plan = planGeofenceRegions(origin, candidates);

    assert.equal(plan.venueRegions.length, FENCE_LIMIT);
    assert.equal(plan.budget.armedVenues, 18);
    assert.equal(plan.budget.boundaryFences, 1);
    assert.equal(plan.budget.totalRegistered, 19);
    assert.equal(plan.budget.maxRegions, CORELOCATION_MAX_REGIONS);
    assert.equal(plan.budget.reserveSlots, 1);
    assert.equal(plan.budget.droppedByCap, 12);
    assert.equal(plan.allRegions.length, 19);

    // Must select the 18 closest venues in ascending distance order
    assert.equal(plan.armedVenues[0].id, 'v-01');
    assert.equal(plan.armedVenues[17].id, 'v-18');
    for (let i = 1; i < plan.armedVenues.length; i++) {
      assert.ok(plan.armedVenues[i].distanceM >= plan.armedVenues[i - 1].distanceM);
    }

    // Venue regions trigger on enter only at 75m
    for (const r of plan.venueRegions) {
      assert.equal(r.radius, FENCE_RADIUS_M);
      assert.equal(r.notifyOnEnter, true);
      assert.equal(r.notifyOnExit, false);
    }

    // Boundary region triggers on exit only at 1000m
    assert.equal(plan.boundaryRegion.identifier, BOUNDARY_ID);
    assert.equal(plan.boundaryRegion.radius, BOUNDARY_RADIUS_M);
    assert.equal(plan.boundaryRegion.notifyOnEnter, false);
    assert.equal(plan.boundaryRegion.notifyOnExit, true);
  });

  it('clamps excessive caller fenceLimit so total regions never exceed 19', () => {
    const plan = planGeofenceRegions(origin, makeCandidates(25), { fenceLimit: 50 });
    assert.equal(plan.venueRegions.length, 18);
    assert.equal(plan.allRegions.length, 19);
    assert.equal(plan.budget.reserveSlots, 1);
  });

  it('filters candidates by capMinor and requirePrice', () => {
    const candidates: GeofenceCandidate[] = [
      { id: 'cheap', name: 'Cheap', lat: origin.lat + 0.0002, lng: origin.lng, priceMinor: 460, skuName: 'Lager' },
      { id: 'over', name: 'Over Cap', lat: origin.lat + 0.0001, lng: origin.lng, priceMinor: 720, skuName: 'Lager' },
      { id: 'unpriced', name: 'Unpriced', lat: origin.lat + 0.0003, lng: origin.lng, priceMinor: null, skuName: 'Lager' },
    ];

    const strictPlan = planGeofenceRegions(origin, candidates, { capMinor: 550, requirePrice: true });
    assert.deepEqual(strictPlan.armedVenues.map((v) => v.id), ['cheap']);

    const allowUnpriced = planGeofenceRegions(origin, candidates, { capMinor: 550, requirePrice: false });
    assert.deepEqual(allowUnpriced.armedVenues.map((v) => v.id), ['cheap', 'unpriced']);
  });

  it('detects boundary exit at >= 1000m', () => {
    const inside = { lat: origin.lat + 0.004, lng: origin.lng }; // ~445m
    const outside = { lat: origin.lat + 0.01, lng: origin.lng }; // ~1112m
    assert.equal(shouldReRegisterBoundary(origin, inside), false);
    assert.equal(shouldReRegisterBoundary(origin, outside), true);
  });

  it('executes full geofencing controller lifecycle including boundary re-arm', async () => {
    let registered = false;
    let currentPos: Coordinates = { ...origin };
    const startCalls: GeofenceRegionSpec[][] = [];
    let stopCalls = 0;
    const notifications: AlertPayload[] = [];
    let fgAllow = true;
    let bgAllow = true;

    const controller = createGeofencingController({
      requestForegroundPermission: async () => fgAllow,
      requestBackgroundPermission: async () => bgAllow,
      startGeofencing: async (_task, regions) => {
        registered = true;
        startCalls.push(regions);
      },
      stopGeofencing: async () => {
        registered = false;
        stopCalls += 1;
      },
      isTaskRegistered: async () => registered,
      getCurrentPosition: async () => currentPos,
      scheduleNotification: async (payload) => {
        notifications.push(payload);
      },
    });

    // Foreground denial short-circuits permission check
    fgAllow = false;
    assert.equal(await controller.requestPermissions(), false);
    fgAllow = true;
    bgAllow = false;
    assert.equal(await controller.requestPermissions(), false);
    bgAllow = true;
    assert.equal(await controller.requestPermissions(), true);

    const initialCandidates = makeCandidates(22);
    await controller.startHunt(origin, initialCandidates, { capMinor: 600 });
    assert.equal(startCalls.length, 1);
    assert.equal(startCalls[0].length, 19);
    assert.equal(controller.getSnapshot().active, true);
    assert.equal(controller.getSnapshot().budget.armedVenues, 18);

    // Entering the cheapest armed venue triggers a price-first notification
    const enterRes = await controller.handleGeofenceEvent('enter', 'v-01');
    assert.equal(enterRes.action, 'alerted');
    assert.equal(notifications.length, 1);
    assert.match(notifications[0].title, /^Pub 1: £4\.50$/);
    assert.match(notifications[0].body, /cheapest nearby/);
    assert.equal(notifications[0].data.isCheapest, true);

    // Exiting a venue or entering the boundary is ignored
    assert.equal((await controller.handleGeofenceEvent('exit', 'v-01')).action, 'ignored');
    assert.equal((await controller.handleGeofenceEvent('enter', BOUNDARY_ID)).action, 'ignored');

    // Exiting the 1 km boundary fence wakes up, fetches fresh venues, stops old task, and re-arms
    const newOrigin = { lat: 51.525, lng: -0.1365 };
    currentPos = newOrigin;
    controller.setCandidateSource(async (pos) => [
      { id: 'north-1', name: 'North Star', lat: pos.lat + 0.0002, lng: pos.lng, priceMinor: 490, skuName: 'Pint of stout' },
      { id: 'north-2', name: 'Camden Tap', lat: pos.lat + 0.0005, lng: pos.lng, priceMinor: 510, skuName: 'Pint of stout' },
    ]);

    const exitRes = await controller.handleGeofenceEvent('exit', BOUNDARY_ID);
    assert.equal(exitRes.action, 'rearmed');
    assert.equal(stopCalls, 1);
    assert.equal(startCalls.length, 2);
    assert.equal(startCalls[1].length, 3); // 2 new venues + 1 boundary
    assert.equal(controller.getSnapshot().rearmCount, 1);
    assert.deepEqual(controller.getSnapshot().centre, newOrigin);
    assert.equal(HUNT_TASK, 'pbh-hunt-geofence');

    await controller.stopHunt();
    assert.equal(controller.getSnapshot().active, false);
    assert.equal(controller.getSnapshot().budget.totalRegistered, 0);
  });
});

describe('Canonical SKU normalization and disambiguation', () => {
  it('defines all 15 canonical SKUs matching schema.sql IDs 1..15', () => {
    assert.equal(CANONICAL_SKUS.length, 15);
    for (let id = 1; id <= 15; id++) {
      assert.equal(getSkuById(id)?.id, id);
    }
  });

  it('normalizes casual aliases and typos across all 15 SKUs', () => {
    const cases: Array<[string, number]> = [
      ['pint of lager', 1],
      ['Peroni', 1],
      ['Draft IPA 16oz', 2],
      ['draft ipa 16 oz', 2],
      ['Neck Oil', 2],
      ['Guinness pint', 3],
      ['pint of Guiness', 3],
      ['Corona bottle', 4],
      ['bottle of Peroni', 4],
      ['glass of house red', 5],
      ['Malbec', 5],
      ['Sauvignon Blanc', 6],
      ['bottle of house wine', 7],
      ['bottle of red wine', 7],
      ['single vodka', 8],
      ['gin & tonic', 8],
      ['double vodka coke', 9],
      ['double G&T', 9],
      ['Aperol Spritz', 10],
      ['Espresso Martini', 11],
      ['Negroni', 11],
      ['Diet Coke', 12],
      ['Americano', 13],
      ['tequila shot', 14],
      ['Baby Guinness', 14],
      ['half pint lager', 15],
      ['half of Guinness', 15],
    ];

    for (const [phrase, expectedId] of cases) {
      const match = matchCanonicalSku(phrase);
      assert.equal(match?.id, expectedId, `Expected "${phrase}" -> SKU #${expectedId}, got ${match?.id} (${match?.name})`);
    }
  });

  it('returns null for blank or unrecognized drink text', () => {
    assert.equal(matchCanonicalSku(''), null);
    assert.equal(matchCanonicalSku('   '), null);
    assert.equal(matchCanonicalSku('cheese toastie'), null);
    assert.equal(matchCanonicalSkuDetailed('fish and chips'), null);
  });
});

describe('Median consensus, staleness, and tourist-trap classification', () => {
  it('computes exact median for odd/even sets and resists extreme outliers', () => {
    assert.equal(computeMedian([]), null);
    assert.equal(computeMedian([500]), 500);
    assert.equal(computeMedian([450, 500, 550]), 500);
    assert.equal(computeMedian([450, 500, 550, 600]), 525);
    // One £45.00 typo among normal £5.00 pints should not move the median
    assert.equal(computeMedian([490, 500, 500, 510, 4500]), 500);
  });

  it('excludes reports older than 120 days and flags reports older than 30 days as stale', () => {
    const nowMs = Date.parse('2026-12-06T12:00:00Z');
    const daysAgo = (d: number) => new Date(nowMs - d * 86400 * 1000).toISOString();

    const reports: PriceReport[] = [
      { id: 'r1', venueId: 'v1', skuId: 3, priceMinor: 500, currency: 'GBP', observedAt: daysAgo(35), source: 'user' },
      { id: 'r2', venueId: 'v1', skuId: 3, priceMinor: 300, currency: 'GBP', observedAt: daysAgo(140), source: 'user' },
    ];

    const consensus = computeVenueConsensus(reports, 'v1', 3, { nowMs });
    assert.equal(consensus.reportCount, 1);
    assert.equal(consensus.medianMinor, 500);
    assert.equal(consensus.ageDays, 35);
    assert.equal(consensus.isStale, true);
  });

  it('classifies deal, fair, tourist_trap, and unpriced prices accurately', () => {
    assert.equal(classifyPrice(null, 500).verdict, 'unpriced');
    assert.equal(classifyPrice(450, 500).verdict, 'deal');         // -10%
    assert.equal(classifyPrice(440, 500).verdict, 'deal');         // -12%
    assert.equal(classifyPrice(500, 500).verdict, 'fair');         // 0%
    assert.equal(classifyPrice(625, 500).verdict, 'fair');         // exactly +25%
    assert.equal(classifyPrice(626, 500).verdict, 'tourist_trap'); // > +25%
    assert.equal(formatVerdictLabel('tourist_trap'), 'TOURIST TRAP');
    assert.equal(formatVerdictLabel('deal'), 'DEAL');
  });

  it('ranks nearby venues, computes spread stats, and flags cheapest & traps', () => {
    const origin = { lat: 51.5136, lng: -0.1365 };
    const nowMs = Date.parse('2026-12-06T12:00:00Z');
    const iso = new Date(nowMs - 86400 * 1000).toISOString();

    const venues: VenueRecord[] = [
      { id: 'v1', name: 'Local Deal', lat: 51.5140, lng: -0.1365 },
      { id: 'v2', name: 'Normal Pub', lat: 51.5138, lng: -0.1365 },
      { id: 'v3', name: 'Hotel Trap', lat: 51.5137, lng: -0.1365 },
      { id: 'v4', name: 'Unpriced Inn', lat: 51.5139, lng: -0.1365 },
      { id: 'v5', name: 'Far Away Pub', lat: 51.5500, lng: -0.1365 },
    ];
    const reports: PriceReport[] = [
      { id: '1', venueId: 'v1', skuId: 1, priceMinor: 420, currency: 'GBP', observedAt: iso, source: 'user' },
      { id: '2', venueId: 'v2', skuId: 1, priceMinor: 500, currency: 'GBP', observedAt: iso, source: 'user' },
      { id: '3', venueId: 'v3', skuId: 1, priceMinor: 820, currency: 'GBP', observedAt: iso, source: 'user' },
    ];

    const byPrice = rankNearbyVenues(origin, venues, reports, 1, { sortBy: 'price', nowMs });
    assert.equal(byPrice.venues.length, 4); // v5 excluded by 1500m radius
    assert.equal(byPrice.stats.medianMinor, 500);
    assert.equal(byPrice.stats.minMinor, 420);
    assert.equal(byPrice.stats.maxMinor, 820);
    assert.equal(byPrice.stats.spreadMinor, 400);
    assert.equal(byPrice.venues[0].id, 'v1');
    assert.equal(byPrice.venues[0].isCheapest, true);
    assert.equal(byPrice.venues[0].verdict, 'deal');
    assert.equal(byPrice.venues[2].id, 'v3');
    assert.equal(byPrice.venues[2].verdict, 'tourist_trap');
    assert.equal(byPrice.venues[3].id, 'v4');
    assert.equal(byPrice.venues[3].verdict, 'unpriced');
  });

  it('formats currencies and validates price plausibility warnings', () => {
    assert.equal(formatMoney(520, 'GBP'), '£5.20');
    assert.equal(formatMoney(650, 'USD'), '$6.50');
    assert.equal(formatMoney(700, 'JPY'), '¥700');
    assert.equal(formatMoney(65, 'CZK'), 'Kč 65');

    assert.equal(validatePricePlausibility(520, 3, 'GBP').plausible, true);
    assert.equal(validatePricePlausibility(50, 3, 'GBP').plausible, false);
    assert.equal(validatePricePlausibility(4500, 3, 'GBP').plausible, false);

    const areaStats = computeAreaStats([480, 520, 560]);
    const alert = buildAlertPayload(
      { id: 'v1', name: 'The Crown', lat: 51.5, lng: -0.1, priceMinor: 460, skuName: 'Pint of stout', currency: 'GBP' },
      [{ id: 'v1', name: 'The Crown', lat: 51.5, lng: -0.1, priceMinor: 460, skuName: 'Pint of stout', currency: 'GBP' }],
      areaStats.medianMinor
    );
    assert.ok(alert);
    assert.equal(alert.title, 'The Crown: £4.60');
    assert.equal(alert.data.verdict, 'deal');
  });
});
