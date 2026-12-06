/**
 * Core domain engine for Proximity Bar Hunter.
 *
 * Shared pure TypeScript module with zero runtime dependencies so it runs
 * identically inside the Expo React Native app, the Node Quick-Price bot,
 * and automated tests.
 */

export const CORELOCATION_MAX_REGIONS = 20;
export const FENCE_LIMIT = 18;
export const FENCE_RADIUS_M = 75;
export const BOUNDARY_RADIUS_M = 1000;
export const BOUNDARY_ID = '__boundary__';
export const DEFAULT_RADIUS_M = 1500;
export const CONSENSUS_WINDOW_DAYS = 120;
export const STALE_AFTER_DAYS = 30;
export const TOURIST_TRAP_THRESHOLD = 0.25;
export const DEAL_THRESHOLD = -0.10;

export type CurrencyCode = 'GBP' | 'USD' | 'EUR' | 'CAD' | 'AUD' | 'JPY' | 'CZK' | 'PLN';

export type SkuCategory = 'beer' | 'wine' | 'spirit' | 'cocktail' | 'soft';

export type PriceVerdict = 'deal' | 'fair' | 'tourist_trap' | 'unpriced';

export type Coordinates = {
  lat: number;
  lng: number;
};

export type CanonicalSku = {
  id: number;
  name: string;
  shortName: string;
  category: SkuCategory;
  unit: string;
  baselineMinorGbp: number;
  aliases: readonly string[];
};

export type VenueRecord = {
  id: string;
  name: string;
  lat: number;
  lng: number;
  address?: string;
  category?: string;
  osmId?: string | null;
};

export type PriceReport = {
  id: string;
  venueId: string;
  skuId: number;
  priceMinor: number;
  currency: CurrencyCode;
  reportedBy?: string;
  observedAt: string;
  source: 'user' | 'seed' | 'venue' | 'ocr' | 'telegram' | 'sms' | 'api';
};

export type VenueConsensus = {
  venueId: string;
  skuId: number;
  medianMinor: number | null;
  reportCount: number;
  lastSeenIso: string | null;
  ageDays: number | null;
  isStale: boolean;
  currency: CurrencyCode | null;
};

export type PriceClassification = {
  verdict: PriceVerdict;
  deltaMinor: number | null;
  deltaPct: number | null;
};

export type AreaPriceStats = {
  count: number;
  minMinor: number | null;
  medianMinor: number | null;
  maxMinor: number | null;
  spreadMinor: number | null;
  dealThresholdMinor: number | null;
  trapThresholdMinor: number | null;
};

export type RankedVenue = VenueRecord & {
  distanceM: number;
  walkMinutes: number;
  priceMinor: number | null;
  currency: CurrencyCode;
  reportCount: number;
  lastSeenIso: string | null;
  ageDays: number | null;
  isStale: boolean;
  verdict: PriceVerdict;
  deltaMinor: number | null;
  deltaPct: number | null;
  isCheapest: boolean;
  skuId: number;
  skuName: string;
};

export type GeofenceCandidate = {
  id: string;
  name: string;
  lat: number;
  lng: number;
  priceMinor: number | null;
  skuName: string;
  currency?: CurrencyCode;
};

export type GeofenceRegionSpec = {
  identifier: string;
  latitude: number;
  longitude: number;
  radius: number;
  notifyOnEnter: boolean;
  notifyOnExit: boolean;
};

export type FenceBudgetStatus = {
  armedVenues: number;
  boundaryFences: number;
  totalRegistered: number;
  maxRegions: number;
  reserveSlots: number;
  droppedByCap: number;
  fenceRadiusM: number;
  boundaryRadiusM: number;
};

export type GeofencePlan = {
  origin: Coordinates;
  armedVenues: Array<GeofenceCandidate & { distanceM: number }>;
  venueRegions: GeofenceRegionSpec[];
  boundaryRegion: GeofenceRegionSpec;
  allRegions: GeofenceRegionSpec[];
  budget: FenceBudgetStatus;
};

