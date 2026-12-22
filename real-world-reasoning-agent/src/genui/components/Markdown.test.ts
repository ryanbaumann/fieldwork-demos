import { describe, expect, it } from 'vitest';
import { isSafeHref, stripMarkdown } from './Markdown';

describe('stripMarkdown', () => {
  it('strips leading heading tokens with or without a trailing space', () => {
    expect(stripMarkdown('### Visual')).toBe('Visual');
    expect(stripMarkdown('###Visual')).toBe('Visual');
    expect(stripMarkdown('###### Deep heading')).toBe('Deep heading');
  });

  it('removes inline emphasis, code, and link syntax', () => {
    expect(stripMarkdown('**bold** and *italic*')).toBe('bold and italic');
    expect(stripMarkdown('use `code` here')).toBe('use code here');
    expect(stripMarkdown('see [the map](https://example.com)')).toBe('see the map');
  });

  it('leaves plain text untouched', () => {
    expect(stripMarkdown('Just a headline')).toBe('Just a headline');
  });
});

describe('isSafeHref', () => {
  it('allows credential-free https and mailto only (drops http and relative escapes)', () => {
    expect(isSafeHref('https://example.com')).toBe(true);
    expect(isSafeHref('mailto:a@b.com')).toBe(true);
    expect(isSafeHref('http://example.com')).toBe(false);
    expect(isSafeHref('javascript:alert(1)')).toBe(false);
    expect(isSafeHref('/writer/')).toBe(false);
    expect(isSafeHref('//evil.example/path')).toBe(false);
    expect(isSafeHref('https://user:pass@example.com')).toBe(false);
    expect(isSafeHref('https:not-valid')).toBe(false);
  });
});
