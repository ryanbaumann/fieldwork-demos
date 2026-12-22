import { describe, expect, it } from 'vitest';
import { isAllowedConditioningImageUrl } from './image';

describe('isAllowedConditioningImageUrl', () => {
  it('allows same-origin GMP proxy URLs and credential-free https URLs', () => {
    expect(isAllowedConditioningImageUrl('/api/real-world-reasoning-agent/gmp/streetview/maps/api/streetview?size=640x400')).toBe(true);
    expect(isAllowedConditioningImageUrl('/api/real-world-reasoning-agent/gmp/placephoto?url=https%3A%2F%2Fplaces.googleapis.com%2Fv1%2Fplaces%2Fa%2Fphotos%2Fb%2Fmedia')).toBe(true);
    expect(isAllowedConditioningImageUrl('https://lh3.googleusercontent.com/places/abc')).toBe(true);
  });

  it('blocks non-GMP relative paths, traversal, double slashes, and unsafe schemes', () => {
    expect(isAllowedConditioningImageUrl('/writer/drafts')).toBe(false);
    expect(isAllowedConditioningImageUrl('/api/other/endpoint')).toBe(false);
    expect(isAllowedConditioningImageUrl('//evil.example/img.png')).toBe(false);
    expect(isAllowedConditioningImageUrl('/api/real-world-reasoning-agent/gmp/../ai/secret')).toBe(false);
    expect(isAllowedConditioningImageUrl('/api/real-world-reasoning-agent/gmp/foo\\bar')).toBe(false);
    expect(isAllowedConditioningImageUrl('/api/real-world-reasoning-agent/gmp/foo//bar')).toBe(false);
    expect(isAllowedConditioningImageUrl('/api/real-world-reasoning-agent/gmp/%2e%2e/secret')).toBe(false);
    expect(isAllowedConditioningImageUrl('https:invalid-scheme-relative')).toBe(false);
    expect(isAllowedConditioningImageUrl('https://user:pass@example.com/a.png')).toBe(false);
    expect(isAllowedConditioningImageUrl('http://example.com/a.png')).toBe(false);
  });
});
