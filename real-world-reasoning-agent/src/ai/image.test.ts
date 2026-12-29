import { describe, expect, it, vi, afterEach } from 'vitest';
import { ThinkingLevel } from '@google/genai';
import * as clientMod from './client';
import { generateAdImage, generateImage, isAllowedConditioningImageUrl, postcardPrompt } from './image';

afterEach(() => {
  vi.restoreAllMocks();
});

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

describe('Nano Banana 3 image generation defaults', () => {
  it('requests 1K resolution, minimal thinking, and skips thought parts on generateImage', async () => {
    const generateContent = vi.fn(async () => ({
      candidates: [{
        content: {
          parts: [
            { thought: true, inlineData: { data: 'ZHJhZnQ=', mimeType: 'image/png' } },
            { thought: false, inlineData: { data: 'ZmluYWw=', mimeType: 'image/jpeg' } },
          ],
        },
      }],
    }));
    vi.spyOn(clientMod, 'genai').mockReturnValue({ models: { generateContent } } as unknown as ReturnType<typeof clientMod.genai>);

    const url = await generateImage(postcardPrompt('San Francisco', ['Ferry Building', 'Coit Tower']));
    expect(url).toBe('data:image/jpeg;base64,ZmluYWw=');
    expect(generateContent).toHaveBeenCalledWith(expect.objectContaining({
      model: 'gemini-nano-banana-3',
      config: {
        responseModalities: ['IMAGE', 'TEXT'],
        imageConfig: { aspectRatio: '3:2', imageSize: '1K' },
        thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL, includeThoughts: false },
      },
    }));
  });

  it('passes format-matched aspect ratio and 1K size on generateAdImage', async () => {
    const generateContent = vi.fn(async () => ({
      candidates: [{
        content: {
          parts: [{ inlineData: { data: 'YWQ=', mimeType: 'image/png' } }],
        },
      }],
    }));
    vi.spyOn(clientMod, 'genai').mockReturnValue({ models: { generateContent } } as unknown as ReturnType<typeof clientMod.genai>);

    const result = await generateAdImage('Ad prompt', null, undefined, undefined, 'story');
    expect(result).toEqual({ dataUrl: 'data:image/png;base64,YWQ=', usedConditioning: false });
    expect(generateContent).toHaveBeenCalledWith(expect.objectContaining({
      model: 'gemini-nano-banana-3',
      config: {
        responseModalities: ['IMAGE', 'TEXT'],
        imageConfig: { aspectRatio: '9:16', imageSize: '1K' },
        thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL, includeThoughts: false },
      },
    }));
  });
});
