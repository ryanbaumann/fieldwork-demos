// Pure, testable server helpers (no side effects on import — unlike index.mjs,
// which starts listening). Kept separate so server/lib.test.ts can exercise the
// privacy and proxy security logic without spawning a server.

/**
 * Reduce a possibly-full URL (path + query, e.g. a replay link carrying
 * `?prompt=<raw user prompt>`) to its ORIGIN only. Used to sanitize the Referer/
 * Origin the /ai and /gmp proxies forward upstream, so a raw prompt sitting in
 * the address bar is never leaked to Google. Returns '' for empty/invalid input.
 */
export function stripToOrigin(value) {
  if (!value) return '';
  try {
    return new URL(value).origin;
  } catch {
    return '';
  }
}

export const GMP_SOLUTION_ID = 'gmp_git_agentskills_v1';

/** Private, same-origin-only header used for a tab-scoped user Gemini key. */
export const GEMINI_BYOK_HEADER = 'x-atlas-gemini-key';

/** Production proxy allowlist. Keep in sync with src/lib/config.ts. */
export const BASE_GEMINI_MODELS = Object.freeze([
  'gemini-helium',
  'gemini-4-hydrogen',
  'gemini-4-argon',
  'gemini-4-carbon',
  'gemini-nano-banana-3',
  'gemini-nano-banana-2.1',
  'gemini-omni-1.2-flash',
  'gemini-3.8-flash',
  'gemini-3.8-flash-lite-tts',
  'gemini-3.8-flash-tts',
  'gemini-3.7-flash',
  'gemini-3.7-pro',
  'gemini-3.6-flash',
  'gemini-3.5-transcribe',
  'gemini-3.5-flash-lite',
  'gemini-3.5-flash',
  'gemini-3.1-flash-lite',
  'gemini-3.1-flash-tts-preview',
  'gemini-3.1-flash-lite-image',
  'gemini-3.1-flash-image',
  'gemini-3.1-pro-preview',
  'gemini-3.1-pro',
  'gemini-3-flash-preview',
  'gemini-3-pro-preview',
  'gemini-omni-1.1-flash-preview',
  'gemini-omni-flash-preview',
]);

/** Models a key must be able to see before Atlas reports it as connected. */
export const REQUIRED_GEMINI_MODELS = Object.freeze([
  'gemini-helium',
]);

export const SOLUTION_HEADER_HOSTS = new Set([
  'maps.googleapis.com',
  'airquality.googleapis.com',
  'weather.googleapis.com',
  'pollen.googleapis.com',
  'solar.googleapis.com',
  'mapstools.googleapis.com',
]);

export const ALLOWED_MCP_METHODS = new Set(['initialize', 'tools/list', 'tools/call']);
export const ALLOWED_MCP_TOOLS = new Set([
  'search_places',
  'search_along_route',
  'compute_routes',
  'lookup_weather',
  'resolve_names',
  'resolve_maps_urls',
]);

export const ALLOWED_RASTER_IMAGE_MIMES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
]);

export const DEFAULT_MAX_PHOTO_BYTES = 10 * 1024 * 1024;
export const DEFAULT_MAX_PHOTO_REDIRECTS = 3;

