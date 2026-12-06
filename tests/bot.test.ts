import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import type { AddressInfo } from 'node:net';

import { createBotServer } from '../bot/server.ts';
import { PriceStore } from '../bot/store.ts';
import { buildTwimlReply } from '../bot/replies.ts';
import { fetchNearbyFromApi, submitReportToApi } from '../mobile/src/api/client.ts';

describe('PriceStore persistence and append-only invariants', () => {
  it('appends observations without mutating prior reports and persists atomically to JSON', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pbh-store-'));
    const dataFile = path.join(tmpDir, 'prices.json');

    try {
      const storeA = new PriceStore({ filePath: dataFile, seed: true });
      const initialCount = storeA.listReports().length;

      const r1 = storeA.recordReport({
        venueName: 'Crown', // fuzzy matches seeded "The Crown"
        skuId: 3,
        priceMinor: 510,
        currency: 'GBP',
        source: 'telegram',
      });
      assert.equal(r1.isNewVenue, false);
      assert.equal(r1.venue.name, 'The Crown');
      assert.equal(storeA.listReports().length, initialCount + 1);

      const r2 = storeA.recordReport({
        venueName: 'Brand New Taproom',
        skuId: 3,
        priceMinor: 890,
        currency: 'GBP',
        source: 'sms',
      });
      assert.equal(r2.isNewVenue, true);
      assert.equal(r2.verdict, 'tourist_trap');
      assert.ok(r2.cheapestNearby && (r2.cheapestNearby.priceMinor ?? Infinity) < 890);

      // Reload from disk in a fresh PriceStore instance
      const storeB = new PriceStore({ filePath: dataFile });
      assert.equal(storeB.listReports().length, initialCount + 2);
      assert.ok(storeB.findVenueByName('Brand New Taproom'));
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});

describe('Quick-Price Bot HTTP server live round-trips', () => {
  let baseUrl = '';
  let closeServer: () => Promise<void>;

  before(async () => {
    const store = new PriceStore({ seed: true });
    const { server } = createBotServer({ store, defaultCurrency: 'GBP' });
    await new Promise<void>((resolve) => {
      server.listen(0, '127.0.0.1', () => resolve());
    });
    const addr = server.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${addr.port}`;
    closeServer = () =>
      new Promise<void>((resolve, reject) => {
        server.close((err) => (err ? reject(err) : resolve()));
      });
  });

  after(async () => {
    await closeServer();
  });

  it('serves GET /health and GET /api/skus', async () => {
    const healthRes = await fetch(`${baseUrl}/health`);
    assert.equal(healthRes.status, 200);
    const health = (await healthRes.json()) as { ok: boolean; skus: number; venues: number; reports: number };
    assert.equal(health.ok, true);
    assert.equal(health.skus, 15);
    assert.ok(health.venues >= 8);
    assert.ok(health.reports >= 24);

    const skusRes = await fetch(`${baseUrl}/api/skus`);
    assert.equal(skusRes.status, 200);
    const skusBody = (await skusRes.json()) as { skus: Array<{ id: number }> };
    assert.equal(skusBody.skus.length, 15);
  });

  it('serves GET /api/nearby by sku alias, capMinor filter, and rejects unknown SKUs with 400', async () => {
    const res = await fetch(`${baseUrl}/api/nearby?sku=guinness&sortBy=price&capMinor=550`);
    assert.equal(res.status, 200);
    const body = (await res.json()) as {
      sku: { id: number };
      stats: { medianMinor: number };
      venues: Array<{ priceMinor: number | null }>;
    };
    assert.equal(body.sku.id, 3);
    assert.ok(body.stats.medianMinor > 0);
    assert.ok(body.venues.length > 0);
    for (const v of body.venues) {
      if (v.priceMinor != null) {
        assert.ok(v.priceMinor <= 550);
      }
    }

    const badAlias = await fetch(`${baseUrl}/api/nearby?sku=unicornjuice`);
    assert.equal(badAlias.status, 400);

    const badId = await fetch(`${baseUrl}/api/nearby?skuId=999`);
    assert.equal(badId.status, 400);
  });

  it('accepts POST /api/report in both casual text and structured JSON formats', async () => {
    const casualRes = await fetch(`${baseUrl}/api/report`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: 'The Crown - Guinness pint £5.20' }),
    });
    assert.equal(casualRes.status, 201);
    const casual = (await casualRes.json()) as {
      ok: boolean;
      venue: { name: string };
      report: { priceMinor: number; currency: string };
      reply: string;
    };
    assert.equal(casual.ok, true);
    assert.equal(casual.venue.name, 'The Crown');
    assert.equal(casual.report.priceMinor, 520);
    assert.match(casual.reply, /Logged: The Crown/);

    const structuredRes = await fetch(`${baseUrl}/api/report`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        venueName: 'Mayfair Gold Bar',
        skuId: 3,
        priceMinor: 920,
        currency: 'GBP',
      }),
    });
    assert.equal(structuredRes.status, 201);
    const structured = (await structuredRes.json()) as { ok: boolean; verdict: string; reply: string };
    assert.equal(structured.ok, true);
    assert.equal(structured.verdict, 'tourist_trap');
    assert.match(structured.reply, /TOURIST TRAP/);
    assert.match(structured.reply, /Cheaper nearby:/);

    // Validation errors return 400 cleanly
    const badJson = await fetch(`${baseUrl}/api/report`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{not-json',
    });
    assert.equal(badJson.status, 400);

    const missingVenue = await fetch(`${baseUrl}/api/report`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ skuId: 1, priceMinor: 500, currency: 'GBP' }),
    });
    assert.equal(missingVenue.status, 400);
  });

  it('handles POST /webhooks/telegram for price logging, /nearby, /help, and invalid input', async () => {
    const logRes = await fetch(`${baseUrl}/webhooks/telegram`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        update_id: 1001,
        message: {
          message_id: 1,
          chat: { id: 424242 },
          from: { id: 7, username: 'pintscout' },
          text: 'The Ship - Guinness pint £4.40',
        },
      }),
    });
    assert.equal(logRes.status, 200);
    const logBody = (await logRes.json()) as {
      method: string;
      chat_id: number;
      text: string;
      ok: boolean;
      verdict: string;
    };
    assert.equal(logBody.method, 'sendMessage');
    assert.equal(logBody.chat_id, 424242);
    assert.equal(logBody.ok, true);
    assert.equal(logBody.verdict, 'deal');
    assert.match(logBody.text, /Logged: The Ship/);
    assert.match(logBody.text, /DEAL/);

    const nearbyRes = await fetch(`${baseUrl}/webhooks/telegram`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        message: { chat: { id: 424242 }, text: '/nearby guinness' },
      }),
    });
    const nearbyBody = (await nearbyRes.json()) as { ok: boolean; text: string };
    assert.equal(nearbyBody.ok, true);
    assert.match(nearbyBody.text, /Nearby Pint of stout/);

    const helpRes = await fetch(`${baseUrl}/webhooks/telegram`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        message: { chat: { id: 424242 }, text: '/help' },
      }),
    });
    const helpBody = (await helpRes.json()) as { ok: boolean; text: string };
    assert.equal(helpBody.ok, true);
    assert.match(helpBody.text, /Quick-Price Bot/);

    const invalidRes = await fetch(`${baseUrl}/webhooks/telegram`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        message: { chat: { id: 424242 }, text: 'just chatting no price' },
      }),
    });
    const invalidBody = (await invalidRes.json()) as { ok: boolean; text: string };
    assert.equal(invalidBody.ok, false);
    assert.match(invalidBody.text, /Try:/);

    const ignoredRes = await fetch(`${baseUrl}/webhooks/telegram`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ update_id: 9999 }),
    });
    const ignoredBody = (await ignoredRes.json()) as { ok: boolean; ignored: boolean };
    assert.equal(ignoredBody.ignored, true);
  });

  it('handles POST /webhooks/sms with valid XML-escaped Twilio TwiML', async () => {
    const form = new URLSearchParams({
      From: '+447700900123',
      Body: "Fox & Hound - Guinness pint £4.50",
    });

    const smsRes = await fetch(`${baseUrl}/webhooks/sms`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: form.toString(),
    });
    assert.equal(smsRes.status, 200);
    assert.match(smsRes.headers.get('content-type') ?? '', /text\/xml/);

    const xml = await smsRes.text();
    assert.ok(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?><Response><Message>'));
    assert.ok(xml.endsWith('</Message></Response>'));
    assert.match(xml, /Fox &amp; Hound/);
    assert.match(xml, /£4\.50/);

    // Verify the SMS-submitted venue is now visible in GET /api/nearby
    const checkNearby = await fetch(`${baseUrl}/api/nearby?sku=guinness&sortBy=price`);
    const nearbyData = (await checkNearby.json()) as { venues: Array<{ name: string; priceMinor: number | null }> };
    assert.ok(nearbyData.venues.some((v) => v.name === 'Fox & Hound' && v.priceMinor === 450));

    // Verify TwiML XML escaper handles all special characters
    const escaped = buildTwimlReply(`5 < 6 & "quote" 'single' > 4`);
    assert.match(escaped, /&lt;/);
    assert.match(escaped, /&gt;/);
    assert.match(escaped, /&amp;/);
    assert.match(escaped, /&quot;/);
    assert.match(escaped, /&apos;/);
  });

  it('executes bot/cli.ts cleanly for --parse, --nearby, and exits non-zero on invalid input', () => {
    const repoRoot = path.resolve(import.meta.dirname, '..');
    const out = execFileSync(process.execPath, ['bot/cli.ts', '--parse', 'The Crown - Guinness pint £5.20'], {
      cwd: repoRoot,
      encoding: 'utf8',
    });
    const parsed = JSON.parse(out) as { venue: string; skuId: number; priceMinor: number; currency: string };
    assert.equal(parsed.venue, 'The Crown');
    assert.equal(parsed.skuId, 3);
    assert.equal(parsed.priceMinor, 520);
    assert.equal(parsed.currency, 'GBP');

    const nearbyOut = execFileSync(process.execPath, ['bot/cli.ts', '--nearby', '--json', 'guinness'], {
      cwd: repoRoot,
      encoding: 'utf8',
    });
    const nearbyParsed = JSON.parse(nearbyOut) as { sku: { id: number }; venues: unknown[] };
    assert.equal(nearbyParsed.sku.id, 3);
    assert.ok(nearbyParsed.venues.length > 0);

    assert.throws(() => {
      execFileSync(process.execPath, ['bot/cli.ts', 'nonsense without price'], {
        cwd: repoRoot,
        stdio: 'pipe',
      });
    });
  });

  it('connects mobile API client directly to the live bot server and handles CORS/404', async () => {
    const submitted = await submitReportToApi(
      {
        venueName: 'The Lantern Tap',
        skuId: 1,
        priceMinor: 430,
        currency: 'GBP',
        lat: 51.5136,
        lng: -0.1365,
      },
      baseUrl
    );
    assert.ok(submitted);
    assert.equal(submitted.ok, true);
    assert.equal(submitted.verdict, 'deal');

    const nearby = await fetchNearbyFromApi({ lat: 51.5136, lng: -0.1365 }, 1, {
      radiusM: 1500,
      apiBase: baseUrl,
    });
    assert.ok(nearby);
    assert.equal(nearby.sku.id, 1);
    assert.ok(nearby.venues.some((v) => v.name === 'The Lantern Tap' && v.priceMinor === 430));

    const optRes = await fetch(`${baseUrl}/api/nearby`, { method: 'OPTIONS' });
    assert.equal(optRes.status, 204);
    assert.equal(optRes.headers.get('access-control-allow-origin'), '*');

    const notFound = await fetch(`${baseUrl}/does-not-exist`);
    assert.equal(notFound.status, 404);
  });

  it('handles SMS JSON webhook and /nearby SMS command', async () => {
    const res = await fetch(`${baseUrl}/webhooks/sms`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ From: '+15551234567', Body: '/nearby lager' }),
    });
    assert.equal(res.status, 200);
    const xml = await res.text();
    assert.match(xml, /<Response><Message>Nearby Pint of lager/);
  });
});