export type AlertPayload = {
  title: string;
  body: string;
  data: {
    venueId: string;
    priceMinor: number;
    currency: CurrencyCode;
    verdict: PriceVerdict;
    isCheapest: boolean;
  };
};

export type SkuMatchResult = {
  sku: CanonicalSku;
  matchedAlias: string;
  score: number;
};

export type PlausibilityResult = {
  plausible: boolean;
  warning: string | null;
};

const CURRENCY_META: Record<CurrencyCode, { symbol: string; decimals: number; gbpMultiplier: number }> = {
  GBP: { symbol: '£', decimals: 2, gbpMultiplier: 1.0 },
  USD: { symbol: '$', decimals: 2, gbpMultiplier: 1.28 },
  EUR: { symbol: '€', decimals: 2, gbpMultiplier: 1.19 },
  CAD: { symbol: 'C$', decimals: 2, gbpMultiplier: 1.74 },
  AUD: { symbol: 'A$', decimals: 2, gbpMultiplier: 1.94 },
  CZK: { symbol: 'Kč ', decimals: 0, gbpMultiplier: 29.5 },
  JPY: { symbol: '¥', decimals: 0, gbpMultiplier: 196 },
  PLN: { symbol: 'zł', decimals: 2, gbpMultiplier: 5.1 },
};

/**
 * The 15 canonical comparable SKUs matching schema.sql (IDs 1..15).
 */
