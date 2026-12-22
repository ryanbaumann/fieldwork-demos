import { describe, expect, it } from 'vitest';
import { isAllowedImageUrl } from './imageGuard';

describe('isAllowedImageUrl', () => {
  it('accepts raster base64 data:image URLs, https URLs, and clean GMP proxy paths', () => {
    expect(isAllowedImageUrl('data:image/png;base64,iVBORw0KGgo=')).toBe(true);
    expect(isAllowedImageUrl('data:image/jpeg;base64,/9j/4AAQ')).toBe(true);
    expect(isAllowedImageUrl('data:image/webp;base64,UklGRg==')).toBe(true);
    expect(isAllowedImageUrl('data:image/gif;base64,R0lGODlh')).toBe(true);
    expect(isAllowedImageUrl('https://example.com/photo.jpg')).toBe(true);
    expect(isAllowedImageUrl('/api/real-world-reasoning-agent/gmp/streetview/maps/api/streetview?size=640x400')).toBe(true);
  });

  it('blocks SVG data URLs, path traversal in proxy URLs, userinfo, and unsafe schemes', () => {
    expect(isAllowedImageUrl('data:image/svg+xml;base64,PHN2Zz4=')).toBe(false);
    expect(isAllowedImageUrl('data:image/svg+xml,<svg/>')).toBe(false);
    expect(isAllowedImageUrl('/api/real-world-reasoning-agent/gmp/../../writer/')).toBe(false);
    expect(isAllowedImageUrl('/api/real-world-reasoning-agent/gmp/%2e%2e/secret')).toBe(false);
    expect(isAllowedImageUrl('/api/real-world-reasoning-agent/gmp/%2E/secret')).toBe(false);
    expect(isAllowedImageUrl('/api/real-world-reasoning-agent/gmp/foo\\bar')).toBe(false);
    expect(isAllowedImageUrl('/api/real-world-reasoning-agent/gmp/foo%5Cbar')).toBe(false);
    expect(isAllowedImageUrl('https://user:pass@example.com/photo.jpg')).toBe(false);
    expect(isAllowedImageUrl('http://example.com/photo.jpg')).toBe(false);
    expect(isAllowedImageUrl('javascript:alert(1)')).toBe(false);
    expect(isAllowedImageUrl('/writer/')).toBe(false);
    expect(isAllowedImageUrl('')).toBe(false);
  });
});
