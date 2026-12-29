import {
  AspectRatio,
  HistoryItem,
  ImageQualityOption,
  InfographicAnalysis,
  RenderResponse,
  ReviewResponse,
  SelfReviewReport,
  SelfReviewRound,
  VisualMode,
} from '../types.ts';
import { GeminiApiError, RateLimitError } from '../services/api.ts';

export const MAX_SELF_REVIEW_ITERATIONS = 2;

const MODE_LABELS: Record<VisualMode, string> = {
  'data-story': 'Data story',
  'executive-summary': 'Executive',
  'technical-deep-dive': 'Technical',
  classroom: 'Classroom',
  'quick-slide': 'Quick slide',
  brandkit: 'Brand kit',
  'blog-post': 'Editorial hero',
  'portfolio-showcase': 'Case study',
  custom: 'Custom',
};

const MODEL_LABELS: Record<string, string> = {
  'gemini-nano-banana-3': 'Nano Banana 3',
  'gemini-3.1-flash-lite-image': 'Fast',
  'gemini-nano-banana-2.1': 'Studio',
};

const QUALITY_LABELS: Record<ImageQualityOption, string> = {
  fast: 'Fast (1K)',
  studio: 'Studio (2K)',
};

export function getModeLabel(mode: VisualMode): string {
  return MODE_LABELS[mode] ?? mode;
}

export function getModelLabel(model: string, quality?: ImageQualityOption): string {
  if (quality && quality in QUALITY_LABELS) {
    return QUALITY_LABELS[quality];
  }
  return MODEL_LABELS[model] ?? model;
}

export function getQualityLabel(quality: ImageQualityOption): string {
  return QUALITY_LABELS[quality] ?? quality;
}

export function formatTruncatedText(text: string, maxLength = 48): string {
  const normalized = text.trim();
  if (normalized.length <= maxLength) {
    return normalized;
  }
  return `${normalized.slice(0, maxLength)}…`;
}

export function createHistoryItem(params: {
  id?: string;
  timestamp?: number;
  topic: string;
  refinementNote?: string;
  mode: VisualMode;
  aspect: AspectRatio;
  prompt: string;
  analysis: InfographicAnalysis;
  imageUrl: string;
  model: string;
  quality?: ImageQualityOption;
  resolution?: string;
  selfReview?: SelfReviewReport;
}): HistoryItem {
  const timestamp = params.timestamp ?? Date.now();
  return {
    id: params.id ?? `info-${timestamp}`,
    timestamp,
    topic: params.topic.trim(),
    ...(params.refinementNote ? { refinementNote: params.refinementNote.trim() } : {}),
    mode: params.mode,
    aspect: params.aspect,
    prompt: params.prompt,
    analysis: params.analysis,
    imageUrl: params.imageUrl,
    model: params.model,
    ...(params.quality ? { quality: params.quality } : {}),
    ...(params.resolution ? { resolution: params.resolution } : {}),
    ...(params.selfReview ? { selfReview: params.selfReview } : {}),
  };
}

export function formatSelfReviewMeta(report?: SelfReviewReport | null): string | null {
  if (!report || !report.enabled) return null;
  if (report.revisionsApplied > 0) {
    return report.approved
      ? `Auto-refined ${report.revisionsApplied}× · Passed`
      : `Auto-refined ${report.revisionsApplied}×`;
  }
  if (report.approved) return 'Self-reviewed';
  return null;
}

export interface SelfReviewProgress {
  phase: 'reviewing' | 'revising';
  iteration: number;
  maxIterations: number;
  summary?: string;
}

export async function runSelfReviewLoop(params: {
  initialRender: RenderResponse;
  maxIterations?: number;
  review: (imageBase64: string, iteration: number) => Promise<ReviewResponse>;
  revise: (imageBase64: string, editInstruction: string, iteration: number) => Promise<RenderResponse>;
  onProgress?: (status: SelfReviewProgress) => void;
}): Promise<{ finalRender: RenderResponse; report: SelfReviewReport }> {
  const maxIterations = Math.max(
    0,
    Math.min(MAX_SELF_REVIEW_ITERATIONS, Math.floor(params.maxIterations ?? MAX_SELF_REVIEW_ITERATIONS))
  );
  let currentRender = params.initialRender;
  const rounds: SelfReviewRound[] = [];
  let revisionsApplied = 0;
  let approved = false;
  let note: string | undefined;

  for (let iteration = 1; iteration <= maxIterations; iteration += 1) {
    params.onProgress?.({ phase: 'reviewing', iteration, maxIterations });

    let verdict: ReviewResponse;
    try {
      verdict = await params.review(currentRender.image, iteration);
    } catch (err) {
      if (isAbortError(err)) throw err;
      note = isRateLimitOrQuotaError(err)
        ? 'Self-review paused because the API allowance was reached; showing the latest render.'
        : 'Self-review could not complete; showing the latest render.';
      break;
    }

    const instruction = (verdict.revisionInstruction || '').trim();
    if (verdict.approved || !instruction) {
      rounds.push({
        iteration,
        approved: true,
        score: verdict.score,
        summary: verdict.summary,
        issues: [],
        appliedRevision: false,
      });
      approved = true;
      break;
    }

    params.onProgress?.({
      phase: 'revising',
      iteration,
      maxIterations,
      summary: verdict.summary,
    });

    try {
      const revised = await params.revise(currentRender.image, instruction, iteration);
      currentRender = revised;
      revisionsApplied += 1;
      rounds.push({
        iteration,
        approved: false,
        score: verdict.score,
        summary: verdict.summary,
        issues: verdict.issues || [],
        revisionInstruction: instruction,
        appliedRevision: true,
      });
    } catch (err) {
      if (isAbortError(err)) throw err;
      rounds.push({
        iteration,
        approved: false,
        score: verdict.score,
        summary: verdict.summary,
        issues: verdict.issues || [],
        revisionInstruction: instruction,
        appliedRevision: false,
      });
      note = isRateLimitOrQuotaError(err)
        ? 'Auto-revision paused because the API allowance was reached; showing the latest render.'
        : 'Auto-revision could not complete; showing the latest render.';
      break;
    }
  }

  return {
    finalRender: currentRender,
    report: {
      enabled: maxIterations > 0,
      approved,
      revisionsApplied,
      maxIterations,
      rounds,
      ...(note ? { note } : {}),
    },
  };
}

export function isAbortError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  return 'name' in err && (err as { name?: unknown }).name === 'AbortError';
}

export function isRateLimitOrQuotaError(err: unknown): boolean {
  if (err instanceof RateLimitError) return true;
  if (err instanceof GeminiApiError) {
    return (
      err.statusCode === 429 ||
      err.statusCode === 503 ||
      err.code === 'FREE_TIER_UNAVAILABLE' ||
      err.code === 'FREE_TIER_EXHAUSTED' ||
      err.code === 'RATE_LIMITED' ||
      err.code === 'GEMINI_QUOTA_EXHAUSTED'
    );
  }
  return false;
}
