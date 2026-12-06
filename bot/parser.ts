/**
 * Casual 3-second drink price message parser.
 *
 * Turns quick bar texts like:
 *   "The Crown - Guinness pint £5.20"
 *   "O'Malley's IPA 16oz $6.50"
 *   "Red Lion pint of lager 4.80"
 *   "£4.90 pint of stout at The Ship"
 * into structured { venue, canonicalSku, priceMinor, currency }.
 */
import {
  matchCanonicalSkuDetailed,
} from '../mobile/src/core/engine.ts';
import type {
  CanonicalSku,
  CurrencyCode,
} from '../mobile/src/core/engine.ts';

export type ParsedPriceMessage = {
  ok: true;
  venue: string;
  canonicalSku: CanonicalSku;
  skuId: number;
  priceMinor: number;
  currency: CurrencyCode;
  matchedAlias: string;
  rawText: string;
};

export type ParsePriceError = {
  ok: false;
  error: string;
  hint: string;
  rawText: string;
};

export type ParsePriceResult = ParsedPriceMessage | ParsePriceError;

const USAGE_HINT = 'Try: "The Crown - Guinness pint £5.20" or "O\'Malley\'s IPA 16oz $6.50"';

const ZERO_DECIMAL_CURRENCIES = new Set<CurrencyCode>(['JPY', 'CZK']);

const CURRENCY_CODE_MAP: Record<string, CurrencyCode> = {
  GBP: 'GBP',
  USD: 'USD',
  EUR: 'EUR',
  CAD: 'CAD',
  AUD: 'AUD',
  JPY: 'JPY',
  CZK: 'CZK',
  PLN: 'PLN',
};

const SYMBOL_MAP: Record<string, CurrencyCode> = {
  '£': 'GBP',
  '$': 'USD',
  '€': 'EUR',
  'c$': 'CAD',
  'ca$': 'CAD',
  'a$': 'AUD',
  'au$': 'AUD',
  '¥': 'JPY',
  'kč': 'CZK',
  'zł': 'PLN',
};

type ExtractedPrice = {
  priceMinor: number;
  currency: CurrencyCode;
  start: number;
  end: number;
};

function parseAmountToMinor(numRaw: string, currency: CurrencyCode): number | null {
  const normalized = numRaw.replace(',', '.');
  const value = Number.parseFloat(normalized);
  if (!Number.isFinite(value) || value <= 0) return null;
  if (ZERO_DECIMAL_CURRENCIES.has(currency)) {
    return Math.round(value);
  }
  return Math.round(value * 100);
}

