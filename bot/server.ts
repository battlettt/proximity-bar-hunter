/**
 * Zero-dependency Node HTTP server for the Quick-Price Capture Bot and JSON API.
 *
 * Endpoints:
 *   GET  /health
 *   GET  /api/skus
 *   GET  /api/nearby?lat=...&lng=...&skuId=...&sku=...&radiusM=...&capMinor=...&sortBy=...
 *   POST /api/report
 *   POST /webhooks/telegram
 *   POST /webhooks/sms
 */
import http from 'node:http';
import { pathToFileURL } from 'node:url';

import { getSkuById, matchCanonicalSku } from '../mobile/src/core/engine.ts';
import type { CurrencyCode } from '../mobile/src/core/engine.ts';
import { parseQuickPriceMessage } from './parser.ts';
import {
  buildTwimlReply,
  formatHelpReply,
  formatNearbyReply,
  formatReportReply,
} from './replies.ts';
import { PriceStore } from './store.ts';

const MAX_BODY_BYTES = 64 * 1024;

export type BotServerOptions = {
  store?: PriceStore;
  defaultCurrency?: CurrencyCode;
};

type TelegramUpdate = {
  update_id?: number;
  message?: {
    message_id?: number;
    chat?: { id?: number | string };
    from?: { id?: number | string; username?: string };
    text?: string;
    location?: { latitude: number; longitude: number };
  };
};

function sendJson(res: http.ServerResponse, status: number, body: unknown): void {
  const payload = JSON.stringify(body);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
  });
  res.end(payload);
}

function sendXml(res: http.ServerResponse, status: number, xml: string): void {
  res.writeHead(status, {
    'Content-Type': 'text/xml; charset=utf-8',
  });
  res.end(xml);
}

