/**
 * Optional API client connecting the Expo app to the local Quick-Price / API server.
 * Falls back gracefully when offline so the app always works without network.
 */
import type {
  AreaPriceStats,
  Coordinates,
  CurrencyCode,
  PriceVerdict,
  RankedVenue,
} from '../core/engine';

export type NearbyApiResponse = {
  origin: Coordinates;
  sku: { id: number; name: string; shortName: string };
  stats: AreaPriceStats;
  venues: RankedVenue[];
};

export type ReportApiPayload = {
  venueId?: string;
  venueName: string;
  skuId: number;
  priceMinor: number;
  currency: CurrencyCode;
  reportedBy?: string;
  lat?: number;
  lng?: number;
};

export type ReportApiResponse = {
  ok: true;
  verdict: PriceVerdict;
  deltaPct: number | null;
  reply: string;
};

const DEFAULT_API_BASE = 'http://localhost:8787';

export async function fetchNearbyFromApi(
  origin: Coordinates,
  skuId: number,
  options?: { radiusM?: number; capMinor?: number | null; apiBase?: string }
): Promise<NearbyApiResponse | null> {
  const base = options?.apiBase ?? DEFAULT_API_BASE;
  const params = new URLSearchParams({
    lat: String(origin.lat),
    lng: String(origin.lng),
    skuId: String(skuId),
  });
  if (options?.radiusM != null) params.set('radiusM', String(options.radiusM));
  if (options?.capMinor != null) params.set('capMinor', String(options.capMinor));

  try {
    const res = await fetch(`${base}/api/nearby?${params.toString()}`);
    if (!res.ok) return null;
    return (await res.json()) as NearbyApiResponse;
  } catch {
    return null;
  }
}

export async function submitReportToApi(
  payload: ReportApiPayload,
  apiBase: string = DEFAULT_API_BASE
): Promise<ReportApiResponse | null> {
  try {
    const res = await fetch(`${apiBase}/api/report`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...payload, source: 'user' }),
    });
    if (!res.ok) return null;
    return (await res.json()) as ReportApiResponse;
  } catch {
    return null;
  }
}