function extractPriceToken(
  text: string,
  defaultCurrency: CurrencyCode
): { found: ExtractedPrice | null; negativeError?: boolean; zeroError?: boolean } {
  // Reject explicit negative prices before matching (both -£5.20 and £-5.20)
  if (
    /(?:^|\s)-(?:C\$|CA\$|A\$|AU\$|£|\$|€|¥)?\d+(?:[.,]\d{1,2})?(?:\s|$)/i.test(text) ||
    /(?:^|\s)(?:C\$|CA\$|A\$|AU\$|£|\$|€|¥)-\d+(?:[.,]\d{1,2})?(?:\s|$)/i.test(text)
  ) {
    return { found: null, negativeError: true };
  }

  // 1. Symbol-prefixed price: £5.20, $6.50, €6,50, C$7.50, A$9.20, ¥700, Kč 65
  const symbolPrefixRe = /(?:^|[\s,;@|:(-])((?:CA\$|C\$|AU\$|A\$|£|\$|€|¥|Kč|zł))\s*(\d+(?:[.,]\d{1,2})?)(?=$|[\s,;)\-!?.])/i;
  const sp = symbolPrefixRe.exec(text);
  if (sp) {
    const currency = SYMBOL_MAP[sp[1].toLowerCase()] ?? defaultCurrency;
    const priceMinor = parseAmountToMinor(sp[2], currency);
    if (priceMinor == null) return { found: null, zeroError: true };
    const tokenStart = sp.index + sp[0].indexOf(sp[1]);
    return {
      found: {
        priceMinor,
        currency,
        start: tokenStart,
        end: sp.index + sp[0].length,
      },
    };
  }

  // 2. Code-prefixed price: GBP 5.20, USD 6.50, EUR 6,50, CAD 8.50
  const codePrefixRe = /(?:^|[\s,;@|:(-])(GBP|USD|EUR|CAD|AUD|JPY|CZK|PLN)\s*(\d+(?:[.,]\d{1,2})?)(?=$|[\s,;)\-!?.])/i;
  const cp = codePrefixRe.exec(text);
  if (cp) {
    const currency = CURRENCY_CODE_MAP[cp[1].toUpperCase()] ?? defaultCurrency;
    const priceMinor = parseAmountToMinor(cp[2], currency);
    if (priceMinor == null) return { found: null, zeroError: true };
    const tokenStart = cp.index + cp[0].indexOf(cp[1]);
    return {
      found: {
        priceMinor,
        currency,
        start: tokenStart,
        end: cp.index + cp[0].length,
      },
    };
  }

  // 3. Number followed by currency code or symbol: 5.20 GBP, 6.50$, 6,50 EUR, 65 Kč
  const codeSuffixRe = /(?:^|[\s,;@|:(-])(\d+(?:[.,]\d{1,2})?)\s*(GBP|USD|EUR|CAD|AUD|JPY|CZK|PLN|£|\$|€|¥|Kč|zł)(?=$|[\s,;)\-!?.])/i;
  const cs = codeSuffixRe.exec(text);
  if (cs) {
    const curTok = cs[2].toUpperCase();
    const currency = CURRENCY_CODE_MAP[curTok] ?? SYMBOL_MAP[cs[2].toLowerCase()] ?? defaultCurrency;
    const priceMinor = parseAmountToMinor(cs[1], currency);
    if (priceMinor == null) return { found: null, zeroError: true };
    const tokenStart = cs.index + cs[0].indexOf(cs[1]);
    return {
      found: {
        priceMinor,
        currency,
        start: tokenStart,
        end: cs.index + cs[0].length,
      },
    };
  }

  // 4. Bare decimal price not attached to a volume unit (e.g. "4.80" or "6,50", avoiding "0.5l")
  const bareDecimalRe = /(?:^|[\s,;@|:(-])(\d+[.,]\d{1,2})(?!\s*(?:oz|ml|cl|l)\b)(?=$|[\s,;)\-!?.])/gi;
  let lastBareDecimal: RegExpExecArray | null = null;
  let m: RegExpExecArray | null;
  while ((m = bareDecimalRe.exec(text)) !== null) {
    lastBareDecimal = m;
  }
  if (lastBareDecimal) {
    const priceMinor = parseAmountToMinor(lastBareDecimal[1], defaultCurrency);
    if (priceMinor == null) return { found: null, zeroError: true };
    const tokenStart = lastBareDecimal.index + lastBareDecimal[0].indexOf(lastBareDecimal[1]);
    return {
      found: {
        priceMinor,
        currency: defaultCurrency,
        start: tokenStart,
        end: lastBareDecimal.index + lastBareDecimal[0].length,
      },
    };
  }

  // 5. Bare trailing integer (e.g. "Red Lion pint of lager 6"), avoiding volume sizes like 16oz
  const trailingIntRe = /(?:^|\s)(\d{1,4})(?!\s*(?:oz|ml|cl|l)\b)\s*$/i;
  const ti = trailingIntRe.exec(text);
  if (ti) {
    const priceMinor = parseAmountToMinor(ti[1], defaultCurrency);
    if (priceMinor == null) return { found: null, zeroError: true };
    const tokenStart = ti.index + ti[0].indexOf(ti[1]);
    return {
      found: {
        priceMinor,
        currency: defaultCurrency,
        start: tokenStart,
        end: text.length,
      },
    };
  }

  return { found: null };
}

