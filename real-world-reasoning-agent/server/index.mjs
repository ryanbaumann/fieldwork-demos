import { createServer } from 'node:http';
import { createReadStream, existsSync, statSync } from 'node:fs';
import { join, normalize, extname, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  allowedGeminiModels,
  allowedPhotoTarget,
  aiInteractionsTarget,
  aiTarget,
  capGenerateContentRequest,
  capInteractionsRequest,
  classifyProxyOutcome,
  DEFAULT_MAX_PHOTO_BYTES,
  extractRawPathname,
  fetchPhotoWithBoundedRedirects,
  gmpTarget,
  GMP_SOLUTION_ID,
  hasDotSegment,
  HEARTBEAT_MS,
  isGmpImageRoute,
  normalizeRasterImageMime,
  readCappedResponseBody,
  selectGeminiCredential,
  shouldHeartbeat,
  toProxyDiagRecord,
  upstreamHeaders,
  validateGeminiCredential,
  validateMcpRpcRequest,
  validateMetadata,
} from './lib.mjs';

const __dirname = fileURLToPath(new URL('.', import.meta.url));
const root = normalize(join(__dirname, '..'));
const dist = join(root, 'dist');
const host = (process.env.HOST || '127.0.0.1').trim() || '127.0.0.1';
const port = Number(process.env.PORT || 8080);
const gmpKey = (process.env.GMP_SERVER_API_KEY || process.env.GMP_SERVER_KEY || '').trim();
const gmpMcpKey = (process.env.GMP_MCP_KEY || process.env.RWR_GMP_MCP_KEY || '').trim() || gmpKey;
const geminiKey = (process.env.GEMINI_API_KEY || process.env.GEMINI_KEY || '').trim();
const aiLimit = Number(process.env.AI_RATE_LIMIT || 60);
const gmpLimit = Number(process.env.GMP_RATE_LIMIT || 300);
const gmpTileLimit = Number(process.env.GMP_TILE_RATE_LIMIT || gmpLimit * 10);
const gmpPhotoLimit = Number(process.env.GMP_PHOTO_RATE_LIMIT || gmpLimit * 2);
const mcpLimit = Number(process.env.RWR_MCP_RATE_LIMIT || process.env.MCP_RATE_LIMIT || 120);
const windowMs = Number(process.env.RATE_LIMIT_WINDOW_MS || 15 * 60 * 1000);
// Hosted-key budget guard. Defaults bound a UTC day's aggregate request payload
// to ~1.4 MB and allow up to 32,768 output tokens per turn so thinking tokens
// never starve visible output. BYOK traffic bypasses hosted spend caps.
const dailyAiCap = Number(process.env.DAILY_AI_CAP || 50);
const dailyAiInputBytes = Number(process.env.DAILY_AI_INPUT_BYTES || 1_400_000);
const hostedAiMaxOutputTokens = Number(process.env.HOSTED_AI_MAX_OUTPUT_TOKENS || 32_768);
const dailyGmpCap = Number(process.env.DAILY_GMP_CAP || 1_000);
const dailyGmpTileCap = Number(process.env.DAILY_GMP_TILE_CAP || 10_000);
const dailyGmpPhotoCap = Number(process.env.DAILY_GMP_PHOTO_CAP || 1_000);
const dailyMcpCap = Number(process.env.RWR_DAILY_MCP_CAP || process.env.DAILY_MCP_CAP || 250);
const dailyVideoCap = Number(process.env.DAILY_VIDEO_CAP || 0);
const bodyCap = Number(process.env.BODY_CAP_BYTES || 1024 * 1024);
const photoMaxBytes = Number(process.env.PHOTO_MAX_BYTES || DEFAULT_MAX_PHOTO_BYTES);
const timeoutMs = Number(process.env.UPSTREAM_TIMEOUT_MS || 60_000);
// Omni video generation (Interactions API) is far slower than a chat/vision turn,
// so its upstream call gets a longer, separately-tunable timeout.
const videoTimeoutMs = Number(process.env.VIDEO_UPSTREAM_TIMEOUT_MS || 300_000);
// Base allowlist plus any comma-separated ids in GENAI_EXTRA_MODELS, so a deployer
// can enable a heavier "omni" chat/image model without editing code.
const allowedModels = allowedGeminiModels(process.env.GENAI_EXTRA_MODELS);
const buckets = new Map();
// Min interval between `ok` proxy heartbeats per endpoint; 0 disables them.
const heartbeatMs = Number(process.env.PROXY_HEARTBEAT_MS ?? HEARTBEAT_MS);
const heartbeats = new Map();
let daily = {
  day: new Date().toISOString().slice(0, 10),
  ai: 0,
  inputBytes: 0,
  video: 0,
  gmp: 0,
  gmpTile: 0,
  gmpPhoto: 0,
  mcp: 0,
};