export const CANONICAL_SKUS: readonly CanonicalSku[] = [
  {
    id: 1,
    name: 'Pint - draught lager',
    shortName: 'Pint of lager',
    category: 'beer',
    unit: 'pint',
    baselineMinorGbp: 480,
    aliases: [
      'draught lager', 'draft lager', 'pint lager', 'lager pint', 'pint of lager',
      'lager', 'lagar', 'pilsner', 'pils', 'helles', 'peroni', 'stella', 'stella artois',
      'madri', 'carlsberg', 'heineken', 'moretti', 'birra moretti', 'amstel', 'asahi',
      'kronenbourg', 'fosters', 'carling', 'staropramen', 'budweiser draft', 'draft beer',
      'draught beer', 'pint beer', 'beer pint', 'pint',
    ],
  },
  {
    id: 2,
    name: 'Pint - draught ale',
    shortName: 'Pint of ale',
    category: 'beer',
    unit: 'pint',
    baselineMinorGbp: 495,
    aliases: [
      'draught ale', 'draft ale', 'pint ale', 'ale pint', 'pint of ale',
      'draft ipa', 'draught ipa', 'ipa 16oz', '16oz ipa', 'draft ipa 16oz', 'ipa pint',
      'pint of ipa', 'craft ipa', 'session ipa', 'neipa', 'pale ale', 'hazy ipa',
      'ipa', 'ale', 'bitter', 'cask ale', 'esb', 'amber ale', 'golden ale',
      'neck oil', 'punk ipa', 'doom bar', 'london pride', 'tribute', 'camden pale',
    ],
  },
  {
    id: 3,
    name: 'Pint - stout',
    shortName: 'Pint of stout',
    category: 'beer',
    unit: 'pint',
    baselineMinorGbp: 520,
    aliases: [
      'guinness pint', 'pint of guinness', 'pint guinness', 'draft guinness', 'draught guinness',
      'guinness', 'guiness', 'guinesss', 'guinnness',
      'pint of stout', 'pint stout', 'stout pint', 'draught stout', 'draft stout',
      'stout', 'porter', 'murphys', "murphy's", 'beamish', 'black stuff',
    ],
  },
  {
    id: 4,
    name: 'Bottled beer - imported',
    shortName: 'Bottled beer',
    category: 'beer',
    unit: 'bottle',
    baselineMinorGbp: 520,
    aliases: [
      'bottled beer', 'bottle beer', 'bottle of beer', 'imported beer', 'imported bottle',
      'corona', 'corona bottle', 'modelo', 'sol', 'desperados', 'peroni bottle',
      'heineken bottle', 'bud bottle', 'stubby',
    ],
  },
  {
    id: 5,
    name: 'Glass - house red',
    shortName: 'House red',
    category: 'wine',
    unit: '175ml',
    baselineMinorGbp: 610,
    aliases: [
      'house red', 'glass house red', 'glass of red', 'glass of red wine', 'red wine',
      '175ml red', 'merlot', 'malbec', 'cabernet', 'pinot noir', 'shiraz', 'rioja',
    ],
  },
  {
    id: 6,
    name: 'Glass - house white',
    shortName: 'House white',
    category: 'wine',
    unit: '175ml',
    baselineMinorGbp: 600,
    aliases: [
      'house white', 'glass house white', 'glass of white', 'glass of white wine', 'white wine',
      '175ml white', 'sauvignon', 'sauvignon blanc', 'pinot grigio', 'chardonnay', 'chenin',
    ],
  },
  {
    id: 7,
    name: 'Bottle - house wine',
    shortName: 'Bottle of wine',
    category: 'wine',
    unit: '750ml',
    baselineMinorGbp: 2100,
    aliases: [
      'bottle of wine', 'bottle house wine', 'house wine bottle', 'wine bottle',
      '750ml wine', 'bottle of red', 'bottle of white', 'bottle red wine', 'bottle white wine',
      'prosecco bottle', 'bottle of prosecco',
    ],
  },
  {
    id: 8,
    name: 'Single - house spirit',
    shortName: 'Single spirit',
    category: 'spirit',
    unit: '25ml',
    baselineMinorGbp: 420,
    aliases: [
      'single house spirit', 'single spirit', 'single vodka', 'single gin', 'single rum',
      'single whiskey', 'single whisky', 'single bourbon', 'vodka coke', 'vodka soda',
      'rum and coke', 'rum & coke', 'gin and tonic', 'gin & tonic', 'g&t', 'g and t',
      '25ml spirit', 'house spirit',
    ],
  },
  {
    id: 9,
    name: 'Double - house spirit',
    shortName: 'Double spirit',
    category: 'spirit',
    unit: '50ml',
    baselineMinorGbp: 680,
    aliases: [
      'double house spirit', 'double spirit', 'double vodka', 'double gin', 'double rum',
      'double whiskey', 'double whisky', 'double bourbon', 'double g&t', 'double gin and tonic',
      'double gin & tonic', 'double vodka coke', 'double rum coke', '50ml spirit',
    ],
  },
  {
    id: 10,
    name: 'Cocktail - house',
    shortName: 'House cocktail',
    category: 'cocktail',
    unit: 'each',
    baselineMinorGbp: 950,
    aliases: [
      'house cocktail', 'cocktail', 'aperol spritz', 'spritz', 'mojito', 'margarita',
      'daiquiri', 'moscow mule', 'dark and stormy', 'paloma', 'cosmopolitan', 'cosmo',
    ],
  },
  {
    id: 11,
    name: 'Cocktail - signature',
    shortName: 'Signature cocktail',
    category: 'cocktail',
    unit: 'each',
    baselineMinorGbp: 1250,
    aliases: [
      'signature cocktail', 'craft cocktail', 'negroni', 'espresso martini', 'espreso martini',
      'old fashioned', 'manhattan', 'whiskey sour', 'whisky sour', 'pornstar martini', 'martini',
    ],
  },
  {
    id: 12,
    name: 'Soft drink - cola',
    shortName: 'Cola',
    category: 'soft',
    unit: '330ml',
    baselineMinorGbp: 270,
    aliases: [
      'soft drink', 'cola', 'coke', 'coca cola', 'diet coke', 'coke zero', 'pepsi',
      'lemonade', 'soda', '330ml cola', 'tonic water',
    ],
  },
  {
    id: 13,
    name: 'Coffee - americano',
    shortName: 'Americano',
    category: 'soft',
    unit: 'each',
    baselineMinorGbp: 290,
    aliases: [
      'americano', 'americono', 'coffee', 'black coffee', 'flat white', 'latte',
      'cappuccino', 'espresso',
    ],
  },
  {
    id: 14,
    name: 'Shot - tequila',
    shortName: 'Tequila shot',
    category: 'spirit',
    unit: '25ml',
    baselineMinorGbp: 450,
    aliases: [
      'tequila shot', 'shot of tequila', 'tequila', 'tequlia', 'sambuca', 'jager',
      'jagermeister', 'jagerbomb', 'mezcal shot', 'baby guinness', 'shot',
    ],
  },
  {
    id: 15,
    name: 'Half - draught lager',
    shortName: 'Half of lager',
    category: 'beer',
    unit: 'half',
    baselineMinorGbp: 270,
    aliases: [
      'half draught lager', 'half draft lager', 'half pint lager', 'half of lager',
      'half lager', 'half pint', 'half a pint', 'half beer', '0.3l', 'middy', 'sleeve',
    ],
  },
];