const PHOTO_MEDIA_PATH_RE = /^\/v1\/places\/[A-Za-z0-9_-]+\/photos\/[A-Za-z0-9_-]+\/media$/;
const GOOGLEUSERCONTENT_HOST_RE = /^[a-z0-9-]+(?:\.[a-z0-9-]+)*\.googleusercontent\.com$/i;
const RAW_HTTPS_URL_RE = /^https:\/\/([^/?#]+)(\/[^?#]*)(?:\?[^#]*)?(?:#.*)?$/i;
const AI_GENERATE_PATH_RE = /^\/v1(?:beta)?\/models\/([A-Za-z0-9._-]+):(?:streamGenerateContent|generateContent)$/;
const AI_INTERACTIONS_PATH_RE = /^\/v1(?:beta)?\/interactions$/;

const ALLOWED_GMP_ROUTES = [
  ['GET', /^\/gmp\/geocode\/json$/],
  ['POST', /^\/gmp\/airquality\/v1\/currentConditions:lookup$/],
  ['GET', /^\/gmp\/airquality\/v1\/mapTypes\/US_AQI\/heatmapTiles\/\d+\/\d+\/\d+$/],
  ['GET', /^\/gmp\/weather\/v1\/currentConditions:lookup$/],
  ['GET', /^\/gmp\/pollen\/v1\/forecast:lookup$/],
  ['GET', /^\/gmp\/pollen\/v1\/mapTypes\/TREE_UPI\/heatmapTiles\/\d+\/\d+\/\d+$/],
  ['GET', /^\/gmp\/solar\/v1\/buildingInsights:findClosest$/],
  ['GET', /^\/gmp\/streetview\/maps\/api\/streetview(?:\/metadata)?$/],
  ['GET', /^\/gmp\/staticmap\/maps\/api\/staticmap$/],
];

/** Check for raw or percent-encoded dot-segments, backslashes, or control characters. */
export function hasDotSegment(pathname) {
  if (typeof pathname !== 'string' || pathname.includes('\\') || /[\u0000-\u001f\u007f]/.test(pathname)) {
    return true;
  }
  for (const segment of pathname.split('/')) {
    if (segment === '.' || segment === '..') return true;
    if (/%2e|%5c|%2f/i.test(segment)) return true;
    try {
      const decoded = decodeURIComponent(segment);
      if (decoded === '.' || decoded === '..' || decoded.includes('/') || decoded.includes('\\')) {
        return true;
      }
    } catch {
      return true;
    }
  }
  return false;
}

/** Extract the raw pathname from a request URL before WHATWG URL normalization. */
export function extractRawPathname(rawUrl) {
  if (typeof rawUrl !== 'string' || !rawUrl.startsWith('/') || rawUrl.startsWith('//')) return null;
  const path = rawUrl.split(/[?#]/, 1)[0];
  return path;
}

/**
 * Build a target URL pinned to `host`. Rejects any `rest` that would let the
 * WHATWG URL parser override the host or resolve dot-segments (`..`) to a
 * disallowed path/model.
 */
export function pinnedTarget(rest, query, host) {
  if (!rest.startsWith('/') || rest.startsWith('//') || rest.includes('?') || rest.includes('#')) return null;
  if (hasDotSegment(rest)) return null;
  let target;
  try {
    target = new URL(rest + (query || ''), host);
  } catch {
    return null;
  }
  if (target.origin !== host || target.pathname !== rest) return null;
  return target;
}

/** Validate and map an internal `/gmp/*` route to its allowlisted Google Maps upstream URL. */
export function gmpTarget(path, query, method, gmpKey) {
  if (typeof path !== 'string' || hasDotSegment(path)) return null;
  if (!ALLOWED_GMP_ROUTES.some(([verb, pattern]) => verb === method && pattern.test(path))) return null;
  let host = 'https://maps.googleapis.com';
  let rest = path;
  if (path.startsWith('/gmp/geocode')) {
    rest = '/maps/api/geocode' + path.slice('/gmp/geocode'.length);
  } else if (path.startsWith('/gmp/airquality')) {
    host = 'https://airquality.googleapis.com';
    rest = path.slice('/gmp/airquality'.length);
  } else if (path.startsWith('/gmp/weather')) {
    host = 'https://weather.googleapis.com';
    rest = path.slice('/gmp/weather'.length);
  } else if (path.startsWith('/gmp/pollen')) {
    host = 'https://pollen.googleapis.com';
    rest = path.slice('/gmp/pollen'.length);
  } else if (path.startsWith('/gmp/solar')) {
    host = 'https://solar.googleapis.com';
    rest = path.slice('/gmp/solar'.length);
  } else if (path.startsWith('/gmp/streetview')) {
    rest = path.slice('/gmp/streetview'.length);
  } else if (path.startsWith('/gmp/staticmap')) {
    rest = path.slice('/gmp/staticmap'.length);
  } else {
    return null;
  }
  const target = pinnedTarget(rest, query, host);
  if (!target) return null;
  if (gmpKey) target.searchParams.set('key', gmpKey);
  if (target.hostname === 'airquality.googleapis.com' && target.pathname.includes('/heatmapTiles/')) {
    target.searchParams.set('solution_id', GMP_SOLUTION_ID);
  }
  return target;
}

/** True when a `/gmp/*` route returns raster image bytes rather than JSON. */
export function isGmpImageRoute(path) {
  if (typeof path !== 'string') return false;
  return (
    path.includes('/heatmapTiles/')
    || path === '/gmp/staticmap/maps/api/staticmap'
    || path === '/gmp/streetview/maps/api/streetview'
  );
}

/** Validate and map an internal `/ai/*` generateContent route to its allowlisted Gemini URL. */
export function aiTarget(path, query, allowedModels) {
  if (typeof path !== 'string' || !path.startsWith('/ai/') || hasDotSegment(path)) return null;
  const target = pinnedTarget(path.replace(/^\/ai/, ''), query, 'https://generativelanguage.googleapis.com');
  if (!target) return null;
  const m = target.pathname.match(AI_GENERATE_PATH_RE);
  if (!m || !allowedModels.has(m[1])) return null;
  target.searchParams.delete('key');
  return target;
}

/** Validate and map an internal `/ai/*` Interactions API route to its allowlisted Gemini URL. */
export function aiInteractionsTarget(path, query) {
  if (typeof path !== 'string' || !path.startsWith('/ai/') || hasDotSegment(path)) return null;
  const target = pinnedTarget(path.replace(/^\/ai/, ''), query, 'https://generativelanguage.googleapis.com');
  if (!target || !AI_INTERACTIONS_PATH_RE.test(target.pathname)) return null;
  target.searchParams.delete('key');
  return target;
}

/** Return the normalized raster image MIME type if allowlisted, otherwise null. */
export function normalizeRasterImageMime(contentType) {
  if (typeof contentType !== 'string') return null;
  const base = contentType.split(';', 1)[0].trim().toLowerCase();
  return ALLOWED_RASTER_IMAGE_MIMES.has(base) ? base : null;
}

/**
 * Validate a Places photo media URL BEFORE `new URL()` normalizes dot-segments.
 * Accepts only `https://places.googleapis.com/v1/places/.../photos/.../media`
 * with optional bounded `maxWidthPx`/`maxHeightPx` query parameters.
 */
export function allowedPhotoTarget(raw, gmpKey = '') {
  if (typeof raw !== 'string' || raw.length === 0 || raw.length > 2048) return null;
  const rawMatch = RAW_HTTPS_URL_RE.exec(raw);
  if (!rawMatch) return null;
  const [, rawAuthority, rawPathname] = rawMatch;
  if (rawAuthority.includes('@') || rawAuthority.includes('\\') || /[\s\u0000-\u001f\u007f]/.test(rawAuthority)) {
    return null;
  }
  if (hasDotSegment(rawPathname)) return null;
  try {
    const target = new URL(raw);
    if (
      target.protocol !== 'https:'
      || target.username
      || target.password
      || (target.port && target.port !== '443')
      || target.hostname !== 'places.googleapis.com'
      || target.pathname !== rawPathname
      || hasDotSegment(target.pathname)
      || !PHOTO_MEDIA_PATH_RE.test(target.pathname)
    ) {
      return null;
    }
    const cleanTarget = new URL(target.pathname, 'https://places.googleapis.com');
    for (const name of ['maxWidthPx', 'maxHeightPx']) {
      const values = target.searchParams.getAll(name);
      if (values.length > 1) return null;
      if (values.length === 1) {
        const value = values[0];
        if (!/^\d{1,4}$/.test(value) || Number(value) < 1 || Number(value) > 1_600) return null;
        cleanTarget.searchParams.set(name, value);
      }
    }
    if (gmpKey) cleanTarget.searchParams.set('key', gmpKey);
    return cleanTarget;
  } catch {
    return null;
  }
}

/**
 * Validate a photo redirect `Location` target against `*.googleusercontent.com`,
 * checking raw dot-segments before `new URL()` and rejecting userinfo/non-443 ports.
 */
export function allowedPhotoRedirectTarget(location, baseUrl) {
  if (typeof location !== 'string' || location.length === 0 || location.length > 2048) return null;
  if (location.includes('\\') || /[\u0000-\u001f\u007f]/.test(location)) return null;
  if (/^https:\/\//i.test(location)) {
    const rawMatch = RAW_HTTPS_URL_RE.exec(location);
    if (!rawMatch) return null;
    const [, rawAuthority, rawPathname] = rawMatch;
    if (rawAuthority.includes('@') || hasDotSegment(rawPathname)) return null;
  } else if (location.startsWith('/') && !location.startsWith('//')) {
    const rawPathname = location.split(/[?#]/, 1)[0];
    if (hasDotSegment(rawPathname)) return null;
  } else {
    return null;
  }
  try {
    const next = new URL(location, baseUrl);
    if (
      next.protocol !== 'https:'
      || next.username
      || next.password
      || (next.port && next.port !== '443')
      || !GOOGLEUSERCONTENT_HOST_RE.test(next.hostname)
      || hasDotSegment(next.pathname)
    ) {
      return null;
    }
    return next;
  } catch {
    return null;
  }
}

/** Read a Fetch response body up to `maxBytes`, aborting/cancelling if exceeded. */
export async function readCappedResponseBody(response, maxBytes) {
  const declared = Number(response.headers?.get?.('content-length'));
  if (Number.isFinite(declared) && declared > maxBytes) {
    await response.body?.cancel?.().catch(() => {});
    throw new Error('response_too_large');
  }
  if (!response.body) {
    const buf = Buffer.from(await response.arrayBuffer());
    if (buf.length > maxBytes) throw new Error('response_too_large');
    return buf;
  }
  const chunks = [];
  let total = 0;
  for await (const chunk of response.body) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += buf.length;
    if (total > maxBytes) {
      await response.body?.cancel?.().catch(() => {});
      throw new Error('response_too_large');
    }
    chunks.push(buf);
  }
  return Buffer.concat(chunks);
}

/**
 * Fetch an allowlisted Places photo with `redirect: 'manual'`, following at most
 * `maxHops` redirects exclusively to `*.googleusercontent.com` (without API keys
 * or userinfo), and verifying raster image MIME type and response byte cap.
 */
export async function fetchPhotoWithBoundedRedirects(
  initialTarget,
  {
    headers = {},
    signal,
    maxHops = DEFAULT_MAX_PHOTO_REDIRECTS,
    maxBytes = DEFAULT_MAX_PHOTO_BYTES,
    fetchImpl = fetch,
  } = {},
) {
  let current = initialTarget instanceof URL ? initialTarget : new URL(initialTarget);
  for (let hop = 0; hop <= maxHops; hop++) {
    const upstream = await fetchImpl(current, {
      method: 'GET',
      headers: hop === 0 ? headers : { accept: headers.accept || 'image/*' },
      redirect: 'manual',
      signal,
    });
    if (upstream.status >= 300 && upstream.status < 400) {
      await upstream.body?.cancel?.().catch(() => {});
      if (hop === maxHops) {
        return { ok: false, status: 502, reason: 'Too many photo redirects' };
      }
      const location = upstream.headers?.get?.('location') || '';
      const next = allowedPhotoRedirectTarget(location, current);
      if (!next) {
        return { ok: false, status: 502, reason: 'Disallowed photo redirect' };
      }
      current = next;
      continue;
    }
    if (!upstream.ok) {
      await upstream.body?.cancel?.().catch(() => {});
      return { ok: false, status: upstream.status, reason: 'Photo upstream request failed' };
    }
    const contentType = normalizeRasterImageMime(upstream.headers?.get?.('content-type') || '');
    if (!contentType) {
      await upstream.body?.cancel?.().catch(() => {});
      return { ok: false, status: 502, reason: 'Unsupported photo content type' };
    }
    let body;
    try {
      body = await readCappedResponseBody(upstream, maxBytes);
    } catch (err) {
      if (err instanceof Error && err.message === 'response_too_large') {
        return { ok: false, status: 502, reason: 'Photo response too large' };
      }
      throw err;
    }
    return { ok: true, status: upstream.status, contentType, body, headers: upstream.headers };
  }
  return { ok: false, status: 502, reason: 'Too many photo redirects' };
}

export function validateMcpRpcRequest(rpc) {
  if (!rpc || typeof rpc !== 'object' || Array.isArray(rpc) || rpc.jsonrpc !== '2.0' || typeof rpc.method !== 'string') {
    return { ok: false, status: 400, reason: 'Invalid JSON-RPC 2.0 request object' };
  }
  if (!ALLOWED_MCP_METHODS.has(rpc.method)) {
    return { ok: false, status: 403, reason: 'MCP method is not allowed' };
  }
  if (rpc.method === 'tools/call') {
    const toolName = rpc.params && typeof rpc.params === 'object' && !Array.isArray(rpc.params)
      ? rpc.params.name
      : undefined;
    if (typeof toolName !== 'string' || !ALLOWED_MCP_TOOLS.has(toolName)) {
      return { ok: false, status: 403, reason: 'MCP tool is not allowed' };
    }
  }
  return { ok: true };
}

export function allowedGeminiModels(extra = '') {
  return new Set([
    ...BASE_GEMINI_MODELS,
    ...String(extra).split(',').map((value) => value.trim()).filter(Boolean),
  ]);
}

function headerValue(headers, name) {
  const value = headers?.[name];
  return Array.isArray(value) ? value[0] : value;
}

/** Keys are opaque; enforce only safe printable bounds rather than a brittle prefix. */
export function isPlausibleGeminiKey(value) {
  return typeof value === 'string' && /^[\x21-\x7e]{8,512}$/.test(value);
}

/** Select a user key explicitly supplied for this request, else the hosted key. */
export function selectGeminiCredential(headers, hostedKey = '') {
  const supplied = String(headerValue(headers, GEMINI_BYOK_HEADER) ?? '').trim();
  if (supplied) {
    return isPlausibleGeminiKey(supplied)
      ? { source: 'byok', key: supplied }
      : { source: 'invalid', key: '' };
  }
  const hosted = String(hostedKey).trim();
  return hosted
    ? { source: 'hosted', key: hosted }
    : { source: 'none', key: '' };
}

export function isImageModel(model) {
  return /(?:image|nano-banana)/i.test(String(model || ''));
}

export function capInteractionsRequest(raw, model = '') {
  const parsed = JSON.parse(typeof raw === 'string' ? raw : raw.toString('utf8'));
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('invalid_interactions_body');
  }
  const resolvedModel = model || (typeof parsed.model === 'string' ? parsed.model : '');
  delete parsed.generationConfig;
  delete parsed.responseFormat;
  if (isImageModel(resolvedModel)) {
    if (Array.isArray(parsed.response_format)) {
      parsed.response_format = parsed.response_format.map((fmt) => {
        if (!fmt || typeof fmt !== 'object' || String(fmt.type || '').toLowerCase() !== 'image') return fmt;
        const nextFmt = { ...fmt, image_size: '1K' };
        delete nextFmt.imageSize;
        return nextFmt;
      });
    } else if (parsed.response_format && typeof parsed.response_format === 'object') {
      const nextFmt = { ...parsed.response_format, image_size: '1K' };
      delete nextFmt.imageSize;
      parsed.response_format = nextFmt;
    }
    const nextGenConfig = parsed.generation_config && typeof parsed.generation_config === 'object'
      ? { ...parsed.generation_config }
      : {};
    delete nextGenConfig.image_config;
    delete nextGenConfig.imageConfig;
    delete nextGenConfig.thinking_config;
    delete nextGenConfig.thinkingConfig;
    delete nextGenConfig.image_size;
    delete nextGenConfig.imageSize;
    delete nextGenConfig.thinkingLevel;
    delete nextGenConfig.include_thoughts;
    delete nextGenConfig.includeThoughts;
    delete nextGenConfig.thinking_summaries;
    delete nextGenConfig.thinkingSummaries;
    nextGenConfig.thinking_level = 'minimal';
    parsed.generation_config = nextGenConfig;
  } else if (parsed.generation_config && typeof parsed.generation_config === 'object' && parsed.generation_config.thinking_level !== undefined) {
    const lvl = String(parsed.generation_config.thinking_level).toLowerCase();
    parsed.generation_config = {
      ...parsed.generation_config,
      thinking_level: lvl === 'minimal' ? 'minimal' : 'low',
    };
  }
  return Buffer.from(JSON.stringify(parsed));
}

/**
 * Parse a generateContent request and clamp its output budget (and hosted image
 * resolution/thinking) for hosted-key traffic. Personal-key traffic bypasses
 * this helper and keeps the caller's requested budget. Throws on malformed/non-object
 * JSON so the proxy fails closed before contacting Gemini.
 */
export function capGenerateContentRequest(raw, maxOutputTokens, { model = '' } = {}) {
  const request = JSON.parse(typeof raw === 'string' ? raw : raw.toString('utf8'));
  if (!request || typeof request !== 'object' || Array.isArray(request)) {
    throw new Error('invalid_generate_content_body');
  }
  delete request.generation_config;
  const configured = Number(request.generationConfig?.maxOutputTokens);
  const safeMax = Math.max(1, Math.floor(Number(maxOutputTokens)));
  const existingConfig = request.generationConfig && typeof request.generationConfig === 'object' && !Array.isArray(request.generationConfig)
    ? { ...request.generationConfig }
    : {};
  delete existingConfig.image_config;
  delete existingConfig.thinking_config;
  if (isImageModel(model)) {
    const existingImageConfig = existingConfig.imageConfig && typeof existingConfig.imageConfig === 'object' && !Array.isArray(existingConfig.imageConfig)
      ? { ...existingConfig.imageConfig }
      : {};
    delete existingImageConfig.image_size;
    existingConfig.imageConfig = { ...existingImageConfig, imageSize: '1K' };
    existingConfig.thinkingConfig = {
      thinkingLevel: 'MINIMAL',
      includeThoughts: false,
    };
  }
  request.generationConfig = {
    ...existingConfig,
    maxOutputTokens: Number.isFinite(configured) && configured > 0
      ? Math.min(Math.floor(configured), safeMax)
      : safeMax,
  };
  return Buffer.from(JSON.stringify(request));
}

/**
 * Validate authentication and required model routes without generating
 * billable content. The key is sent only in an upstream header and never in a URL.
 */
export async function validateGeminiCredential(key, fetchImpl = fetch) {
  if (!isPlausibleGeminiKey(key)) return { ok: false, reason: 'invalid' };
  for (const model of REQUIRED_GEMINI_MODELS) {
    let response;
    try {
      response = await fetchImpl(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}`,
        {
          method: 'GET',
          headers: { 'x-goog-api-key': key, accept: 'application/json' },
          redirect: 'manual',
          signal: AbortSignal.timeout(15_000),
        },
      );
    } catch {
      return { ok: false, reason: 'network' };
    }
    if (response.ok) continue;
    if (response.status === 401 || response.status === 403) return { ok: false, reason: 'invalid' };
    if (response.status === 404) return { ok: false, reason: 'model_unavailable', model };
    if (response.status === 429) return { ok: false, reason: 'quota' };
    return { ok: false, reason: 'upstream' };
  }
  return { ok: true };
}

/** Build the deliberately small upstream header allowlist for proxy requests. */
export function upstreamHeaders(incoming, target) {
  const headers = {
    'content-type': incoming['content-type'] || '',
    accept: incoming.accept || '*/*',
    referer: stripToOrigin(incoming.referer),
    origin: stripToOrigin(incoming.origin),
  };
  const host = target instanceof URL ? target.hostname : new URL(target).hostname;
  if (SOLUTION_HEADER_HOSTS.has(host)) {
    headers['X-Goog-Maps-Solution-ID'] = GMP_SOLUTION_ID;
  }
  return headers;
}

// Only these keys may appear in a browser metadata record; anything else is
// rejected so the endpoint can't be used to smuggle content off-device.
const ALLOWED_KEYS = new Set(['scenario', 'tool', 'status', 'category', 'detailLabels', 'tsBucket']);
const ALLOWED_STATUS = new Set(['running', 'ok', 'error']);
// Content that must never appear in accepted metadata (urls, coords, emails,
// unresolved tokens, place ids). Mirrors src/diagnostics/telemetry FORBIDDEN.
const FORBIDDEN = [
  /https?:\/\//i,
  /\bdata:/i,
  /@[\w.-]+\.[a-z]{2,}/i,
  /-?\d{1,3}\.\d{3,}/,
  /\{[a-zA-Z][\w.]*\}/,
  /place[_-]?id/i,
];

function hasForbidden(text) {
  return FORBIDDEN.some((re) => re.test(text));
}

/** Max metadata records accepted in a single POST. */
export const METADATA_MAX_RECORDS = 500;

/**
 * Strictly validate a browser metadata payload (array of sanitized diagnostic
 * records). Returns `{ ok: true, count }` or `{ ok: false, reason }`. Rejects
 * unknown keys, bad types, oversize batches, and any forbidden content — the
 * server accepts ONLY structural metadata, never Maps content or PII.
 */
export function validateMetadata(payload) {
  if (!Array.isArray(payload)) return { ok: false, reason: 'expected an array of records' };
  if (payload.length > METADATA_MAX_RECORDS) return { ok: false, reason: 'too many records' };
  for (const rec of payload) {
    if (!rec || typeof rec !== 'object' || Array.isArray(rec)) return { ok: false, reason: 'record must be an object' };
    for (const k of Object.keys(rec)) if (!ALLOWED_KEYS.has(k)) return { ok: false, reason: `unexpected key: ${k}` };
    const { scenario, tool, status, category, detailLabels, tsBucket } = rec;
    if (typeof scenario !== 'string' || typeof tool !== 'string' || typeof category !== 'string') {
      return { ok: false, reason: 'scenario/tool/category must be strings' };
    }
    if (!ALLOWED_STATUS.has(status)) return { ok: false, reason: 'invalid status' };
    if (typeof tsBucket !== 'number' || !Number.isFinite(tsBucket)) return { ok: false, reason: 'invalid tsBucket' };
    if (detailLabels !== undefined) {
      if (!Array.isArray(detailLabels) || detailLabels.some((l) => typeof l !== 'string')) {
        return { ok: false, reason: 'detailLabels must be a string array' };
      }
    }
    const scan = [scenario, tool, category, ...(detailLabels ?? [])].join(' ');
    if (hasForbidden(scan)) return { ok: false, reason: 'forbidden content in metadata' };
  }
  return { ok: true, count: payload.length };
}

/** Fixed, coarse endpoint labels allowed in proxy telemetry. Never a path/query. */
export const PROXY_ENDPOINTS = new Set(['ai', 'gmp', 'gmp:tile', 'gmp:photo', 'mcp']);

/** Map an HTTP status to a coarse, content-free failure class. */
export function classifyProxyOutcome(status) {
  if (status === 429) return 'rate_limit';
  if (status === 403) return 'forbidden';
  if (status >= 500) return 'upstream_error';
  if (status >= 400) return 'bad_request';
  if (status >= 200 && status < 300) return 'ok';
  return 'other';
}

/**
 * Project a proxy outcome into a SanitizedDiagnostic-shaped record so the triage
 * reducer treats proxy signal and client diagnostics through ONE pipeline.
 */
export function toProxyDiagRecord(endpoint, status, tsBucket = 0) {
  if (!PROXY_ENDPOINTS.has(endpoint)) return null;
  const cls = classifyProxyOutcome(status);
  const record = {
    scenario: 'proxy',
    tool: endpoint,
    status: cls === 'ok' ? 'ok' : 'error',
    category: `proxy:${endpoint}:${cls}`,
    detailLabels: [],
    tsBucket: typeof tsBucket === 'number' && Number.isFinite(tsBucket) ? tsBucket : 0,
  };
  if (hasForbidden([record.scenario, record.tool, record.category].join(' '))) return null;
  return record;
}

/** Default min interval between `ok` heartbeat samples per endpoint (ms). */
export const HEARTBEAT_MS = 10 * 60 * 1000;

/**
 * Decide whether to emit an `ok` heartbeat for `endpoint` at `now`, given a Map
 * of last-emit timestamps.
 */
export function shouldHeartbeat(state, endpoint, now, intervalMs = HEARTBEAT_MS) {
  if (!(intervalMs > 0)) return false;
  const last = state.get(endpoint);
  if (last !== undefined && now - last < intervalMs) return false;
  state.set(endpoint, now);
  return true;
}
