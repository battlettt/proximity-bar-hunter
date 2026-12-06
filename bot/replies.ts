/**
 * Concise plain-text and Twilio TwiML reply formatters for the Quick-Price Bot.
 */
import {
  formatMoney,
  formatVerdictLabel,
} from '../mobile/src/core/engine.ts';
import type {
  AreaPriceStats,
  CanonicalSku,
  CurrencyCode,
  RankedVenue,
} from '../mobile/src/core/engine.ts';
import type { RecordReportResult } from './store.ts';

export function escapeXml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export function buildTwimlReply(message: string): string {
  return `<?xml version="1.0" encoding="UTF-8"?><Response><Message>${escapeXml(message)}</Message></Response>`;
}

export function formatReportReply(result: RecordReportResult): string {
  const cur = result.report.currency;
  const priceStr = formatMoney(result.report.priceMinor, cur);
  const verdictLabel = formatVerdictLabel(result.verdict);
  const lines: string[] = [];

  lines.push(`Logged: ${result.venue.name} | ${result.sku.shortName} ${priceStr}`);

  if (result.areaStats.medianMinor != null && result.areaStats.count >= 2 && result.deltaPct != null) {
    const medianStr = formatMoney(Math.round(result.areaStats.medianMinor), cur);
    const pct = Math.abs(Math.round(result.deltaPct * 100));
    const direction = result.deltaPct >= 0 ? 'above' : 'below';
    lines.push(
      `Verdict: ${verdictLabel} (${pct}% ${direction} local median of ${medianStr} across ${result.areaStats.count} bars).`
    );
  } else {
    lines.push(`Verdict: ${verdictLabel} (first local price logged in ${cur} for ${result.sku.shortName}).`);
  }

  if (
    result.verdict === 'tourist_trap' &&
    result.cheapestNearby &&
    result.cheapestNearby.priceMinor != null &&
    result.cheapestNearby.priceMinor < result.report.priceMinor
  ) {
    const altPrice = formatMoney(result.cheapestNearby.priceMinor, result.cheapestNearby.currency);
    lines.push(
      `Cheaper nearby: ${result.cheapestNearby.name} at ${altPrice} (${result.cheapestNearby.distanceM}m away).`
    );
  } else if (
    result.verdict === 'deal' &&
    result.areaStats.minMinor != null &&
    result.report.priceMinor <= result.areaStats.minMinor
  ) {
    lines.push('New cheapest price nearby for this drink.');
  }

  if (!result.plausibility.plausible && result.plausibility.warning) {
    lines.push(`Note: ${result.plausibility.warning}`);
  }

  return lines.join('\n');
}

export function formatNearbyReply(
  sku: CanonicalSku,
  stats: AreaPriceStats,
  venues: readonly RankedVenue[],
  currency: CurrencyCode = 'GBP'
): string {
  const priced = venues.filter((v) => v.priceMinor != null).slice(0, 5);
  if (priced.length === 0) {
    return `No recent prices for ${sku.shortName} nearby yet. Text "<Bar> - ${sku.shortName} £5.00" to log one.`;
  }
  const medianStr =
    stats.medianMinor != null ? formatMoney(Math.round(stats.medianMinor), currency) : '--';
  const header = `Nearby ${sku.shortName} (area median ${medianStr}):`;
  const rows = priced.map((v, idx) => {
    const price = formatMoney(v.priceMinor as number, v.currency);
    return `${idx + 1}. ${v.name}: ${price} [${formatVerdictLabel(v.verdict)}] (${v.distanceM}m)`;
  });
  return [header, ...rows].join('\n');
}

export function formatHelpReply(): string {
  return [
    'Proximity Bar Hunter Quick-Price Bot',
    'Send any drink price from the bar:',
    '  The Crown - Guinness pint £5.20',
    "  O'Malley's IPA 16oz $6.50",
    'Commands:',
    '  /nearby guinness  (cheapest nearby)',
    '  /help             (this message)',
  ].join('\n');
}
