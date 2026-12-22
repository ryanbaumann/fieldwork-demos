/**
 * Pure predicate gating which image URLs the Image/AdCreative/Video poster
 * components may render. Only credential-free https: URLs, base64 raster
 * data:image/(png|jpeg|webp|gif) URLs, and clean same-origin GMP proxy URLs
 * without path traversal sequences are allowed. Kept dependency-free so it's
 * unit-testable without a DOM.
 */
const RWR_GMP_PREFIX = '/api/real-world-reasoning-agent/gmp/';
const UNSAFE_RELATIVE_RE = /\.\.|\\|%2e|%5c|[\u0000-\u001f\u007f]/i;
const RASTER_IMAGE_DATA_URL_RE = /^data:image\/(?:png|jpeg|webp|gif);base64,/i;

export function isAllowedImageUrl(url: string): boolean {
  if (!url) return false;
  if (url.startsWith(RWR_GMP_PREFIX)) {
    const pathPart = url.split(/[?#]/, 1)[0];
    return !UNSAFE_RELATIVE_RE.test(url) && !pathPart.includes('//');
  }
  if (RASTER_IMAGE_DATA_URL_RE.test(url)) return true;
  if (!url.startsWith('https://')) return false;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' && !parsed.username && !parsed.password;
  } catch {
    return false;
  }
}