function cleanVenueName(raw: string): string {
  return raw
    .replace(/^[\s\-–—:|,@]+/, '')
    .replace(/[\s\-–—:|,@]+$/, '')
    .replace(/\s+/g, ' ')
    .trim();
}

const DRINK_LEAD_WORDS = new Set([
  'pint', 'pintt', 'half', 'glass', 'bottle', 'single', 'double', 'shot',
  'draft', 'draught', 'house', 'imported', 'craft', 'session', 'hazy', 'cold',
  'large', 'small', 'soft', 'black', 'diet', 'zero', 'of', 'a', 'an', 'the',
  '16oz', '20oz', '175ml', '250ml', '330ml', '750ml', '25ml', '50ml', '0.5l', '0.3l',
]);

function splitVenueAndDrink(
  beforePrice: string,
  afterPrice: string
): { venue: string; drinkText: string } | null {
  const left = cleanVenueName(beforePrice);
  const right = cleanVenueName(afterPrice);

  // If price sat cleanly between venue and drink (e.g. "The Ship £4.90 draught ale")
  if (left && right) {
    const leftMatch = matchCanonicalSkuDetailed(left);
    const rightMatch = matchCanonicalSkuDetailed(right);

    if (rightMatch && !leftMatch) {
      return { venue: left, drinkText: right };
    }
    if (leftMatch && !rightMatch) {
      // Handle "£4.90 pint of stout at The Ship" or "pint of stout £4.90 at The Ship"
      const rightNoAt = cleanVenueName(right.replace(/^at\s+/i, ''));
      if (rightNoAt) return { venue: rightNoAt, drinkText: left };
    }
  }

  const combined = cleanVenueName(`${left} ${right}`);
  if (!combined) return null;

  // Pattern 1: "<drink> at <venue>" (e.g. "pint of Guinness at The Ship")
  const atMatch = /^(.+?)\s+at\s+(.+)$/i.exec(combined);
  if (atMatch) {
    const maybeDrink = cleanVenueName(atMatch[1]);
    const maybeVenue = cleanVenueName(atMatch[2]);
    if (maybeVenue && matchCanonicalSkuDetailed(maybeDrink)) {
      return { venue: maybeVenue, drinkText: maybeDrink };
    }
  }

  // Pattern 2: Explicit delimiter separating venue and drink
  const delimParts = combined
    .split(/\s*(?: - | – | — |\||: | @ |, )\s*/)
    .map(cleanVenueName)
    .filter(Boolean);

  if (delimParts.length >= 2) {
    // Check which part matches a canonical SKU best
    const scored = delimParts.map((part, idx) => ({
      part,
      idx,
      match: matchCanonicalSkuDetailed(part),
    }));
    const skuParts = scored.filter((s) => s.match !== null);
    if (skuParts.length > 0) {
      // Pick the highest-scoring SKU part (prefer later part on tie because "Venue - Drink" is standard)
      skuParts.sort((a, b) => {
        const diff = (b.match?.score ?? 0) - (a.match?.score ?? 0);
        return diff !== 0 ? diff : b.idx - a.idx;
      });
      const chosenSkuIdx = skuParts[0].idx;
      const venueParts = delimParts.filter((_, idx) => idx !== chosenSkuIdx);
      const venue = cleanVenueName(venueParts.join(' '));
      if (venue) {
        return { venue, drinkText: delimParts[chosenSkuIdx] };
      }
    }
  }

  // Pattern 3: Undelimited natural message (e.g. "O'Malley's IPA 16oz" or "Red Lion pint of lager")
  // Walk backwards from the end of the token list to find where the drink phrase begins.
  const tokens = combined.split(/\s+/);
  if (tokens.length < 2) return null;

  let bestSplitIndex = -1;
  let bestScore = -Infinity;

  for (let i = tokens.length - 1; i >= 1; i--) {
    const suffix = tokens.slice(i).join(' ');
    const match = matchCanonicalSkuDetailed(suffix);
    if (!match) continue;

    // Expand left over drink modifier words ("pint", "of", "draft", "house", "double", "16oz")
    let start = i;
    while (start > 1) {
      const prevNorm = tokens[start - 1].toLowerCase().replace(/[^a-z0-9.]/g, '');
      if (DRINK_LEAD_WORDS.has(prevNorm)) {
        start -= 1;
      } else {
        break;
      }
    }

    const expandedSuffix = tokens.slice(start).join(' ');
    const expandedMatch = matchCanonicalSkuDetailed(expandedSuffix);
    if (!expandedMatch) continue;

    if (expandedMatch.score > bestScore) {
      bestScore = expandedMatch.score;
      bestSplitIndex = start;
    }
  }

  if (bestSplitIndex >= 1) {
    const venue = cleanVenueName(tokens.slice(0, bestSplitIndex).join(' '));
    const drinkText = cleanVenueName(tokens.slice(bestSplitIndex).join(' '));
    if (venue && drinkText) {
      // Guard against splitting a standalone drink phrase (e.g. "Guinness pint" -> venue "Guinness", drink "pint")
      const fullMatch = matchCanonicalSkuDetailed(combined);
      const splitMatch = matchCanonicalSkuDetailed(drinkText);
      if (fullMatch && splitMatch && fullMatch.score > splitMatch.score) {
        return null;
      }
      return { venue, drinkText };
    }
  }

  return null;
}

