/**
 * Pure predicate gating which video URLs the Video catalog component may render.
 * Mirrors imageGuard: only credential-free https: URLs, data:video/* URLs, and
 * clean same-origin GMP proxy URLs without path traversal sequences are allowed.
 * Kept dependency-free so it's unit-testable without a DOM.
 */
const RWR_GMP_PREFIX = '/api/real-world-reasoning-agent/gmp/';
const UNSAFE_RELATIVE_RE = /\.\.|\\|%2e|%5c|[\u0000-\u001f\u007f]/i;

export function isAllowedVideoUrl(url: string): boolean {
  if (!url) return false;
  if (url.startsWith(RWR_GMP_PREFIX)) {
    const pathPart = url.split(/[?#]/, 1)[0];
    return !UNSAFE_RELATIVE_RE.test(url) && !pathPart.includes('//');
  }
  if (url.startsWith('data:video/')) return true;
  if (!url.startsWith('https://')) return false;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' && !parsed.username && !parsed.password;
  } catch {
    return false;
  }
}
