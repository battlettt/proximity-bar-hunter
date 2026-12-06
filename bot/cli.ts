#!/usr/bin/env node
/**
 * Zero-dependency CLI for quick-price parsing and local crowd-sourced price checks.
 *
 * Examples:
 *   node bot/cli.ts "The Crown - Guinness pint £5.20"
 *   node bot/cli.ts --json "O'Malley's IPA 16oz $6.50"
 *   node bot/cli.ts --parse "Red Lion pint of lager 4.80"
 *   node bot/cli.ts --nearby "Guinness pint"
 */
import { matchCanonicalSku } from '../mobile/src/core/engine.ts';
import type { CurrencyCode } from '../mobile/src/core/engine.ts';
import { parseQuickPriceMessage } from './parser.ts';
import { formatHelpReply, formatNearbyReply, formatReportReply } from './replies.ts';
import { PriceStore } from './store.ts';

function main(): void {
  const args = process.argv.slice(2);
  let jsonMode = false;
  let parseOnly = false;
  let nearbyMode = false;
  let currency: CurrencyCode = 'GBP';
  let dataFile: string | null = process.env.PBH_DATA_FILE || null;
  const rest: string[] = [];

  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === '--json') {
      jsonMode = true;
    } else if (arg === '--parse') {
      parseOnly = true;
    } else if (arg === '--nearby') {
      nearbyMode = true;
    } else if (arg === '--currency' && args[i + 1]) {
      currency = args[++i].toUpperCase() as CurrencyCode;
    } else if (arg === '--file' && args[i + 1]) {
      dataFile = args[++i];
    } else if (arg === '--help' || arg === '-h') {
      console.log(formatHelpReply());
      return;
    } else {
      rest.push(arg);
    }
  }

  const text = rest.join(' ').trim();
  if (!text) {
    console.log(formatHelpReply());
    process.exitCode = 1;
    return;
  }

  if (nearbyMode) {
    const sku = matchCanonicalSku(text);
    if (!sku) {
      console.error(`Unknown drink SKU: "${text}"`);
      process.exitCode = 1;
      return;
    }
    const store = new PriceStore({ filePath: dataFile });
    const nearby = store.getNearby({ skuId: sku.id, sortBy: 'price' });
    if (jsonMode) {
      console.log(JSON.stringify(nearby, null, 2));
    } else {
      console.log(formatNearbyReply(nearby.sku, nearby.stats, nearby.venues, currency));
    }
    return;
  }

  const parsed = parseQuickPriceMessage(text, { defaultCurrency: currency });
  if (!parsed.ok) {
    if (jsonMode) {
      console.log(JSON.stringify(parsed, null, 2));
    } else {
      console.error(`${parsed.error}\n${parsed.hint}`);
    }
    process.exitCode = 1;
    return;
  }

  if (parseOnly) {
    console.log(
      JSON.stringify(
        {
          venue: parsed.venue,
          canonicalSku: parsed.canonicalSku.name,
          skuId: parsed.skuId,
          priceMinor: parsed.priceMinor,
          currency: parsed.currency,
        },
        null,
        2
      )
    );
    return;
  }

  const store = new PriceStore({ filePath: dataFile });
  const result = store.recordReport({
    venueName: parsed.venue,
    skuId: parsed.skuId,
    priceMinor: parsed.priceMinor,
    currency: parsed.currency,
    reportedBy: 'cli',
    source: 'api',
  });

  if (jsonMode) {
    console.log(JSON.stringify({ ...result, reply: formatReportReply(result) }, null, 2));
  } else {
    console.log(formatReportReply(result));
  }
}

main();