/**
 * Parses a casual bar price message into structured data.
 */
export function parseQuickPriceMessage(
  rawInput: string,
  options?: { defaultCurrency?: CurrencyCode }
): ParsePriceResult {
  const rawText = typeof rawInput === 'string' ? rawInput.trim() : '';
  const defaultCurrency = options?.defaultCurrency ?? 'GBP';

  if (!rawText) {
    return {
      ok: false,
      error: 'Empty message.',
      hint: USAGE_HINT,
      rawText,
    };
  }

  const priceLookup = extractPriceToken(rawText, defaultCurrency);
  if (priceLookup.negativeError) {
    return {
      ok: false,
      error: 'Price must be positive.',
      hint: USAGE_HINT,
      rawText,
    };
  }
  if (priceLookup.zeroError) {
    return {
      ok: false,
      error: 'Price must be greater than zero.',
      hint: USAGE_HINT,
      rawText,
    };
  }
  if (!priceLookup.found) {
    return {
      ok: false,
      error: 'Could not find a drink price in your message.',
      hint: USAGE_HINT,
      rawText,
    };
  }

  const beforePrice = rawText.slice(0, priceLookup.found.start);
  const afterPrice = rawText.slice(priceLookup.found.end);
  const split = splitVenueAndDrink(beforePrice, afterPrice);

  if (!split) {
    const anySku = matchCanonicalSkuDetailed(`${beforePrice} ${afterPrice}`);
    if (!anySku) {
      return {
        ok: false,
        error: 'Could not match a known drink SKU (e.g. Guinness pint, IPA 16oz, house red).',
        hint: USAGE_HINT,
        rawText,
      };
    }
    return {
      ok: false,
      error: 'Could not find a venue name in your message.',
      hint: USAGE_HINT,
      rawText,
    };
  }

  const skuMatch = matchCanonicalSkuDetailed(split.drinkText);
  if (!skuMatch) {
    return {
      ok: false,
      error: `Could not match "${split.drinkText}" to a canonical drink SKU.`,
      hint: USAGE_HINT,
      rawText,
    };
  }

  return {
    ok: true,
    venue: split.venue,
    canonicalSku: skuMatch.sku,
    skuId: skuMatch.sku.id,
    priceMinor: priceLookup.found.priceMinor,
    currency: priceLookup.found.currency,
    matchedAlias: skuMatch.matchedAlias,
    rawText,
  };
}
