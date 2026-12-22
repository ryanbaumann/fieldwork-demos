import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { fileURLToPath, URL } from 'node:url';
import {
  allowedGeminiModels,
  allowedPhotoTarget,
  aiInteractionsTarget,
  aiTarget,
  DEFAULT_MAX_PHOTO_BYTES,
  extractRawPathname,
  fetchPhotoWithBoundedRedirects,
  gmpTarget,
  GMP_SOLUTION_ID,
  hasDotSegment,
  isGmpImageRoute,
  normalizeRasterImageMime,
  readCappedResponseBody,
  selectGeminiCredential,
  upstreamHeaders,
  validateGeminiCredential,
  validateMcpRpcRequest,
// @ts-expect-error Shared server-side JavaScript proxy helpers intentionally have no declaration file.
} from './server/lib.mjs';

const API_PREFIX = '/api/real-world-reasoning-agent';
const REQUEST_BODY_CAP_BYTES = 1024 * 1024;
const MAX_DEV_RESPONSE_BYTES = 16 * 1024 * 1024;
const DEV_PROXY_TIMEOUT_MS = 60_000;
const DEV_VIDEO_TIMEOUT_MS = 300_000;
const SAFE_UPSTREAM_RESPONSE_HEADERS = [
  'content-type',
  'cache-control',
  'etag',
  'last-modified',
  'content-disposition',
  'mcp-session-id',
  'retry-after',
];

async function readRequestBody(req: IncomingMessage, cap = REQUEST_BODY_CAP_BYTES): Promise<Buffer> {
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += buf.length;
    if (total > cap) throw new Error('body_too_large');
    chunks.push(buf);
  }
  return Buffer.concat(chunks);
}

function sendPlain(res: ServerResponse, status: number, message: string) {
  res.writeHead(status, {
    'content-type': 'text/plain; charset=utf-8',
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
  });
  res.end(message);
}

function sendJson(res: ServerResponse, status: number, value: unknown) {
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'x-content-type-options': 'nosniff',
  });
  res.end(JSON.stringify(value));
}

const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '[::1]']);

function isSameOriginOrLoopbackDevRequest(req: IncomingMessage): boolean {
  const secFetchSite = String(req.headers['sec-fetch-site'] || '').toLowerCase();
  if (secFetchSite === 'cross-site') return false;
  const originHeader = req.headers.origin;
  if (originHeader === 'null') return false;
  const reqHost = req.headers.host;
  const source = originHeader || req.headers.referer;
  if (!source) return true;
  try {
    const parsed = new URL(source);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
    return LOOPBACK_HOSTS.has(parsed.hostname) || (Boolean(reqHost) && parsed.host === reqHost);
  } catch {
    return false;
  }
}

function isJsonContentType(req: IncomingMessage): boolean {
  const ct = String(req.headers['content-type'] || '').split(';', 1)[0].trim().toLowerCase();
  return ct === 'application/json';
}

function safeUpstreamHeaders(headers: Headers): Record<string, string> {
  const out: Record<string, string> = { 'x-content-type-options': 'nosniff' };
  for (const name of SAFE_UPSTREAM_RESPONSE_HEADERS) {
    const value = headers.get(name);
    if (value) out[name] = value;
  }
  return out;
}

