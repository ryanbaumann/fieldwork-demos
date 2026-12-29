import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { ResultView, isSafeImageUrl } from './ResultView.tsx';

describe('isSafeImageUrl', () => {
  it('allows base64 raster image data URLs and credential-free https URLs', () => {
    expect(isSafeImageUrl('data:image/png;base64,iVBORw0KGgo=')).toBe(true);
    expect(isSafeImageUrl('data:image/jpeg;base64,/9j/4AAQ')).toBe(true);
    expect(isSafeImageUrl('data:image/webp;base64,UklGRg==')).toBe(true);
    expect(isSafeImageUrl('data:image/gif;base64,R0lGODlh')).toBe(true);
    expect(isSafeImageUrl('https://example.com/infographic.png')).toBe(true);
  });

  it('rejects svg data URLs, javascript URLs, relative paths, and credentialed URLs', () => {
    expect(isSafeImageUrl('data:image/svg+xml;base64,PHN2Zz4=')).toBe(false);
    expect(isSafeImageUrl('data:image/svg+xml,<svg/>')).toBe(false);
    expect(isSafeImageUrl('javascript:alert(1)')).toBe(false);
    expect(isSafeImageUrl('http://example.com/infographic.png')).toBe(false);
    expect(isSafeImageUrl('/api/internal/secret')).toBe(false);
    expect(isSafeImageUrl('https://user:pass@example.com/a.png')).toBe(false);
    expect(isSafeImageUrl('')).toBe(false);
  });
});

describe('ResultView image gating', () => {
  it('renders the img element for a safe raster data URL', () => {
    const html = renderToStaticMarkup(
      <ResultView
        imageUrl="data:image/png;base64,iVBORw0KGgo="
        topic="Grid Energy"
        mode="data-story"
        aspect="16:9"
        model="gemini-nano-banana-3"
        quality="fast"
        selfReview={{
          enabled: true,
          approved: true,
          revisionsApplied: 1,
          maxIterations: 2,
          rounds: [],
        }}
      />
    );
    expect(html).toContain('<img');
    expect(html).toContain('src="data:image/png;base64,iVBORw0KGgo="');
    expect(html).toContain('Auto-refined 1× · Passed');
  });

  it('omits the img element and disables actions for unsafe image URLs', () => {
    const html = renderToStaticMarkup(
      <ResultView
        imageUrl="data:image/svg+xml;base64,PHN2Zz4="
        topic="Grid Energy"
        mode="data-story"
        aspect="16:9"
        model="gemini-nano-banana-3"
        quality="fast"
      />
    );
    expect(html).not.toContain('<img');
    expect(html).not.toContain('image/svg+xml');
    expect(html).toContain('role="alert"');
  });
});
