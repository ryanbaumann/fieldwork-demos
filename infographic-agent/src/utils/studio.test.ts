import { describe, it, expect, vi } from 'vitest';
import {
  MAX_SELF_REVIEW_ITERATIONS,
  createHistoryItem,
  formatSelfReviewMeta,
  formatTruncatedText,
  getModeLabel,
  getModelLabel,
  getQualityLabel,
  isAbortError,
  isRateLimitOrQuotaError,
  runSelfReviewLoop,
} from './studio.ts';
import { GeminiApiError, RateLimitError } from '../services/api.ts';

describe('studio utilities', () => {
  it('stores refinementNote separately without mutating topic across multiple refinements', () => {
    const first = createHistoryItem({
      id: 'info-1',
      timestamp: 1000,
      topic: 'Core Web Vitals checklist',
      mode: 'data-story',
      aspect: '16:9',
      prompt: 'prompt text',
      analysis: { title: 'CWV' },
      imageUrl: 'data:image/png;base64,abc',
      model: 'gemini-nano-banana-3',
      quality: 'fast',
    });

    const refinedOnce = createHistoryItem({
      id: 'info-2',
      timestamp: 2000,
      topic: first.topic,
      refinementNote: 'Bolder headlines',
      mode: first.mode,
      aspect: first.aspect,
      prompt: first.prompt,
      analysis: first.analysis,
      imageUrl: 'data:image/png;base64,def',
      model: first.model,
    });

    const refinedTwice = createHistoryItem({
      id: 'info-3',
      timestamp: 3000,
      topic: refinedOnce.topic,
      refinementNote: 'Lighter background',
      mode: refinedOnce.mode,
      aspect: refinedOnce.aspect,
      prompt: refinedOnce.prompt,
      analysis: refinedOnce.analysis,
      imageUrl: 'data:image/png;base64,ghi',
      model: refinedOnce.model,
    });

    expect(refinedOnce.topic).toBe('Core Web Vitals checklist');
    expect(refinedOnce.refinementNote).toBe('Bolder headlines');
    expect(refinedTwice.topic).toBe('Core Web Vitals checklist');
    expect(refinedTwice.refinementNote).toBe('Lighter background');
    expect(refinedTwice.topic).not.toContain('Refined:');
  });

  it('truncates text only when length exceeds maxLength', () => {
    expect(formatTruncatedText('Short topic', 48)).toBe('Short topic');
    expect(formatTruncatedText('A'.repeat(48), 48)).toBe('A'.repeat(48));
    expect(formatTruncatedText('A'.repeat(49), 48)).toBe(`${'A'.repeat(48)}…`);
  });

  it('formats concise mode and model display labels', () => {
    expect(getModeLabel('data-story')).toBe('Data story');
    expect(getModeLabel('technical-deep-dive')).toBe('Technical');
    expect(getQualityLabel('fast')).toBe('Fast (1K)');
    expect(getQualityLabel('studio')).toBe('Studio (2K)');
    expect(getModelLabel('gemini-nano-banana-3', 'fast')).toBe('Fast (1K)');
    expect(getModelLabel('gemini-nano-banana-3', 'studio')).toBe('Studio (2K)');
    expect(getModelLabel('gemini-nano-banana-3')).toBe('Nano Banana 3');
    expect(getModelLabel('custom-model')).toBe('custom-model');
  });

  it('identifies AbortError and rate-limit/quota errors accurately', () => {
    const abortErr = new DOMException('Aborted', 'AbortError');
    expect(isAbortError(abortErr)).toBe(true);
    expect(isAbortError(new Error('Network error'))).toBe(false);

    expect(isRateLimitOrQuotaError(new RateLimitError('Limit reached'))).toBe(true);
    expect(isRateLimitOrQuotaError(new GeminiApiError('Unavailable', 503, 'FREE_TIER_UNAVAILABLE'))).toBe(true);
    expect(isRateLimitOrQuotaError(new GeminiApiError('Bad request', 400, 'INVALID_INPUT'))).toBe(false);
  });

  it('runSelfReviewLoop stops after pass 1 when approved immediately', async () => {
    const initialRender = {
      image: 'data:image/png;base64,draft1',
      mimeType: 'image/png',
      model: 'gemini-nano-banana-3',
      quality: 'fast' as const,
      resolution: '1K',
      aspect: '16:9' as const,
      mode: 'data-story' as const,
    };
    const review = vi.fn().mockResolvedValue({
      approved: true,
      score: 9,
      summary: 'Crisp typography and clear visual hierarchy.',
      issues: [],
      revisionInstruction: '',
      iteration: 1,
    });
    const revise = vi.fn();

    const { finalRender, report } = await runSelfReviewLoop({
      initialRender,
      maxIterations: MAX_SELF_REVIEW_ITERATIONS,
      review,
      revise,
    });

    expect(finalRender.image).toBe('data:image/png;base64,draft1');
    expect(review).toHaveBeenCalledTimes(1);
    expect(revise).not.toHaveBeenCalled();
    expect(report.approved).toBe(true);
    expect(report.revisionsApplied).toBe(0);
    expect(formatSelfReviewMeta(report)).toBe('Self-reviewed');
  });

  it('runSelfReviewLoop requests up to 2 Nano Banana 3 revisions and stops at cap', async () => {
    const initialRender = {
      image: 'data:image/png;base64,draft1',
      mimeType: 'image/png',
      model: 'gemini-nano-banana-3',
      quality: 'fast' as const,
      resolution: '1K',
      aspect: '16:9' as const,
      mode: 'data-story' as const,
    };
    const review = vi
      .fn()
      .mockResolvedValueOnce({
        approved: false,
        score: 6,
        summary: 'Overlapping callout label.',
        issues: ['Label overlaps bar'],
        revisionInstruction: 'Lift the callout label above the bar. Keep palette unchanged.',
        iteration: 1,
      })
      .mockResolvedValueOnce({
        approved: false,
        score: 7,
        summary: 'Low contrast subtitle.',
        issues: ['Subtitle contrast below 4.5:1'],
        revisionInstruction: 'Darken subtitle ink to #14181F. Keep layout and chart unchanged.',
        iteration: 2,
      });
    const revise = vi
      .fn()
      .mockResolvedValueOnce({ ...initialRender, image: 'data:image/png;base64,draft2' })
      .mockResolvedValueOnce({ ...initialRender, image: 'data:image/png;base64,draft3' });

    const phases: string[] = [];
    const { finalRender, report } = await runSelfReviewLoop({
      initialRender,
      maxIterations: 5, // must clamp to MAX_SELF_REVIEW_ITERATIONS (2)
      review,
      revise,
      onProgress: (p) => phases.push(`${p.phase}:${p.iteration}`),
    });

    expect(finalRender.image).toBe('data:image/png;base64,draft3');
    expect(review).toHaveBeenCalledTimes(2);
    expect(revise).toHaveBeenCalledTimes(2);
    expect(revise).toHaveBeenNthCalledWith(1, 'data:image/png;base64,draft1', 'Lift the callout label above the bar. Keep palette unchanged.', 1);
    expect(revise).toHaveBeenNthCalledWith(2, 'data:image/png;base64,draft2', 'Darken subtitle ink to #14181F. Keep layout and chart unchanged.', 2);
    expect(phases).toEqual(['reviewing:1', 'revising:1', 'reviewing:2', 'revising:2']);
    expect(report.maxIterations).toBe(2);
    expect(report.revisionsApplied).toBe(2);
    expect(report.approved).toBe(false);
    expect(formatSelfReviewMeta(report)).toBe('Auto-refined 2×');
  });

  it('runSelfReviewLoop preserves rendered draft on quota failure and propagates AbortError', async () => {
    const initialRender = {
      image: 'data:image/png;base64,draft1',
      mimeType: 'image/png',
      model: 'gemini-nano-banana-3',
      quality: 'fast' as const,
      resolution: '1K',
      aspect: '16:9' as const,
      mode: 'data-story' as const,
    };

    const quotaRes = await runSelfReviewLoop({
      initialRender,
      review: vi.fn().mockResolvedValue({
        approved: false,
        score: 6,
        summary: 'Needs fix',
        issues: ['Tight margin'],
        revisionInstruction: 'Expand outer margin to 6%.',
        iteration: 1,
      }),
      revise: vi.fn().mockRejectedValue(new RateLimitError('Free tier reached')),
    });
    expect(quotaRes.finalRender.image).toBe('data:image/png;base64,draft1');
    expect(quotaRes.report.revisionsApplied).toBe(0);
    expect(quotaRes.report.note).toMatch(/allowance/i);

    await expect(
      runSelfReviewLoop({
        initialRender,
        review: vi.fn().mockRejectedValue(new DOMException('Aborted', 'AbortError')),
        revise: vi.fn(),
      })
    ).rejects.toThrow(/Aborted/);
  });
});
