/**
 * Schema-compatible in-memory and optional JSON-file data store for the Quick-Price Bot.
 *
 * Mirrors the tables and semantics of schema.sql:
 * - skus (15 canonical rows)
 * - venues (id, name, lat/lng, address, category)
 * - price_reports (append-only observations, integer minor units, currency, source)
 * - current_prices / nearby_venues (median consensus inside 120-day window)
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

import {
  CANONICAL_SKUS,
  DEFAULT_RADIUS_M,
  classifyPrice,
  computeVenueConsensus,
  getSkuById,
  rankNearbyVenues,
  validatePricePlausibility,
} from '../mobile/src/core/engine.ts';
import type {
  AreaPriceStats,
  CanonicalSku,
  Coordinates,
  CurrencyCode,
  PlausibilityResult,
  PriceReport,
  PriceVerdict,
  RankedVenue,
  VenueConsensus,
  VenueRecord,
} from '../mobile/src/core/engine.ts';

export const DEFAULT_STORE_ORIGIN: Coordinates = {
  lat: 51.5136,
  lng: -0.1365,
};

type PersistedPayload = {
  version: 1;
  venues: VenueRecord[];
  reports: PriceReport[];
};

export type RecordReportInput = {
  venueId?: string;
  venueName?: string;
  skuId: number;
  priceMinor: number;
  currency: CurrencyCode;
  reportedBy?: string;
  source?: PriceReport['source'];
  lat?: number;
  lng?: number;
  observedAt?: string;
};

export type RecordReportResult = {
  report: PriceReport;
  venue: VenueRecord;
  isNewVenue: boolean;
  sku: CanonicalSku;
  venueConsensus: VenueConsensus;
  areaStats: AreaPriceStats;
  verdict: PriceVerdict;
  deltaMinor: number | null;
  deltaPct: number | null;
  cheapestNearby: RankedVenue | null;
  plausibility: PlausibilityResult;
};

function normalizeVenueKey(name: string): string {
  return name
    .toLowerCase()
    .replace(/['’`]/g, '')
    .replace(/&/g, ' and ')
    .replace(/^the\s+/, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function buildDefaultSeed(): { venues: VenueRecord[]; reports: PriceReport[] } {
  const now = Date.now();
  const daysAgo = (d: number) => new Date(now - d * 86400 * 1000).toISOString();

  const venues: VenueRecord[] = [
    { id: 'v-01', name: 'The Crown', lat: 51.5139, lng: -0.1358, address: '14 Berwick St', category: 'pub' },
    { id: 'v-02', name: 'The Brass Compass', lat: 51.5144, lng: -0.1372, address: '8 Noel St', category: 'pub' },
    { id: 'v-03', name: "O'Malley's", lat: 51.5129, lng: -0.1352, address: '22 Old Compton St', category: 'pub' },
    { id: 'v-04', name: 'The Velvet Peacock', lat: 51.5132, lng: -0.1381, address: '51 Wardour St', category: 'cocktail' },
    { id: 'v-05', name: 'Red Lion', lat: 51.5148, lng: -0.1349, address: '3 Poland St', category: 'craft' },
    { id: 'v-06', name: 'The Copper Still', lat: 51.5122, lng: -0.1369, address: '19 Frith St', category: 'pub' },
    { id: 'v-07', name: 'The Gilded Swan', lat: 51.5151, lng: -0.1384, address: '90 Oxford St', category: 'hotel' },
    { id: 'v-08', name: 'The Ship', lat: 51.5142, lng: -0.1329, address: '40 Dean St', category: 'pub' },
  ];

  const rows: Array<[string, number, number, CurrencyCode, number]> = [
    ['v-01', 1, 510, 'GBP', 2], ['v-01', 2, 540, 'GBP', 2], ['v-01', 3, 550, 'GBP', 1],
    ['v-02', 1, 470, 'GBP', 1], ['v-02', 2, 500, 'GBP', 2], ['v-02', 3, 495, 'GBP', 2],
    ['v-03', 1, 490, 'GBP', 3], ['v-03', 2, 560, 'GBP', 1], ['v-03', 3, 520, 'GBP', 1],
    ['v-04', 1, 740, 'GBP', 2], ['v-04', 2, 760, 'GBP', 3], ['v-04', 3, 780, 'GBP', 2],
    ['v-05', 1, 520, 'GBP', 4], ['v-05', 2, 530, 'GBP', 1], ['v-05', 3, 560, 'GBP', 5],
    ['v-06', 1, 455, 'GBP', 2], ['v-06', 2, 480, 'GBP', 4], ['v-06', 3, 485, 'GBP', 3],
    ['v-07', 1, 820, 'GBP', 1], ['v-07', 2, 850, 'GBP', 2], ['v-07', 3, 860, 'GBP', 1],
    ['v-08', 1, 495, 'GBP', 3], ['v-08', 2, 515, 'GBP', 3], ['v-08', 3, 540, 'GBP', 2],
  ];

  const reports: PriceReport[] = rows.map(([venueId, skuId, priceMinor, currency, d], idx) => ({
    id: `seed-${idx + 1}`,
    venueId,
    skuId,
    priceMinor,
    currency,
    reportedBy: 'seed',
    observedAt: daysAgo(d),
    source: 'seed',
  }));

  return { venues, reports };
}

export class PriceStore {
  private venues: VenueRecord[];
  private reports: PriceReport[];
  private readonly filePath: string | null;
  private readonly defaultOrigin: Coordinates;

  constructor(options?: {
    filePath?: string | null;
    seed?: boolean;
    initialVenues?: VenueRecord[];
    initialReports?: PriceReport[];
    defaultOrigin?: Coordinates;
  }) {
    this.filePath = options?.filePath ?? null;
    this.defaultOrigin = options?.defaultOrigin ?? DEFAULT_STORE_ORIGIN;

    if (this.filePath && fs.existsSync(this.filePath)) {
      const raw = fs.readFileSync(this.filePath, 'utf8');
      const parsed = JSON.parse(raw) as PersistedPayload;
      this.venues = Array.isArray(parsed.venues) ? parsed.venues : [];
      this.reports = Array.isArray(parsed.reports) ? parsed.reports : [];
      return;
    }

    if (options?.initialVenues || options?.initialReports) {
      this.venues = [...(options.initialVenues ?? [])];
      this.reports = [...(options.initialReports ?? [])];
    } else if (options?.seed !== false) {
      const seeded = buildDefaultSeed();
      this.venues = seeded.venues;
      this.reports = seeded.reports;
    } else {
      this.venues = [];
      this.reports = [];
    }

    if (this.filePath) {
      this.persist();
    }
  }

  private persist(): void {
    if (!this.filePath) return;
    const dir = path.dirname(this.filePath);
    fs.mkdirSync(dir, { recursive: true });
    const payload: PersistedPayload = {
      version: 1,
      venues: this.venues,
      reports: this.reports,
    };
    const tempPath = `${this.filePath}.tmp`;
    fs.writeFileSync(tempPath, JSON.stringify(payload, null, 2), 'utf8');
    fs.renameSync(tempPath, this.filePath);
  }

  listSkus(): readonly CanonicalSku[] {
    return CANONICAL_SKUS;
  }

  listVenues(): VenueRecord[] {
    return [...this.venues];
  }

  listReports(): PriceReport[] {
    return [...this.reports];
  }

  findVenueById(id: string): VenueRecord | undefined {
    return this.venues.find((v) => v.id === id);
  }

  findVenueByName(name: string): VenueRecord | undefined {
    const key = normalizeVenueKey(name);
    if (!key) return undefined;
    const exact = this.venues.find((v) => normalizeVenueKey(v.name) === key);
    if (exact) return exact;
    return this.venues.find((v) => {
      const candidate = normalizeVenueKey(v.name);
      return candidate.includes(key) || key.includes(candidate);
    });
  }

  recordReport(input: RecordReportInput): RecordReportResult {
    const sku = getSkuById(input.skuId);
    if (!sku) {
      throw new Error(`Unknown SKU id: ${input.skuId}`);
    }
    if (!Number.isInteger(input.priceMinor) || input.priceMinor <= 0) {
      throw new Error('priceMinor must be a positive integer in minor currency units.');
    }

    let venue = input.venueId ? this.findVenueById(input.venueId) : undefined;
    if (!venue && input.venueName) {
      venue = this.findVenueByName(input.venueName);
    }

    let isNewVenue = false;
    if (!venue) {
      if (!input.venueName || !input.venueName.trim()) {
        throw new Error('Either an existing venueId or a venueName is required.');
      }
      isNewVenue = true;
      venue = {
        id: `v-${crypto.randomUUID().slice(0, 8)}`,
        name: input.venueName.trim(),
        lat: input.lat ?? this.defaultOrigin.lat,
        lng: input.lng ?? this.defaultOrigin.lng,
        category: 'pub',
      };
      this.venues.push(venue);
    }

    // Append-only observation (never mutates prior reports)
    const report: PriceReport = {
      id: `r-${crypto.randomUUID().slice(0, 8)}`,
      venueId: venue.id,
      skuId: sku.id,
      priceMinor: input.priceMinor,
      currency: input.currency,
      reportedBy: input.reportedBy ?? 'anonymous',
      observedAt: input.observedAt ?? new Date().toISOString(),
      source: input.source ?? 'api',
    };
    this.reports.push(report);
    this.persist();

    const origin: Coordinates = {
      lat: input.lat ?? venue.lat,
      lng: input.lng ?? venue.lng,
    };

    // Compare against nearby venues in the same currency so USD/GBP/EUR comparisons stay accurate
    const sameCurrencyReports = this.reports.filter((r) => r.currency === input.currency);
    const nearby = rankNearbyVenues(origin, this.venues, sameCurrencyReports, sku.id, {
      radiusM: DEFAULT_RADIUS_M,
      sortBy: 'price',
      defaultCurrency: input.currency,
    });

    const venueConsensus = computeVenueConsensus(sameCurrencyReports, venue.id, sku.id);
    const classification = classifyPrice(report.priceMinor, nearby.stats.medianMinor);
    const cheapestNearby =
      nearby.venues.find((v) => v.priceMinor != null && v.id !== venue.id) ??
      nearby.venues.find((v) => v.priceMinor != null) ??
      null;

    const plausibility = validatePricePlausibility(report.priceMinor, sku.id, input.currency);

    return {
      report,
      venue,
      isNewVenue,
      sku,
      venueConsensus,
      areaStats: nearby.stats,
      verdict: classification.verdict,
      deltaMinor: classification.deltaMinor,
      deltaPct: classification.deltaPct,
      cheapestNearby,
      plausibility,
    };
  }

  getNearby(options: {
    lat?: number;
    lng?: number;
    skuId: number;
    radiusM?: number;
    capMinor?: number | null;
    onlyUnderCap?: boolean;
    sortBy?: 'distance' | 'price';
    currency?: CurrencyCode;
  }): { origin: Coordinates; sku: CanonicalSku; stats: AreaPriceStats; venues: RankedVenue[] } {
    const sku = getSkuById(options.skuId);
    if (!sku) {
      throw new Error(`Unknown SKU id: ${options.skuId}`);
    }
    const origin: Coordinates = {
      lat: options.lat ?? this.defaultOrigin.lat,
      lng: options.lng ?? this.defaultOrigin.lng,
    };
    const filteredReports = options.currency
      ? this.reports.filter((r) => r.currency === options.currency)
      : this.reports;

    const ranked = rankNearbyVenues(origin, this.venues, filteredReports, sku.id, {
      radiusM: options.radiusM ?? DEFAULT_RADIUS_M,
      capMinor: options.capMinor ?? null,
      onlyUnderCap: options.onlyUnderCap ?? (options.capMinor != null),
      sortBy: options.sortBy ?? 'distance',
      defaultCurrency: options.currency ?? 'GBP',
    });

    return {
      origin,
      sku,
      stats: ranked.stats,
      venues: ranked.venues,
    };
  }
}