function readRawBody(req: http.IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let total = 0;

    req.on('data', (chunk: Buffer) => {
      total += chunk.length;
      if (total > MAX_BODY_BYTES) {
        reject(new Error('PAYLOAD_TOO_LARGE'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

function parseOptionalNumber(value: string | null): number | undefined {
  if (value == null || value === '') return undefined;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}

function handleCommandOrPriceText(
  text: string,
  meta: {
    store: PriceStore;
    defaultCurrency: CurrencyCode;
    reportedBy: string;
    source: 'telegram' | 'sms' | 'api';
    lat?: number;
    lng?: number;
  }
): { ok: boolean; reply: string; reportResult?: ReturnType<PriceStore['recordReport']> } {
  const trimmed = text.trim();
  if (!trimmed || /^\/?(start|help)\b/i.test(trimmed)) {
    return { ok: true, reply: formatHelpReply() };
  }

  const nearbyMatch = /^\/?nearby(?:\s+(.+))?$/i.exec(trimmed);
  if (nearbyMatch) {
    const query = nearbyMatch[1]?.trim() || 'lager';
    const sku = matchCanonicalSku(query);
    if (!sku) {
      return {
        ok: false,
        reply: `Unknown drink "${query}". Try "/nearby guinness", "/nearby ipa", or "/nearby house red".`,
      };
    }
    const nearby = meta.store.getNearby({
      lat: meta.lat,
      lng: meta.lng,
      skuId: sku.id,
      sortBy: 'price',
    });
    return {
      ok: true,
      reply: formatNearbyReply(nearby.sku, nearby.stats, nearby.venues, meta.defaultCurrency),
    };
  }

  const parsed = parseQuickPriceMessage(trimmed, { defaultCurrency: meta.defaultCurrency });
  if (!parsed.ok) {
    return {
      ok: false,
      reply: `${parsed.error} ${parsed.hint}`,
    };
  }

  const reportResult = meta.store.recordReport({
    venueName: parsed.venue,
    skuId: parsed.skuId,
    priceMinor: parsed.priceMinor,
    currency: parsed.currency,
    reportedBy: meta.reportedBy,
    source: meta.source,
    lat: meta.lat,
    lng: meta.lng,
  });

  return {
    ok: true,
    reply: formatReportReply(reportResult),
    reportResult,
  };
}

export function createBotServer(options?: BotServerOptions) {
  const store = options?.store ?? new PriceStore();
  const defaultCurrency: CurrencyCode = options?.defaultCurrency ?? 'GBP';

  const server = http.createServer(async (req, res) => {
    const method = req.method ?? 'GET';
    const url = new URL(req.url ?? '/', 'http://localhost');
    const pathname = url.pathname;

    if (method === 'OPTIONS') {
      res.writeHead(204, {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type',
      });
      res.end();
      return;
    }

    try {
      if (method === 'GET' && pathname === '/health') {
        sendJson(res, 200, {
          ok: true,
          skus: store.listSkus().length,
          venues: store.listVenues().length,
          reports: store.listReports().length,
        });
        return;
      }

      if (method === 'GET' && pathname === '/api/skus') {
        sendJson(res, 200, { skus: store.listSkus() });
        return;
      }

      if (method === 'GET' && pathname === '/api/nearby') {
        const skuParam = url.searchParams.get('sku');
        const skuIdParam = parseOptionalNumber(url.searchParams.get('skuId'));
        let skuId = skuIdParam;

        if (skuId == null && skuParam) {
          const matched = matchCanonicalSku(skuParam);
          if (!matched) {
            sendJson(res, 400, { ok: false, error: `Unknown drink SKU: "${skuParam}".` });
            return;
          }
          skuId = matched.id;
        }
        skuId = skuId ?? 1;
        if (!getSkuById(skuId)) {
          sendJson(res, 400, { ok: false, error: `Unknown SKU id: ${skuId}.` });
          return;
        }

        const lat = parseOptionalNumber(url.searchParams.get('lat'));
        const lng = parseOptionalNumber(url.searchParams.get('lng'));
        const radiusM = parseOptionalNumber(url.searchParams.get('radiusM'));
        const capMinor = parseOptionalNumber(url.searchParams.get('capMinor'));
        const sortBy = url.searchParams.get('sortBy') === 'price' ? 'price' : 'distance';
        const curParam = url.searchParams.get('currency')?.toUpperCase() as CurrencyCode | undefined;

        const result = store.getNearby({
          lat,
          lng,
          skuId,
          radiusM,
          capMinor: capMinor ?? null,
          sortBy,
          currency: curParam,
        });

        sendJson(res, 200, result);
        return;
      }

      if (method === 'POST' && pathname === '/api/report') {
        const raw = await readRawBody(req);
        let body: Record<string, unknown>;
        try {
          body = JSON.parse(raw || '{}') as Record<string, unknown>;
        } catch {
          sendJson(res, 400, { ok: false, error: 'Invalid JSON body.' });
          return;
        }

        const lat = typeof body.lat === 'number' ? body.lat : undefined;
        const lng = typeof body.lng === 'number' ? body.lng : undefined;
        const reportedBy = typeof body.reportedBy === 'string' ? body.reportedBy : 'api-user';
        const source =
          body.source === 'user' || body.source === 'telegram' || body.source === 'sms'
            ? body.source
            : 'api';

        // Support casual quick-capture text via { text: "The Crown - Guinness pint £5.20" }
        if (typeof body.text === 'string') {
          const parsed = parseQuickPriceMessage(body.text, { defaultCurrency });
          if (!parsed.ok) {
            sendJson(res, 400, parsed);
            return;
          }
          const result = store.recordReport({
            venueName: parsed.venue,
            skuId: parsed.skuId,
            priceMinor: parsed.priceMinor,
            currency: parsed.currency,
            reportedBy,
            source,
            lat,
            lng,
          });
          sendJson(res, 201, {
            ok: true,
            ...result,
            reply: formatReportReply(result),
          });
          return;
        }

        // Structured JSON payload
        let skuId = typeof body.skuId === 'number' ? body.skuId : undefined;
        if (skuId == null && typeof body.sku === 'string') {
          skuId = matchCanonicalSku(body.sku)?.id;
        }
        const priceMinor = typeof body.priceMinor === 'number' ? Math.round(body.priceMinor) : NaN;
        const currency = (
          typeof body.currency === 'string' ? body.currency.toUpperCase() : defaultCurrency
        ) as CurrencyCode;

        if (!skuId || !getSkuById(skuId) || !Number.isInteger(priceMinor) || priceMinor <= 0) {
          sendJson(res, 400, {
            ok: false,
            error: 'Provide either { text } or { venueName|venueId, skuId|sku, priceMinor, currency } with a valid SKU and positive priceMinor.',
          });
          return;
        }

        const venueId = typeof body.venueId === 'string' && body.venueId.trim() ? body.venueId.trim() : undefined;
        const venueName = typeof body.venueName === 'string' && body.venueName.trim() ? body.venueName.trim() : undefined;
        if (!venueId && !venueName) {
          sendJson(res, 400, {
            ok: false,
            error: 'Either venueId or venueName is required.',
          });
          return;
        }

        const result = store.recordReport({
          venueId,
          venueName,
          skuId,
          priceMinor,
          currency,
          reportedBy,
          source,
          lat,
          lng,
        });

        sendJson(res, 201, {
          ok: true,
          ...result,
          reply: formatReportReply(result),
        });
        return;
      }

      if (method === 'POST' && pathname === '/webhooks/telegram') {
        const raw = await readRawBody(req);
        let update: TelegramUpdate;
        try {
          update = JSON.parse(raw || '{}') as TelegramUpdate;
        } catch {
          sendJson(res, 400, { ok: false, error: 'Invalid Telegram update JSON.' });
          return;
        }

        const msg = update.message;
        const chatId = msg?.chat?.id;
        if (chatId == null) {
          sendJson(res, 200, { ok: true, ignored: true });
          return;
        }

        const text = msg?.text ?? '';
        const reportedBy = msg?.from?.username
          ? `tg:${msg.from.username}`
          : `tg:${msg?.from?.id ?? chatId}`;

        const outcome = handleCommandOrPriceText(text, {
          store,
          defaultCurrency,
          reportedBy,
          source: 'telegram',
          lat: msg?.location?.latitude,
          lng: msg?.location?.longitude,
        });

        // Telegram Bot API supports direct webhook response payloads with method: "sendMessage"
        sendJson(res, 200, {
          method: 'sendMessage',
          chat_id: chatId,
          text: outcome.reply,
          ok: outcome.ok,
          verdict: outcome.reportResult?.verdict ?? null,
        });
        return;
      }

      if (method === 'POST' && pathname === '/webhooks/sms') {
        const raw = await readRawBody(req);
        const contentType = (req.headers['content-type'] ?? '').toLowerCase();

        let smsBody = '';
        let fromNumber = 'sms:unknown';

        if (contentType.includes('application/json')) {
          try {
            const parsed = JSON.parse(raw || '{}') as { Body?: string; From?: string };
            smsBody = parsed.Body ?? '';
            fromNumber = parsed.From ? `sms:${parsed.From}` : fromNumber;
          } catch {
            sendXml(res, 400, buildTwimlReply('Invalid SMS webhook payload.'));
            return;
          }
        } else {
          const form = new URLSearchParams(raw);
          smsBody = form.get('Body') ?? '';
          const from = form.get('From');
          if (from) fromNumber = `sms:${from}`;
        }

        const outcome = handleCommandOrPriceText(smsBody, {
          store,
          defaultCurrency,
          reportedBy: fromNumber,
          source: 'sms',
        });

        sendXml(res, 200, buildTwimlReply(outcome.reply));
        return;
      }

      sendJson(res, 404, { ok: false, error: `Not found: ${method} ${pathname}` });
    } catch (err) {
      if (err instanceof Error && err.message === 'PAYLOAD_TOO_LARGE') {
        sendJson(res, 413, { ok: false, error: 'Payload too large.' });
        return;
      }
      const message = err instanceof Error ? err.message : 'Internal server error.';
      sendJson(res, 500, { ok: false, error: message });
    }
  });

  return { server, store };
}

const isDirectRun =
  process.argv[1] != null && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isDirectRun) {
  const port = Number(process.env.PORT ?? 8787);
  const dataFile = process.env.PBH_DATA_FILE || null;
  const defaultCurrency = (process.env.PBH_CURRENCY?.toUpperCase() || 'GBP') as CurrencyCode;
  const store = new PriceStore({ filePath: dataFile });
  const { server } = createBotServer({ store, defaultCurrency });

  server.listen(port, () => {
    console.log(`Proximity Bar Hunter Quick-Price Bot listening on http://localhost:${port}`);
    console.log('Routes: GET /health, GET /api/nearby, POST /api/report, POST /webhooks/telegram, POST /webhooks/sms');
  });
}
