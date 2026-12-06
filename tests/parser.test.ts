import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { parseQuickPriceMessage } from '../bot/parser.ts';

describe('Quick-Price casual message parser', () => {
  it('parses classic delimiter format "The Crown - Guinness pint £5.20"', () => {
    const res = parseQuickPriceMessage('The Crown - Guinness pint £5.20');
    assert.equal(res.ok, true);
    if (!res.ok) return;
    assert.equal(res.venue, 'The Crown');
    assert.equal(res.skuId, 3);
    assert.equal(res.priceMinor, 520);
    assert.equal(res.currency, 'GBP');
  });

  it('parses undelimited natural bar texts with apostrophes and volume tokens', () => {
    const res = parseQuickPriceMessage("O'Malley's IPA 16oz $6.50");
    assert.equal(res.ok, true);
    if (!res.ok) return;
    assert.equal(res.venue, "O'Malley's");
    assert.equal(res.skuId, 2);
    assert.equal(res.priceMinor, 650);
    assert.equal(res.currency, 'USD');
  });

  it('parses bare decimal and bare integer prices using defaultCurrency', () => {
    const dec = parseQuickPriceMessage('Red Lion pint of lager 4.80');
    assert.equal(dec.ok, true);
    if (dec.ok) {
      assert.equal(dec.venue, 'Red Lion');
      assert.equal(dec.skuId, 1);
      assert.equal(dec.priceMinor, 480);
      assert.equal(dec.currency, 'GBP');
    }

    const intPrice = parseQuickPriceMessage('Red Lion pint of lager 6', { defaultCurrency: 'EUR' });
    assert.equal(intPrice.ok, true);
    if (intPrice.ok) {
      assert.equal(intPrice.venue, 'Red Lion');
      assert.equal(intPrice.priceMinor, 600);
      assert.equal(intPrice.currency, 'EUR');
    }
  });

  it('parses price-first and price-middle word orders', () => {
    const first = parseQuickPriceMessage('£4.90 pint of stout at The Ship');
    assert.equal(first.ok, true);
    if (first.ok) {
      assert.equal(first.venue, 'The Ship');
      assert.equal(first.skuId, 3);
      assert.equal(first.priceMinor, 490);
      assert.equal(first.currency, 'GBP');
    }

    const middle = parseQuickPriceMessage('The Ship £4.90 draught ale');
    assert.equal(middle.ok, true);
    if (middle.ok) {
      assert.equal(middle.venue, 'The Ship');
      assert.equal(middle.skuId, 2);
      assert.equal(middle.priceMinor, 490);
    }
  });

  it('handles multiple currencies, European decimal commas, and zero-decimal currencies', () => {
    const eur = parseQuickPriceMessage('Cafe Central: Aperol Spritz €6,50');
    assert.equal(eur.ok, true);
    if (eur.ok) {
      assert.equal(eur.venue, 'Cafe Central');
      assert.equal(eur.skuId, 10);
      assert.equal(eur.priceMinor, 650);
      assert.equal(eur.currency, 'EUR');
    }

    const cad = parseQuickPriceMessage('Queen West Pub | Craft IPA C$8.25');
    assert.equal(cad.ok, true);
    if (cad.ok) {
      assert.equal(cad.venue, 'Queen West Pub');
      assert.equal(cad.skuId, 2);
      assert.equal(cad.priceMinor, 825);
      assert.equal(cad.currency, 'CAD');
    }

    const jpy = parseQuickPriceMessage('Shinjuku Izakaya - draught lager ¥700');
    assert.equal(jpy.ok, true);
    if (jpy.ok) {
      assert.equal(jpy.venue, 'Shinjuku Izakaya');
      assert.equal(jpy.skuId, 1);
      assert.equal(jpy.priceMinor, 700);
      assert.equal(jpy.currency, 'JPY');
    }

    const czk = parseQuickPriceMessage('U Fleku|pilsner 65 Kč');
    assert.equal(czk.ok, true);
    if (czk.ok) {
      assert.equal(czk.venue, 'U Fleku');
      assert.equal(czk.skuId, 1);
      assert.equal(czk.priceMinor, 65);
      assert.equal(czk.currency, 'CZK');
    }

    const suffixCode = parseQuickPriceMessage('The Fox & Measure - house red 6.20 GBP');
    assert.equal(suffixCode.ok, true);
    if (suffixCode.ok) {
      assert.equal(suffixCode.venue, 'The Fox & Measure');
      assert.equal(suffixCode.skuId, 5);
      assert.equal(suffixCode.priceMinor, 620);
      assert.equal(suffixCode.currency, 'GBP');
    }

    const prefixCode = parseQuickPriceMessage('Bar Luna - Negroni USD 14.00');
    assert.equal(prefixCode.ok, true);
    if (prefixCode.ok) {
      assert.equal(prefixCode.venue, 'Bar Luna');
      assert.equal(prefixCode.skuId, 11);
      assert.equal(prefixCode.priceMinor, 1400);
      assert.equal(prefixCode.currency, 'USD');
    }
  });

  it('rejects empty, negative, zero, missing-price, unknown-drink, and missing-venue inputs', () => {
    const empty = parseQuickPriceMessage('   ');
    assert.equal(empty.ok, false);

    const neg1 = parseQuickPriceMessage('The Crown - Guinness pint -£5.20');
    assert.equal(neg1.ok, false);
    if (!neg1.ok) assert.match(neg1.error, /positive/i);

    const neg2 = parseQuickPriceMessage('The Crown - Guinness pint £-5.20');
    assert.equal(neg2.ok, false);
    if (!neg2.ok) assert.match(neg2.error, /positive/i);

    const zero = parseQuickPriceMessage('The Crown - Guinness pint £0.00');
    assert.equal(zero.ok, false);
    if (!zero.ok) assert.match(zero.error, /greater than zero/i);

    const noPrice = parseQuickPriceMessage('The Crown - Guinness pint');
    assert.equal(noPrice.ok, false);
    if (!noPrice.ok) assert.match(noPrice.error, /price/i);

    const unknownDrink = parseQuickPriceMessage('The Crown - unicorn elixir £5.20');
    assert.equal(unknownDrink.ok, false);
    if (!unknownDrink.ok) assert.match(unknownDrink.error, /SKU/i);

    const noVenue = parseQuickPriceMessage('Guinness pint £5.20');
    assert.equal(noVenue.ok, false);
    if (!noVenue.ok) assert.match(noVenue.error, /venue/i);
  });
});