const API_PREFIX = '/api/real-world-reasoning-agent';
const MAX_RATE_BUCKETS = 10_000;
const SAFE_UPSTREAM_RESPONSE_HEADERS = [
  'content-type',
  'cache-control',
  'etag',
  'last-modified',
  'content-disposition',
  'retry-after',
];

const mime = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
};

// Cloud Run / GFE appends the real client IP as the LAST X-Forwarded-For hop.
// Ignore untrusted X-Forwarded-For on direct non-GFE sockets unless TRUST_PROXY=true.
function ip(req) {
  const remote = req.socket.remoteAddress || 'unknown';
  const xff = (req.headers['x-forwarded-for'] || '').toString().split(',').map((s) => s.trim()).filter(Boolean);
  if (/^(:{2}ffff:)?169\.254\./i.test(remote) && xff.length >= 1) return xff[xff.length - 1];
  if (process.env.TRUST_PROXY === 'true' && xff.length >= 2) return xff[xff.length - 2];
  return remote;
}

function rate(req, kind, limit) {
  const key = `${kind}:${ip(req)}`;
  const now = Date.now();
  if (!buckets.has(key) && buckets.size >= MAX_RATE_BUCKETS) {
    for (const [entryKey, times] of buckets.entries()) {
      const kept = times.filter((t) => now - t < windowMs);
      if (kept.length === 0) buckets.delete(entryKey);
      else buckets.set(entryKey, kept);
    }
    if (buckets.size >= MAX_RATE_BUCKETS) {
      const oldestKey = buckets.keys().next().value;
      if (oldestKey !== undefined) buckets.delete(oldestKey);
    }
  }
  const b = buckets.get(key) || [];
  const fresh = b.filter((t) => now - t < windowMs);
  fresh.push(now);
  buckets.set(key, fresh);
  return fresh.length <= limit;
}

function sameOrigin(req) {
  const secFetchSite = String(req.headers['sec-fetch-site'] || '').toLowerCase();
  if (secFetchSite === 'cross-site') return false;
  const originHeader = req.headers.origin;
  if (originHeader === 'null') return false;
  if (secFetchSite === 'same-origin') return true;
  const reqHost = req.headers.host;
  const source = originHeader || req.headers.referer;
  if (!source) return true;
  try { return Boolean(reqHost) && new URL(source).host === reqHost; } catch { return false; }
}

function send(res, status, body, headers = {}) {
  res.writeHead(status, { 'content-type': 'text/plain; charset=utf-8', ...security(), ...headers });
  res.end(body);
}

function sendJson(res, status, value) {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', ...security(), 'cache-control': 'no-store' });
  res.end(JSON.stringify(value));
}

function minuteBucket() { return Math.floor(Date.now() / 60_000) * 60_000; }

function logProxy(endpoint, status) {
  if (classifyProxyOutcome(status) === 'ok' && !shouldHeartbeat(heartbeats, endpoint, Date.now(), heartbeatMs)) return;
  const rec = toProxyDiagRecord(endpoint, status, minuteBucket());
  if (rec) console.log(JSON.stringify({ evt: 'proxy', ...rec, at: new Date().toISOString() }));
}