export function getSkuById(skuId: number): CanonicalSku | undefined {
  return CANONICAL_SKUS.find((s) => s.id === skuId);
}

/**
 * Haversine great-circle distance in metres.
 * Matches PostGIS ST_Distance(geography) closely while running offline.
 */
export function haversineMeters(a: Coordinates, b: Coordinates): number {
  const R = 6371000;
  const toRad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * toRad;
  const dLng = (b.lng - a.lng) * toRad;
  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const h =
    sinLat * sinLat +
    Math.cos(a.lat * toRad) * Math.cos(b.lat * toRad) * sinLng * sinLng;
  const clamped = Math.min(1, Math.max(0, h));
  return 2 * R * Math.asin(Math.sqrt(clamped));
}

export const haversine = haversineMeters;

export function walkMinutes(distanceM: number): number {
  return Math.max(1, Math.round(distanceM / 80));
}

function normalizeTextForSku(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/['’`]/g, "'")
    .replace(/(\d+)\s*(oz|ml|cl|l)\b/g, '$1$2')
    .replace(/[^a-z0-9&'.\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function stripFillerWords(normalized: string): string {
  return normalized
    .replace(/\b(a|an|the|of|for|some|one|glass|pintt)\b/g, (m) => (m === 'pintt' ? 'pint' : ' '))
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Maps casual drink descriptions ("Guinness pint", "pint of Guinness",
 * "Draft IPA 16oz", "double vodka", "half pint lager") to one of the 15
 * canonical SKUs. Returns null if no drink matches cleanly.
 */
export function matchCanonicalSkuDetailed(input: string): SkuMatchResult | null {
  const normalized = normalizeTextForSku(input);
  if (!normalized) return null;
  const compact = stripFillerWords(normalized);

  const hasWord = (pattern: RegExp) => pattern.test(normalized) || pattern.test(compact);

  // Rule-first disambiguation for compound modifiers that override generic keywords
  if (hasWord(/\bbaby guinness\b/)) {
    return { sku: CANONICAL_SKUS[13], matchedAlias: 'baby guinness', score: 100 };
  }
  if (
    hasWord(/\bhalf\b/) &&
    hasWord(/\b(pint|lager|lagar|beer|draught|draft|ale|ipa|stout|guinness|guiness|pilsner|peroni|stella|moretti|heineken|bitter|porter)\b/)
  ) {
    return { sku: CANONICAL_SKUS[14], matchedAlias: 'half pint', score: 95 };
  }
  if (hasWord(/\bbottle\b/) && hasWord(/\b(wine|red|white|prosecco|house|750ml)\b/)) {
    return { sku: CANONICAL_SKUS[6], matchedAlias: 'bottle of wine', score: 95 };
  }
  if (hasWord(/\bbottle\b/) && hasWord(/\b(beer|lager|corona|peroni|heineken|modelo|sol|imported)\b/)) {
    return { sku: CANONICAL_SKUS[3], matchedAlias: 'bottled beer', score: 95 };
  }
  if (hasWord(/\bdouble\b/) && hasWord(/\b(spirit|vodka|gin|rum|whiskey|whisky|bourbon|g&t|g and t|50ml)\b/)) {
    return { sku: CANONICAL_SKUS[8], matchedAlias: 'double spirit', score: 95 };
  }
  if (hasWord(/\bsingle\b/) && hasWord(/\b(spirit|vodka|gin|rum|whiskey|whisky|bourbon|g&t|g and t|25ml)\b/)) {
    return { sku: CANONICAL_SKUS[7], matchedAlias: 'single spirit', score: 95 };
  }
  if (hasWord(/\b(shot|tequila|tequlia|sambuca|jager|jagermeister|jagerbomb)\b/)) {
    return { sku: CANONICAL_SKUS[13], matchedAlias: 'tequila shot', score: 92 };
  }

  let best: SkuMatchResult | null = null;

  for (const sku of CANONICAL_SKUS) {
    for (const alias of sku.aliases) {
      const escaped = alias.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const regex = new RegExp(`(?:^|\\s)${escaped}(?:$|\\s)`);
      const matched = regex.test(normalized) || regex.test(compact);
      if (!matched) continue;

      // Prefer longer, more specific multi-word aliases over generic words like "pint"
      const wordCount = alias.split(/\s+/).length;
      const specificityPenalty = alias === 'pint' || alias === 'cocktail' || alias === 'shot' ? -25 : 0;
      const score = wordCount * 20 + alias.length + specificityPenalty;

      if (!best || score > best.score) {
        best = { sku, matchedAlias: alias, score };
      }
    }
  }

  return best;
}

export function matchCanonicalSku(input: string): CanonicalSku | null {
  return matchCanonicalSkuDetailed(input)?.sku ?? null;
}

export const normalizeSkuQuery = matchCanonicalSku;

/**
 * Computes statistical median (matching Postgres percentile_cont(0.5)).
 */
export function computeMedian(values: readonly number[]): number | null {
  const valid = values
    .filter((v) => typeof v === 'number' && Number.isFinite(v) && v > 0)
    .sort((a, b) => a - b);
  if (valid.length === 0) return null;
  const mid = Math.floor(valid.length / 2);
  if (valid.length % 2 === 1) {
    return valid[mid];
  }
  return (valid[mid - 1] + valid[mid]) / 2;
}

export function computeAreaStats(pricesMinor: readonly number[]): AreaPriceStats {
  const valid = pricesMinor
    .filter((v) => typeof v === 'number' && Number.isFinite(v) && v > 0)
    .sort((a, b) => a - b);

  if (valid.length === 0) {
    return {
      count: 0,
      minMinor: null,
      medianMinor: null,
      maxMinor: null,
      spreadMinor: null,
      dealThresholdMinor: null,
      trapThresholdMinor: null,
    };
  }

  const medianMinor = computeMedian(valid)!;
  const minMinor = valid[0];
  const maxMinor = valid[valid.length - 1];

  return {
    count: valid.length,
    minMinor,
    medianMinor,
    maxMinor,
    spreadMinor: maxMinor - minMinor,
    dealThresholdMinor: Math.floor(medianMinor * (1 + DEAL_THRESHOLD)),
    trapThresholdMinor: Math.ceil(medianMinor * (1 + TOURIST_TRAP_THRESHOLD)),
  };
}

/**
 * Classifies a drink price relative to the local area median.
 * - Strictly > 25% above local median -> 'tourist_trap'
 * - <= 10% below local median         -> 'deal'
 * - Otherwise                         -> 'fair'
 * - Missing price                     -> 'unpriced'
 */
export function classifyPrice(
  priceMinor: number | null,
  areaMedianMinor: number | null,
  options?: { trapThreshold?: number; dealThreshold?: number }
): PriceClassification {
  if (priceMinor == null || !Number.isFinite(priceMinor) || priceMinor <= 0) {
    return { verdict: 'unpriced', deltaMinor: null, deltaPct: null };
  }
  if (areaMedianMinor == null || !Number.isFinite(areaMedianMinor) || areaMedianMinor <= 0) {
    return { verdict: 'fair', deltaMinor: null, deltaPct: null };
  }

  const trapThreshold = options?.trapThreshold ?? TOURIST_TRAP_THRESHOLD;
  const dealThreshold = options?.dealThreshold ?? DEAL_THRESHOLD;
  const deltaMinor = Math.round(priceMinor - areaMedianMinor);
  const deltaPct = (priceMinor - areaMedianMinor) / areaMedianMinor;

  if (deltaPct > trapThreshold) {
    return { verdict: 'tourist_trap', deltaMinor, deltaPct };
  }
  if (deltaPct <= dealThreshold) {
    return { verdict: 'deal', deltaMinor, deltaPct };
  }
  return { verdict: 'fair', deltaMinor, deltaPct };
}

/**
 * Computes consensus price per venue + SKU, mirroring schema.sql's current_prices view.
 * Uses only observations inside the 120-day consensus window and computes the median.
 */
export function computeVenueConsensus(
  reports: readonly PriceReport[],
  venueId: string,
  skuId: number,
  options?: { nowMs?: number; maxAgeDays?: number; staleAfterDays?: number }
): VenueConsensus {
  const nowMs = options?.nowMs ?? Date.now();
  const maxAgeDays = options?.maxAgeDays ?? CONSENSUS_WINDOW_DAYS;
  const staleAfterDays = options?.staleAfterDays ?? STALE_AFTER_DAYS;
  const cutoffMs = nowMs - maxAgeDays * 86400 * 1000;

  const matching = reports
    .filter((r) => {
      if (r.venueId !== venueId || r.skuId !== skuId) return false;
      const ts = Date.parse(r.observedAt);
      return Number.isFinite(ts) && ts >= cutoffMs;
    })
    .sort((a, b) => Date.parse(b.observedAt) - Date.parse(a.observedAt));

  if (matching.length === 0) {
    return {
      venueId,
      skuId,
      medianMinor: null,
      reportCount: 0,
      lastSeenIso: null,
      ageDays: null,
      isStale: false,
      currency: null,
    };
  }

  const medianRaw = computeMedian(matching.map((r) => r.priceMinor));
  const medianMinor = medianRaw == null ? null : Math.round(medianRaw);
  const lastSeenIso = matching[0].observedAt;
  const ageDays = Math.max(0, Math.floor((nowMs - Date.parse(lastSeenIso)) / (86400 * 1000)));

  return {
    venueId,
    skuId,
    medianMinor,
    reportCount: matching.length,
    lastSeenIso,
    ageDays,
    isStale: ageDays > staleAfterDays,
    currency: matching[0].currency,
  };
}

/**
 * Ranks nearby venues for a given SKU, computing area median spread and
 * Deal / Fair / Tourist Trap badges for every venue in range.
 */
export function rankNearbyVenues(
  origin: Coordinates,
  venues: readonly VenueRecord[],
  reports: readonly PriceReport[],
  skuId: number,
  options?: {
    radiusM?: number;
    capMinor?: number | null;
    onlyUnderCap?: boolean;
    sortBy?: 'distance' | 'price';
    defaultCurrency?: CurrencyCode;
    nowMs?: number;
  }
): { venues: RankedVenue[]; stats: AreaPriceStats } {
  const radiusM = options?.radiusM ?? DEFAULT_RADIUS_M;
  const capMinor = options?.capMinor ?? null;
  const onlyUnderCap = options?.onlyUnderCap ?? false;
  const sortBy = options?.sortBy ?? 'distance';
  const defaultCurrency = options?.defaultCurrency ?? 'GBP';
  const nowMs = options?.nowMs ?? Date.now();
  const sku = getSkuById(skuId);
  const skuName = sku?.shortName ?? `SKU #${skuId}`;

  const inRange = venues
    .map((v) => {
      const distanceM = Math.round(haversineMeters(origin, { lat: v.lat, lng: v.lng }));
      const consensus = computeVenueConsensus(reports, v.id, skuId, { nowMs });
      return { venue: v, distanceM, consensus };
    })
    .filter((entry) => entry.distanceM <= radiusM);

  const pricedValues = inRange
    .map((e) => e.consensus.medianMinor)
    .filter((p): p is number => p != null);
  const stats = computeAreaStats(pricedValues);

  let ranked: RankedVenue[] = inRange.map(({ venue, distanceM, consensus }) => {
    const classification = classifyPrice(consensus.medianMinor, stats.medianMinor);
    const isCheapest =
      consensus.medianMinor != null &&
      stats.minMinor != null &&
      consensus.medianMinor === stats.minMinor;

    return {
      ...venue,
      distanceM,
      walkMinutes: walkMinutes(distanceM),
      priceMinor: consensus.medianMinor,
      currency: consensus.currency ?? defaultCurrency,
      reportCount: consensus.reportCount,
      lastSeenIso: consensus.lastSeenIso,
      ageDays: consensus.ageDays,
      isStale: consensus.isStale,
      verdict: classification.verdict,
      deltaMinor: classification.deltaMinor,
      deltaPct: classification.deltaPct,
      isCheapest,
      skuId,
      skuName,
    };
  });

  if (onlyUnderCap && capMinor != null) {
    ranked = ranked.filter((v) => v.priceMinor == null || v.priceMinor <= capMinor);
  }

  if (sortBy === 'price') {
    ranked.sort((a, b) => {
      if (a.priceMinor == null && b.priceMinor == null) return a.distanceM - b.distanceM;
      if (a.priceMinor == null) return 1;
      if (b.priceMinor == null) return -1;
      if (a.priceMinor !== b.priceMinor) return a.priceMinor - b.priceMinor;
      return a.distanceM - b.distanceM;
    });
  } else {
    ranked.sort((a, b) => a.distanceM - b.distanceM);
  }

  return { venues: ranked, stats };
}

/**
 * Plans the iOS CoreLocation / Android geofence registration set:
 * - Up to 18 nearest eligible venue fences (75m enter radius)
 * - 1 boundary exit fence (1000m exit radius) centred on the user
 * - Leaves at least 1 spare slot below CoreLocation's hard 20-region ceiling
 *   so re-registration races never exceed the OS limit.
 */
export function planGeofenceRegions(
  origin: Coordinates,
  candidates: readonly GeofenceCandidate[],
  options?: {
    capMinor?: number | null;
    requirePrice?: boolean;
    fenceLimit?: number;
    fenceRadiusM?: number;
    boundaryRadiusM?: number;
  }
): GeofencePlan {
  const requestedLimit = options?.fenceLimit ?? FENCE_LIMIT;
  const safeLimit = Math.max(0, Math.min(requestedLimit, CORELOCATION_MAX_REGIONS - 2));
  const fenceRadiusM = options?.fenceRadiusM ?? FENCE_RADIUS_M;
  const boundaryRadiusM = options?.boundaryRadiusM ?? BOUNDARY_RADIUS_M;
  const capMinor = options?.capMinor ?? null;
  const requirePrice = options?.requirePrice ?? false;

  const eligible = candidates
    .filter((v) => {
      if (requirePrice && v.priceMinor == null) return false;
      if (capMinor != null && v.priceMinor != null && v.priceMinor > capMinor) return false;
      if (capMinor != null && requirePrice && v.priceMinor == null) return false;
      return true;
    })
    .map((v) => ({
      ...v,
      distanceM: Math.round(haversineMeters(origin, { lat: v.lat, lng: v.lng })),
    }))
    .sort((a, b) => a.distanceM - b.distanceM);

  const armedVenues = eligible.slice(0, safeLimit);
  const droppedByCap = Math.max(0, eligible.length - armedVenues.length);

  const venueRegions: GeofenceRegionSpec[] = armedVenues.map((v) => ({
    identifier: v.id,
    latitude: v.lat,
    longitude: v.lng,
    radius: fenceRadiusM,
    notifyOnEnter: true,
    notifyOnExit: false,
  }));

  const boundaryRegion: GeofenceRegionSpec = {
    identifier: BOUNDARY_ID,
    latitude: origin.lat,
    longitude: origin.lng,
    radius: boundaryRadiusM,
    notifyOnEnter: false,
    notifyOnExit: true,
  };

  const allRegions = [...venueRegions, boundaryRegion];

  const budget: FenceBudgetStatus = {
    armedVenues: venueRegions.length,
    boundaryFences: 1,
    totalRegistered: allRegions.length,
    maxRegions: CORELOCATION_MAX_REGIONS,
    reserveSlots: CORELOCATION_MAX_REGIONS - allRegions.length,
    droppedByCap,
    fenceRadiusM,
    boundaryRadiusM,
  };

  return {
    origin,
    armedVenues,
    venueRegions,
    boundaryRegion,
    allRegions,
    budget,
  };
}

export function shouldReRegisterBoundary(
  origin: Coordinates,
  current: Coordinates,
  boundaryRadiusM: number = BOUNDARY_RADIUS_M
): boolean {
  return haversineMeters(origin, current) >= boundaryRadiusM;
}

export function formatMoney(priceMinor: number, currency: CurrencyCode = 'GBP'): string {
  const meta = CURRENCY_META[currency] ?? CURRENCY_META.GBP;
  if (meta.decimals === 0) {
    return `${meta.symbol}${Math.round(priceMinor)}`;
  }
  const major = (priceMinor / 100).toFixed(meta.decimals);
  return `${meta.symbol}${major}`;
}

export function formatVerdictLabel(verdict: PriceVerdict): string {
  switch (verdict) {
    case 'deal':
      return 'DEAL';
    case 'tourist_trap':
      return 'TOURIST TRAP';
    case 'fair':
      return 'FAIR';
    case 'unpriced':
      return 'NO PRICE';
  }
}

export function buildAlertPayload(
  venue: GeofenceCandidate,
  armedVenues: readonly GeofenceCandidate[],
  areaMedianMinor: number | null
): AlertPayload | null {
  if (venue.priceMinor == null) return null;
  const currency: CurrencyCode = venue.currency ?? 'GBP';
  const priced = armedVenues.filter((v) => v.priceMinor != null);
  const isCheapest =
    priced.length > 0 &&
    priced.every((v) => (v.priceMinor as number) >= (venue.priceMinor as number));

  const classification = classifyPrice(venue.priceMinor, areaMedianMinor);
  const deltaText =
    classification.deltaPct != null
      ? ` (${classification.deltaPct >= 0 ? '+' : ''}${Math.round(classification.deltaPct * 100)}% vs area median)`
      : '';

  const detail = isCheapest
    ? `${venue.skuName} - cheapest nearby${deltaText}`
    : `${venue.skuName} - a few steps away${deltaText}`;

  return {
    title: `${venue.name}: ${formatMoney(venue.priceMinor, currency)}`,
    body: detail,
    data: {
      venueId: venue.id,
      priceMinor: venue.priceMinor,
      currency,
      verdict: classification.verdict,
      isCheapest,
    },
  };
}

/**
 * Checks whether a submitted price is plausible for the SKU and currency.
 * Warns on outliers without blocking submission.
 */
export function validatePricePlausibility(
  priceMinor: number,
  skuId: number,
  currency: CurrencyCode = 'GBP'
): PlausibilityResult {
  if (!Number.isFinite(priceMinor) || priceMinor <= 0) {
    return { plausible: false, warning: 'Price must be greater than zero.' };
  }
  const sku = getSkuById(skuId);
  if (!sku) {
    return { plausible: true, warning: null };
  }
  const meta = CURRENCY_META[currency] ?? CURRENCY_META.GBP;
  const expectedMinor =
    meta.decimals === 0
      ? Math.round((sku.baselineMinorGbp / 100) * meta.gbpMultiplier)
      : Math.round(sku.baselineMinorGbp * meta.gbpMultiplier);

  if (priceMinor < expectedMinor * 0.25) {
    return {
      plausible: false,
      warning: `Unusually low for ${sku.shortName} (typical ~${formatMoney(expectedMinor, currency)}). Double-check before saving.`,
    };
  }
  if (priceMinor > expectedMinor * 3.5) {
    return {
      plausible: false,
      warning: `Unusually high for ${sku.shortName} (typical ~${formatMoney(expectedMinor, currency)}). Still saved if accurate.`,
    };
  }
  return { plausible: true, warning: null };
}
