import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  prepareInfographic,
  renderInfographic,
  refineInfographic,
  reviewInfographic,
  validateApiKey,
  RateLimitError,
} from './api.ts';

describe('Infographic Agent API Client', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('prepares infographic analysis and prompt', async () => {
    const mockResponse = {
      analysis: {
        title: 'Test Infographic',
        subtitle: 'Visual Overview',
        dataPointsCount: 4,
        sectionsCount: 3,
        brandColors: ['#0F172A', '#F8FAFC', '#0F766E'],
      },
      prompt: 'Generate a professional infographic image: test visual instructions',
    };

    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      headers: new Headers({ 'content-type': 'application/json' }),
      json: async () => mockResponse,
    } as unknown as Response);

    const result = await prepareInfographic({
      topic: 'AI Systems',
      mode: 'data-story',
      aspect: '16:9',
    });

    expect(result.analysis.title).toBe('Test Infographic');
    expect(result.prompt).toContain('Generate a professional infographic image');
    expect(globalThis.fetch).toHaveBeenCalledWith(
      '/api/infographic-agent/prepare',
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({ 'Content-Type': 'application/json' }),
      })
    );
  });

  it('throws RateLimitError on 429 status code', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 429,
      headers: new Headers({ 'content-type': 'application/json' }),
      json: async () => ({
        error: 'Daily rate limit reached. Connect your personal Gemini API key.',
        code: 'RATE_LIMITED',
        retryAfter: 3600,
      }),
    } as unknown as Response);

    await expect(
      prepareInfographic({
        topic: 'AI Systems',
        mode: 'data-story',
        aspect: '16:9',
      })
    ).rejects.toThrow(RateLimitError);
  });

  it('renders fast 1K infographic image with gemini-nano-banana-3 by default', async () => {
    const mockResponse = {
      image: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
      model: 'gemini-nano-banana-3',
      quality: 'fast',
      resolution: '1K',
      aspect: '16:9',
    };

    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      headers: new Headers({ 'content-type': 'application/json' }),
      json: async () => mockResponse,
    } as unknown as Response);
    globalThis.fetch = fetchMock;

    const result = await renderInfographic({
      prompt: 'Generate a professional infographic image: clean layout',
      mode: 'data-story',
      aspect: '16:9',
      quality: 'fast',
    });

    expect(result.image).toContain('data:image/png;base64,');
    expect(result.model).toBe('gemini-nano-banana-3');
    expect(result.quality).toBe('fast');
    const body = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(body.quality).toBe('fast');
    expect(body.model).toBe('gemini-nano-banana-3');
    expect(body.imageModel).toBe('gemini-nano-banana-3');
  });

  it('renders studio 2K infographic image with gemini-nano-banana-3', async () => {
    const mockResponse = {
      image: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
      model: 'gemini-nano-banana-3',
      quality: 'studio',
      resolution: '2K',
      aspect: '16:9',
    };

    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      headers: new Headers({ 'content-type': 'application/json' }),
      json: async () => mockResponse,
    } as unknown as Response);
    globalThis.fetch = fetchMock;

    const result = await renderInfographic({
      prompt: 'Generate a professional infographic image',
      mode: 'data-story',
      aspect: '16:9',
      quality: 'studio',
    });

    expect(result.model).toBe('gemini-nano-banana-3');
    expect(result.quality).toBe('studio');
    const body = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(body.quality).toBe('studio');
    expect(body.model).toBe('gemini-nano-banana-3');
    expect(body.imageModel).toBe('gemini-nano-banana-3');
  });

  it('validates api key correctly', async () => {
    globalThis.fetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      headers: new Headers({ 'content-type': 'application/json' }),
      json: async () => ({ valid: true }),
    } as unknown as Response);

    const isValid = await validateApiKey('AIzaSyValidTestKey');
    expect(isValid).toBe(true);
  });

  it('forwards AbortSignal to prepare, render, and refine requests', async () => {
    const controller = new AbortController();
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      headers: new Headers({ 'content-type': 'application/json' }),
      json: async () => ({
        analysis: { title: 'Test' },
        prompt: 'Prompt',
        image: 'data:image/png;base64,abc',
        model: 'gemini-nano-banana-3',
        quality: 'fast',
        resolution: '1K',
        aspect: '16:9',
        mode: 'data-story',
      }),
    } as unknown as Response);
    globalThis.fetch = fetchMock;

    await prepareInfographic({
      topic: 'AI Systems',
      mode: 'data-story',
      aspect: '16:9',
      signal: controller.signal,
    });
    expect(fetchMock.mock.calls[0][1].signal).toBe(controller.signal);

    await renderInfographic({
      prompt: 'Prompt',
      mode: 'data-story',
      aspect: '16:9',
      signal: controller.signal,
    });
    expect(fetchMock.mock.calls[1][1].signal).toBe(controller.signal);

    await refineInfographic({
      prompt: 'Prompt',
      mode: 'data-story',
      aspect: '16:9',
      previousImageBase64: 'data:image/png;base64,abc',
      editInstruction: 'Bolder headlines',
      signal: controller.signal,
    });
    expect(fetchMock.mock.calls[2][1].signal).toBe(controller.signal);
    const refineBody = JSON.parse(fetchMock.mock.calls[2][1].body);
    expect(refineBody.editInstruction).toBe('Bolder headlines');
    expect(refineBody.previousImageBase64).toBe('data:image/png;base64,abc');
    expect('previousImage' in refineBody).toBe(false);

    await reviewInfographic({
      imageBase64: 'data:image/png;base64,abc',
      prompt: 'Prompt',
      analysis: { title: 'Test' },
      allTextStrings: ['Test'],
      mode: 'data-story',
      aspect: '16:9',
      iteration: 1,
      apiKey: 'test-api-key-fixture',
      signal: controller.signal,
    });
    expect(fetchMock.mock.calls[3][0]).toBe('/api/infographic-agent/review');
    expect(fetchMock.mock.calls[3][1].signal).toBe(controller.signal);
    const reviewBody = JSON.parse(fetchMock.mock.calls[3][1].body);
    expect(reviewBody.iteration).toBe(1);
    expect(reviewBody.imageBase64).toBe('data:image/png;base64,abc');
    expect('image' in reviewBody).toBe(false);
    expect(reviewBody.allTextStrings).toEqual(['Test']);
  });
});