// Dev-only hardened proxies for CORS-blocked Google REST APIs and Gemini.
// Production uses server/index.mjs (or the hosting gateway) so server-only keys
// are never bundled into the client.
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const gmpKey = (env.GMP_SERVER_API_KEY ?? env.GMP_SERVER_KEY ?? '').trim();
  const gmpMcpKey = (env.GMP_MCP_KEY ?? env.RWR_GMP_MCP_KEY ?? '').trim() || gmpKey;
  const geminiKey = (env.GEMINI_API_KEY ?? env.GEMINI_KEY ?? '').trim();
  const allowedModels: Set<string> = allowedGeminiModels(env.GENAI_EXTRA_MODELS ?? '');

  async function forwardUpstream(
    req: IncomingMessage,
    res: ServerResponse,
    target: URL,
    opts: {
      buffer?: Buffer;
      rawHeaders?: Record<string, string>;
      headers?: Record<string, string>;
      timeoutMs?: number;
      expectRasterImage?: boolean;
      maxBytes?: number;
    } = {},
  ) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), opts.timeoutMs ?? DEV_PROXY_TIMEOUT_MS);
    try {
      const bodyBuf = opts.buffer !== undefined
        ? opts.buffer
        : (req.method === 'GET' || req.method === 'HEAD' ? undefined : await readRequestBody(req));
      const hdrs = opts.rawHeaders ?? { ...upstreamHeaders(req.headers, target), ...opts.headers };
      const up = await fetch(target, {
        method: req.method,
        headers: hdrs,
        body: bodyBuf ? new Uint8Array(bodyBuf) : undefined,
        redirect: 'manual',
        signal: controller.signal,
      });

      if (opts.expectRasterImage && up.ok) {
        const safeMime = normalizeRasterImageMime(up.headers.get('content-type') || '');
        if (!safeMime) {
          await up.body?.cancel?.().catch(() => {});
          sendPlain(res, 502, 'Unsupported upstream image content type');
          return;
        }
        const imgBuf: Buffer = await readCappedResponseBody(up, opts.maxBytes ?? DEFAULT_MAX_PHOTO_BYTES);
        res.writeHead(up.status, {
          ...safeUpstreamHeaders(up.headers),
          'content-type': safeMime,
          'content-length': String(imgBuf.length),
          'x-content-type-options': 'nosniff',
        });
        res.end(imgBuf);
        return;
      }

      const maxBytes = opts.maxBytes ?? MAX_DEV_RESPONSE_BYTES;
      const declared = Number(up.headers.get('content-length'));
      if (Number.isFinite(declared) && declared > maxBytes) {
        await up.body?.cancel?.().catch(() => {});
        sendPlain(res, 502, 'Upstream response too large');
        return;
      }

      res.writeHead(up.status, safeUpstreamHeaders(up.headers));
      if (up.body) {
        let total = 0;
        for await (const chunk of up.body) {
          const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
          total += buf.length;
          if (total > maxBytes) {
            await up.body.cancel().catch(() => {});
            res.destroy(new Error('response_too_large'));
            return;
          }
          res.write(buf);
        }
      }
      res.end();
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      const status = msg === 'body_too_large' ? 413 : 502;
      if (res.headersSent) res.destroy(err instanceof Error ? err : undefined);
      else sendPlain(res, status, 'Upstream request failed');
    } finally {
      clearTimeout(timer);
    }
  }

  const devApiProxyPlugin = () => ({
    name: 'atlas-dev-api-proxy',
    configureServer(server: import('vite').ViteDevServer) {
      server.middlewares.use(API_PREFIX, async (req, res, next) => {
        if (!isSameOriginOrLoopbackDevRequest(req)) {
          sendPlain(res, 403, 'Cross-origin dev proxy request rejected');
          return;
        }
        if (req.method === 'POST' && !isJsonContentType(req)) {
          sendPlain(res, 415, 'POST requests must use application/json');
          return;
        }

        const rawSubpath = extractRawPathname(req.url ?? '/');
        if (rawSubpath === null || hasDotSegment(rawSubpath)) {
          sendPlain(res, 400, 'Invalid proxy path');
          return;
        }

        let incoming: URL;
        try {
          incoming = new URL(req.url ?? '/', 'http://127.0.0.1');
        } catch {
          sendPlain(res, 400, 'Invalid proxy URL');
          return;
        }
        const path = incoming.pathname;

        if (path === '/capabilities') {
          if (req.method !== 'GET') {
            sendPlain(res, 405, 'Capabilities only accepts GET');
            return;
          }
          sendJson(res, 200, {
            maps: Boolean(gmpKey),
            gemini: Boolean(geminiKey),
            hostedGemini: Boolean(geminiKey),
            mapsGrounding: Boolean(geminiKey),
            groundingLite: Boolean(geminiKey),
          });
          return;
        }

        if (path === '/ai/validate') {
          if (req.method !== 'POST') {
            sendJson(res, 405, { ok: false, reason: 'method' });
            return;
          }
          const credential = selectGeminiCredential(req.headers, geminiKey);
          if (credential.source === 'invalid' || credential.source === 'none') {
            sendJson(res, credential.source === 'invalid' ? 401 : 500, {
              ok: false,
              reason: credential.source === 'invalid' ? 'invalid' : 'missing',
            });
            return;
          }
          const result = await validateGeminiCredential(credential.key);
          const status = result.ok ? 200
            : result.reason === 'invalid' ? 401
              : result.reason === 'quota' ? 429
                : result.reason === 'model_unavailable' ? 424
                  : 502;
          sendJson(res, status, result);
          return;
        }

        if (path === '/gmp/placephoto') {
          if (req.method !== 'GET') {
            sendPlain(res, 405, 'Photo proxy only accepts GET');
            return;
          }
          const target: URL | null = allowedPhotoTarget(incoming.searchParams.get('url') ?? '', gmpKey);
          if (!target) {
            sendPlain(res, 400, 'Unsupported photo URL');
            return;
          }
          const controller = new AbortController();
          const timer = setTimeout(() => controller.abort(), DEV_PROXY_TIMEOUT_MS);
          try {
            const photo = await fetchPhotoWithBoundedRedirects(target, {
              headers: upstreamHeaders(req.headers, target),
              signal: controller.signal,
              maxBytes: DEFAULT_MAX_PHOTO_BYTES,
            });
            if (!photo.ok) {
              sendPlain(res, photo.status, photo.reason);
              return;
            }
            res.writeHead(photo.status, {
              'content-type': photo.contentType,
              'content-length': String(photo.body.length),
              'cache-control': 'public, max-age=3600',
              'x-content-type-options': 'nosniff',
              'content-security-policy': 'sandbox',
            });
            res.end(photo.body);
          } catch {
            sendPlain(res, 502, 'Photo proxy failed');
          } finally {
            clearTimeout(timer);
          }
          return;
        }

        if (path.startsWith('/gmp/')) {
          if (!gmpKey) {
            sendPlain(res, 503, 'GMP server key is not configured');
            return;
          }
          const target: URL | null = gmpTarget(path, incoming.search, req.method || 'GET', gmpKey);
          if (!target) {
            sendPlain(res, 404, 'Unknown GMP proxy route');
            return;
          }
          await forwardUpstream(req, res, target, {
            expectRasterImage: isGmpImageRoute(path),
            maxBytes: DEFAULT_MAX_PHOTO_BYTES,
          });
          return;
        }

        if (path === '/mcp') {
          if (req.method !== 'POST') {
            sendPlain(res, 405, 'MCP proxy only accepts POST');
            return;
          }
          if (!gmpMcpKey) {
            sendPlain(res, 503, 'GMP MCP key is not configured');
            return;
          }
          let buf: Buffer;
          try {
            buf = await readRequestBody(req);
          } catch (err) {
            sendPlain(res, err instanceof Error && err.message === 'body_too_large' ? 413 : 400, 'Invalid request body');
            return;
          }
          let rpc: unknown;
          try {
            rpc = JSON.parse(buf.toString('utf8'));
          } catch {
            sendPlain(res, 400, 'Invalid JSON-RPC request body');
            return;
          }
          const valid = validateMcpRpcRequest(rpc);
          if (!valid.ok) {
            sendPlain(res, valid.status, valid.reason);
            return;
          }
          await forwardUpstream(req, res, new URL('https://mapstools.googleapis.com/mcp'), {
            buffer: buf,
            rawHeaders: {
              'content-type': 'application/json',
              accept: String(req.headers.accept || 'application/json, text/event-stream'),
              'X-Goog-Api-Key': gmpMcpKey,
              'X-Goog-Maps-Solution-ID': GMP_SOLUTION_ID,
            },
          });
          return;
        }

        if (path.startsWith('/ai/')) {
          if (req.method !== 'POST') {
            sendPlain(res, 405, 'AI proxy only accepts POST');
            return;
          }
          const credential = selectGeminiCredential(req.headers, geminiKey);
          if (credential.source === 'invalid') {
            sendPlain(res, 401, 'Gemini key is invalid');
            return;
          }
          if (credential.source === 'none') {
            sendPlain(res, 503, 'Gemini key is not configured');
            return;
          }
          const interTarget: URL | null = aiInteractionsTarget(path, incoming.search);
          if (interTarget) {
            let buf: Buffer;
            try {
              buf = await readRequestBody(req);
            } catch (err) {
              sendPlain(res, err instanceof Error && err.message === 'body_too_large' ? 413 : 400, 'Invalid request body');
              return;
            }
            let model: unknown;
            try {
              model = (JSON.parse(buf.toString('utf8')) as { model?: unknown })?.model;
            } catch {
              sendPlain(res, 400, 'Invalid interactions request body');
              return;
            }
            if (typeof model !== 'string' || !allowedModels.has(model)) {
              sendPlain(res, 403, 'AI model or method is not allowed');
              return;
            }
            await forwardUpstream(req, res, interTarget, {
              buffer: buf,
              timeoutMs: DEV_VIDEO_TIMEOUT_MS,
              headers: { 'x-goog-api-key': credential.key },
            });
            return;
          }

          const target: URL | null = aiTarget(path, incoming.search, allowedModels);
          if (!target) {
            sendPlain(res, 403, 'AI model or method is not allowed');
            return;
          }
          await forwardUpstream(req, res, target, {
            headers: { 'x-goog-api-key': credential.key },
          });
          return;
        }

        next();
      });
    },
  });

  return {
    base: process.env.BASE_PATH || '/',
    envDir: process.cwd(),
    plugins: [devApiProxyPlugin(), react()],
    resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
    server: {
      host: '127.0.0.1',
      fs: {
        strict: 'extended' as const,
        allow: ['.', '../shared'],
      },
    },
    build: {
      target: 'es2022',
      chunkSizeWarningLimit: 900,
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (!id.includes('node_modules')) return;
            if (id.includes('@deck.gl')) return 'deck';
            if (id.includes('@google/genai')) return 'genai';
            if (id.includes('@vis.gl/react-google-maps') || id.includes('@googlemaps/markerclusterer')) return 'maps';
            if (id.includes('react') || id.includes('zustand') || id.includes('lucide-react')) return 'vendor';
          },
        },
      },
    },
  };
});