function sendProxy(res, endpoint, status, body, headers = {}) {
  logProxy(endpoint, status);
  return send(res, status, body, headers);
}

function security() {
  return {
    'x-content-type-options': 'nosniff',
    'referrer-policy': 'strict-origin-when-cross-origin',
    'x-frame-options': 'DENY',
    'permissions-policy': 'camera=(), microphone=(self), geolocation=(self)',
    'strict-transport-security': 'max-age=31536000; includeSubDomains',
    'content-security-policy': "default-src 'self'; script-src 'self' 'unsafe-inline' 'unsafe-eval' blob: https://maps.googleapis.com https://www.googletagmanager.com https://www.google-analytics.com; worker-src 'self' blob:; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; img-src 'self' data: blob: https://*.googleapis.com https://*.gstatic.com https://*.googleusercontent.com https://*.ggpht.com https://www.google-analytics.com https://www.google.com https://stats.g.doubleclick.net; font-src 'self' data: https://fonts.gstatic.com; connect-src 'self' data: blob: https://*.googleapis.com https://*.gstatic.com https://www.googletagmanager.com https://www.google-analytics.com https://analytics.google.com https://stats.g.doubleclick.net https://www.google.com;",
  };
}

async function body(req) {
  const chunks = [];
  let total = 0;
  for await (const c of req) {
    total += c.length;
    if (total > bodyCap) throw new Error('body_too_large');
    chunks.push(c);
  }
  return Buffer.concat(chunks);
}

function resetDaily() {
  const day = new Date().toISOString().slice(0, 10);
  if (daily.day !== day) {
    daily = { day, ai: 0, inputBytes: 0, video: 0, gmp: 0, gmpTile: 0, gmpPhoto: 0, mcp: 0 };
  }
}

function takeDaily(kind, limit) {
  resetDaily();
  if (daily[kind] >= limit) return false;
  daily[kind] += 1;
  return true;
}

function safeUpstreamHeaders(upstreamHeadersObj) {
  const safe = {};
  for (const name of SAFE_UPSTREAM_RESPONSE_HEADERS) {
    const value = upstreamHeadersObj.get(name);
    if (value) safe[name] = value;
  }
  return safe;
}

async function proxy(req, res, target, opts = {}) {
  const limit = opts.timeoutMs ?? timeoutMs;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), limit);
  try {
    const buf = opts.buffer !== undefined ? opts.buffer : (['GET', 'HEAD'].includes(req.method || '') ? undefined : await body(req));
    const hdrs = opts.rawHeaders ?? { ...upstreamHeaders(req.headers, target), ...opts.headers };
    const up = await fetch(target, { method: req.method, headers: hdrs, body: buf, redirect: 'manual', signal: ctrl.signal });
    if (opts.expectRasterImage && up.ok) {
      const safeMime = normalizeRasterImageMime(up.headers.get('content-type') || '');
      if (!safeMime) {
        await up.body?.cancel?.().catch(() => {});
        return sendProxy(res, opts.endpoint || 'gmp:tile', 502, 'Unsupported upstream image content type');
      }
      const imgBuf = await readCappedResponseBody(up, photoMaxBytes);
      res.writeHead(up.status, {
        ...security(),
        ...safeUpstreamHeaders(up.headers),
        'content-type': safeMime,
        'content-length': String(imgBuf.length),
      });
      if (opts.endpoint) logProxy(opts.endpoint, up.status);
      res.end(imgBuf);
      return;
    }
    res.writeHead(up.status, { ...safeUpstreamHeaders(up.headers), ...security() });
    if (opts.endpoint) logProxy(opts.endpoint, up.status);
    if (up.body) { for await (const chunk of up.body) res.write(chunk); }
    res.end();
  } catch (e) {
    const status = e.message === 'body_too_large' ? 413 : 502;
    if (res.headersSent) res.destroy(e);
    else send(res, status, 'Upstream request failed');
    if (opts.endpoint) logProxy(opts.endpoint, res.headersSent ? 502 : status);
  } finally {
    clearTimeout(timer);
  }
}

