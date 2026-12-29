export type VisualMode =
  | 'data-story'
  | 'executive-summary'
  | 'technical-deep-dive'
  | 'classroom'
  | 'quick-slide'
  | 'brandkit'
  | 'blog-post'
  | 'portfolio-showcase'
  | 'custom';

export type AspectRatio =
  | '16:9'
  | '1:1'
  | '9:16'
  | '3:4'
  | '4:3'
  | '1:4'
  | '3:2'
  | '21:9';

export type ImageQualityOption = 'fast' | 'studio';

export type ImageModelOption = 'gemini-nano-banana-3';

export interface InfographicAnalysis {
  title?: string;
  subtitle?: string;
  sectionsCount?: number;
  dataPointsCount?: number;
  brandColors?: string[];
  sourceAttribution?: string;
}

export interface PrepareResponse {
  analysis: InfographicAnalysis;
  prompt: string;
  allTextStrings?: string[];
  mode: VisualMode;
  aspect: AspectRatio;
}

export interface RenderResponse {
  image: string;
  mimeType: string;
  model: string;
  quality?: ImageQualityOption;
  resolution?: string;
  aspect: AspectRatio;
  mode: VisualMode;
}

export interface ReviewResponse {
  approved: boolean;
  score: number;
  summary: string;
  issues: string[];
  revisionInstruction: string;
  iteration: number;
  model?: string;
}

export interface SelfReviewRound {
  iteration: number;
  approved: boolean;
  score: number;
  summary: string;
  issues: string[];
  revisionInstruction?: string;
  appliedRevision: boolean;
}

export interface SelfReviewReport {
  enabled: boolean;
  approved: boolean;
  revisionsApplied: number;
  maxIterations: number;
  rounds: SelfReviewRound[];
  note?: string;
}

export interface HistoryItem {
  id: string;
  timestamp: number;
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
}

export interface QuotaStatus {
  dailyUsed?: number;
  dailyCap?: number;
  remaining?: number;
}