function stripApiPrefix(pathname) {
  if (pathname === API_PREFIX || pathname.startsWith(`${API_PREFIX}/`)) {
    return pathname.slice(API_PREFIX.length) || '/';
  }
  return pathname;
}

createServer(async (req, res) => {
  const rawPathname = extractRawPathname(req.url || '/');
  if (rawPathname === null) {
    return send(res, 400, 'Bad Request');
  }
  const rawApiPath = stripApiPrefix(rawPathname);
  const isApiRoute =
    rawPathname.startsWith(`${API_PREFIX}/`)
    || rawApiPath === '/capabilities'
    || rawApiPath === '/mcp'
    || rawApiPath === '/metadata'
    || rawApiPath.startsWith('/gmp/')
    || rawApiPath.startsWith('/ai/');

  if (isApiRoute && hasDotSegment(rawPathname)) {
    return send(res, 400, 'Invalid request path');
  }

  let url;
  try {
    url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
  } catch {
    return send(res, 400, 'Bad Request');
  }
  const apiPath = stripApiPrefix(url.pathname);

  if (apiPath === '/capabilities') {
    if (req.method !== 'GET') return send(res, 405, 'Capabilities only accepts GET');
    return sendJson(res, 200, {
      maps: Boolean(gmpKey),
      gemini: Boolean(geminiKey),
      hostedGemini: Boolean(geminiKey),
      mapsGrounding: Boolean(geminiKey),
      groundingLite: Boolean(geminiKey),
    });
  }

  if (apiPath === '/mcp') {
    resetDaily();
    if (req.method !== 'POST') return sendProxy(res, 'mcp', 405, 'MCP proxy only accepts POST');
    if (!sameOrigin(req) || !rate(req, 'mcp', mcpLimit)) return sendProxy(res, 'mcp', 429, 'The demo is busy right now; try again in a few minutes');
    if (!gmpMcpKey) return sendProxy(res, 'mcp', 503, 'GMP MCP key is not configured');
    let buf;
    try { buf = await body(req); } catch (e) { return sendProxy(res, 'mcp', e.message === 'body_too_large' ? 413 : 400, 'Invalid request body'); }
    let rpc;
    try { rpc = JSON.parse(buf.toString('utf8')); } catch { return sendProxy(res, 'mcp', 400, 'Invalid JSON-RPC request body'); }
    const v = validateMcpRpcRequest(rpc);
    if (!v.ok) return sendProxy(res, 'mcp', v.status, v.reason);
    if (!takeDaily('mcp', dailyMcpCap)) return sendProxy(res, 'mcp', 429, 'The shared Maps MCP daily budget is exhausted');
    return proxy(req, res, new URL('https://mapstools.googleapis.com/mcp'), {
      buffer: buf,
      endpoint: 'mcp',
      rawHeaders: {
        'content-type': 'application/json',
        accept: req.headers.accept || 'application/json, text/event-stream',
        'X-Goog-Api-Key': gmpMcpKey,
        'X-Goog-Maps-Solution-ID': GMP_SOLUTION_ID,
      },
    });
  }

  if (apiPath.startsWith('/gmp/')) {
    if (!gmpKey) return send(res, 500, 'GMP server key is not configured');
    if (apiPath === '/gmp/placephoto') {
      if (req.method !== 'GET') return sendProxy(res, 'gmp:photo', 405, 'Photo proxy only accepts GET');
      if (!sameOrigin(req) || !rate(req, 'gmp:photo', gmpPhotoLimit)) {
        return sendProxy(res, 'gmp:photo', 429, 'The demo is busy right now. Try again in a few minutes.');
      }
      const target = allowedPhotoTarget(url.searchParams.get('url') || '', gmpKey);
      if (!target) return sendProxy(res, 'gmp:photo', 400, 'Unsupported photo URL');
      if (!takeDaily('gmpPhoto', dailyGmpPhotoCap)) {
        return sendProxy(res, 'gmp:photo', 429, 'The shared Maps daily budget is exhausted');
      }
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), timeoutMs);
      try {
        const photo = await fetchPhotoWithBoundedRedirects(target, {
          headers: upstreamHeaders(req.headers, target),
          signal: ctrl.signal,
          maxBytes: photoMaxBytes,
        });
        if (!photo.ok) {
          return sendProxy(res, 'gmp:photo', photo.status, photo.reason);
        }
        res.writeHead(photo.status, {
          ...security(),
          'content-security-policy': 'sandbox',
          'content-type': photo.contentType,
          'content-length': String(photo.body.length),
          'cache-control': 'public, max-age=3600',
        });
        logProxy('gmp:photo', photo.status);
        res.end(photo.body);
        return;
      } catch {
        return sendProxy(res, 'gmp:photo', 502, 'Photo proxy failed');
      } finally {
        clearTimeout(timer);
      }
    }
    const isTile = apiPath.includes('/heatmapTiles/') || apiPath.includes('/streetview') || apiPath.includes('/staticmap');
    const endpoint = isTile ? 'gmp:tile' : 'gmp';
    const limit = isTile ? gmpTileLimit : gmpLimit;
    if (!sameOrigin(req) || !rate(req, endpoint, limit)) {
      return sendProxy(res, endpoint, 429, 'The demo is busy right now. Try again in a few minutes.');
    }
    const target = gmpTarget(apiPath, url.search, req.method || 'GET', gmpKey);
    if (!target) return sendProxy(res, endpoint, 404, 'Unknown GMP proxy route');
    if (!takeDaily(isTile ? 'gmpTile' : 'gmp', isTile ? dailyGmpTileCap : dailyGmpCap)) {
      return sendProxy(res, endpoint, 429, 'The shared Maps daily budget is exhausted');
    }
    return proxy(req, res, target, { endpoint, expectRasterImage: isGmpImageRoute(apiPath) });
  }

  if (apiPath === '/metadata') {
    if (req.method !== 'POST') return send(res, 405, 'Metadata only accepts POST');
    if (!sameOrigin(req) || !rate(req, 'gmp', gmpLimit)) {
      return send(res, 429, 'The demo is busy right now. Try again in a few minutes.');
    }
    if (req.headers['x-atlas-consent'] !== '1') return send(res, 403, 'Diagnostics consent required');
    let buf;
    try { buf = await body(req); } catch (e) { return send(res, e.message === 'body_too_large' ? 413 : 400, 'Invalid request body'); }
    let payload;
    try { payload = JSON.parse(buf.toString('utf8')); } catch { return send(res, 400, 'Invalid metadata JSON'); }
    const v = validateMetadata(payload);
    if (!v.ok) return send(res, 400, `Rejected metadata: ${v.reason}`);
    console.log(JSON.stringify({ evt: 'diag_batch', records: payload, at: new Date().toISOString() }));
    return send(res, 204, '');
  }

  if (apiPath.startsWith('/ai/')) {
    resetDaily();
    if (req.method !== 'POST') return send(res, 405, 'AI proxy only accepts POST');
    if (!sameOrigin(req) || !rate(req, 'ai', aiLimit)) {
      return sendProxy(res, 'ai', 429, 'The demo is busy right now. Try again in a few minutes.');
    }
    const credential = selectGeminiCredential(req.headers, geminiKey);
    if (credential.source === 'invalid') return sendProxy(res, 'ai', 401, 'Gemini key is invalid');
    if (credential.source === 'none') return sendProxy(res, 'ai', 500, 'Gemini key is not configured');

    if (apiPath === '/ai/validate') {
      const result = await validateGeminiCredential(credential.key);
      const status = result.ok ? 200
        : result.reason === 'invalid' ? 401
          : result.reason === 'quota' ? 429
            : result.reason === 'model_unavailable' ? 424
              : 502;
      return sendJson(res, status, result);
    }

    if (credential.source === 'hosted' && daily.ai >= dailyAiCap) {
      return sendProxy(res, 'ai', 429, 'The demo is busy right now. Try again in a few minutes.');
    }

    const interTarget = aiInteractionsTarget(apiPath, url.search);
    if (interTarget) {
      let buf;
      try { buf = await body(req); } catch (e) { return send(res, e.message === 'body_too_large' ? 413 : 400, 'Invalid request body'); }
      let model;
      try { model = JSON.parse(buf.toString('utf8'))?.model; } catch { return send(res, 400, 'Invalid interactions request body'); }
      if (typeof model !== 'string' || !allowedModels.has(model)) return sendProxy(res, 'ai', 403, 'AI model or method is not allowed');
      if (credential.source === 'hosted' && daily.video >= dailyVideoCap) {
        return sendProxy(res, 'ai', 429, 'Video generation requires a personal Gemini API key on this demo');
      }
      if (credential.source === 'hosted' && daily.inputBytes + buf.length > dailyAiInputBytes) {
        return sendProxy(res, 'ai', 429, 'The hosted Gemini daily budget is exhausted. Connect a personal key to continue.');
      }
      if (credential.source === 'hosted') {
        try { buf = capInteractionsRequest(buf, model); }
        catch { return sendProxy(res, 'ai', 400, 'Invalid interactions request body'); }
        daily.ai++;
        daily.video++;
        daily.inputBytes += buf.length;
      }
      return proxy(req, res, interTarget, {
        buffer: buf,
        timeoutMs: videoTimeoutMs,
        endpoint: 'ai',
        headers: { 'x-goog-api-key': credential.key },
      });
    }

    const target = aiTarget(apiPath, url.search, allowedModels);
    if (!target) return sendProxy(res, 'ai', 403, 'AI model or method is not allowed');
    const targetModel = /^\/v1(?:beta)?\/models\/([a-zA-Z0-9._-]+):/.exec(target.pathname)?.[1] || '';
    let buf;
    try { buf = await body(req); } catch (e) { return send(res, e.message === 'body_too_large' ? 413 : 400, 'Invalid request body'); }
    if (credential.source === 'hosted') {
      if (daily.inputBytes + buf.length > dailyAiInputBytes) {
        return sendProxy(res, 'ai', 429, 'The hosted Gemini daily budget is exhausted. Connect a personal key to continue.');
      }
      try { buf = capGenerateContentRequest(buf, hostedAiMaxOutputTokens, { model: targetModel }); }
      catch { return sendProxy(res, 'ai', 400, 'Invalid Gemini request body'); }
      daily.ai++;
      daily.inputBytes += buf.length;
    }
    return proxy(req, res, target, { buffer: buf, endpoint: 'ai', headers: { 'x-goog-api-key': credential.key } });
  }

  let reqPath;
  try {
    let p = decodeURIComponent(url.pathname);
    if (p.startsWith('/real-world-reasoning-agent')) p = p.slice('/real-world-reasoning-agent'.length);
    else if (p.startsWith('/labs/atlas')) p = p.slice('/labs/atlas'.length);
    reqPath = normalize(p === '' || p === '/' ? '/index.html' : p);
  } catch {
    return send(res, 400, 'Bad Request');
  }
  const file = normalize(join(dist, reqPath));
  const safe = file === dist || file.startsWith(dist + sep);
  const finalFile = safe && existsSync(file) && statSync(file).isFile() ? file : join(dist, 'index.html');
  if (!existsSync(finalFile)) return send(res, 404, 'Not found');
  const ext = extname(finalFile);
  const cache = ext === '.html' ? 'no-cache' : 'public, max-age=31536000, immutable';
  res.writeHead(200, { ...security(), 'content-type': mime[ext] || 'application/octet-stream', 'cache-control': cache });
  const stream = createReadStream(finalFile);
  stream.on('error', () => res.destroy());
  stream.pipe(res);
}).listen(port, host, () => console.log(`Atlas server listening on :${port} (${host})`));
