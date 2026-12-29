import React, { useState, useRef, useEffect } from 'react';
import {
  VisualMode,
  AspectRatio,
  ImageQualityOption,
  InfographicAnalysis,
  HistoryItem,
  SelfReviewReport,
} from './types.ts';
import {
  prepareInfographic,
  renderInfographic,
  refineInfographic,
  reviewInfographic,
} from './services/api.ts';
import {
  MAX_SELF_REVIEW_ITERATIONS,
  SelfReviewProgress,
  createHistoryItem,
  formatTruncatedText,
  getModeLabel,
  isAbortError,
  isRateLimitOrQuotaError,
  runSelfReviewLoop,
} from './utils/studio.ts';
import { Header } from './components/Header.tsx';
import { GeminiKeyDialog } from './components/GeminiKeyDialog.tsx';
import { TopicInput } from './components/TopicInput.tsx';
import { ResearchPlanView, PaletteSwatches } from './components/ResearchPlanView.tsx';
import { ResultView } from './components/ResultView.tsx';
import { RefineSection } from './components/RefineSection.tsx';
import { CanvasBlueprint } from './components/CanvasBlueprint.tsx';
import { AlertCircle, Check, ChevronDown, History, Loader2, Wand2 } from 'lucide-react';

export const App: React.FC = () => {
  const [apiKey, setApiKey] = useState<string | null>(null);
  const [isKeyDialogOpen, setIsKeyDialogOpen] = useState(false);

  const [topic, setTopic] = useState('');
  const [mode, setMode] = useState<VisualMode>('data-story');
  const [aspect, setAspect] = useState<AspectRatio>('16:9');
  const [quality, setQuality] = useState<ImageQualityOption>('fast');
  const [autoReview, setAutoReview] = useState(true);
  const [instructions, setInstructions] = useState('');

  // Workflow states
  const [isPlanning, setIsPlanning] = useState(false);
  const [isRendering, setIsRendering] = useState(false);
  const [reviewStatus, setReviewStatus] = useState<SelfReviewProgress | null>(null);
  const [isRefining, setIsRefining] = useState(false);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [currentAnalysis, setCurrentAnalysis] = useState<InfographicAnalysis | null>(null);
  const [currentPrompt, setCurrentPrompt] = useState<string | null>(null);
  const [currentImage, setCurrentImage] = useState<string | null>(null);
  const [currentSelfReview, setCurrentSelfReview] = useState<SelfReviewReport | null>(null);
  const [currentRenderModel, setCurrentRenderModel] = useState<string>('gemini-nano-banana-3');
  const [currentRenderQuality, setCurrentRenderQuality] = useState<ImageQualityOption>('fast');

  // Session history
  const [history, setHistory] = useState<HistoryItem[]>([]);

  const abortControllerRef = useRef<AbortController | null>(null);
  const outputColRef = useRef<HTMLDivElement>(null);

  const isReviewing = reviewStatus !== null;
  const isBusy = isPlanning || isRendering || isReviewing || isRefining;

  useEffect(() => {
    if (!isBusy) return;

    setElapsedSeconds(0);
    const interval = window.setInterval(() => {
      setElapsedSeconds((prev) => prev + 1);
    }, 1000);

    return () => window.clearInterval(interval);
  }, [isBusy]);

  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort();
    };
  }, []);

  const scrollOutputIntoViewOnMobile = () => {
    if (typeof window === 'undefined' || window.innerWidth >= 1024) return;
    const prefersReducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    outputColRef.current?.scrollIntoView({
      behavior: prefersReducedMotion ? 'auto' : 'smooth',
      block: 'start',
    });
  };

  const handleCancel = () => {
    abortControllerRef.current?.abort();
    abortControllerRef.current = null;
  };

  const handleApiError = (err: unknown, fallbackMessage: string) => {
    if (isAbortError(err)) {
      return;
    }
    if (isRateLimitOrQuotaError(err)) {
      const msg =
        err instanceof Error && err.message
          ? err.message
          : 'Daily allowance reached. Connect your Gemini API key to continue.';
      setErrorMessage(msg);
      setIsKeyDialogOpen(true);
    } else if (err instanceof Error) {
      setErrorMessage(err.message);
    } else {
      setErrorMessage(fallbackMessage);
    }
  };

  const handleGenerate = async () => {
    const trimmedTopic = topic.trim();
    if (!trimmedTopic || isBusy) return;

    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;

    setErrorMessage(null);
    setCurrentAnalysis(null);
    setCurrentPrompt(null);
    setCurrentImage(null);
    setCurrentSelfReview(null);
    setReviewStatus(null);
    setIsPlanning(true);
    scrollOutputIntoViewOnMobile();

    try {
      // Stage 1: Plan layout & synthesized prompt
      const planRes = await prepareInfographic({
        topic: trimmedTopic,
        mode,
        aspect,
        instructions: instructions.trim() || undefined,
        apiKey,
        signal: controller.signal,
      });

      setCurrentAnalysis(planRes.analysis);
      setCurrentPrompt(planRes.prompt);
      setIsPlanning(false);

      // Stage 2: Render draft while showing live Stage 1 plan preview
      setIsRendering(true);
      const initialRender = await renderInfographic({
        prompt: planRes.prompt,
        mode,
        aspect,
        quality,
        apiKey,
        signal: controller.signal,
      });
      setIsRendering(false);

      // Stage 3: Self-review and request up to 2 Nano Banana 3 fixes before displaying
      let finalRender = initialRender;
      let selfReviewReport: SelfReviewReport | undefined;

      if (autoReview) {
        const reviewed = await runSelfReviewLoop({
          initialRender,
          maxIterations: MAX_SELF_REVIEW_ITERATIONS,
          review: (imageBase64, iteration) =>
            reviewInfographic({
              imageBase64,
              prompt: planRes.prompt,
              analysis: planRes.analysis,
              allTextStrings: planRes.allTextStrings,
              mode,
              aspect,
              iteration,
              apiKey,
              signal: controller.signal,
            }),
          revise: (imageBase64, editInstruction) =>
            refineInfographic({
              prompt: planRes.prompt,
              mode,
              aspect,
              quality,
              previousImageBase64: imageBase64,
              editInstruction,
              apiKey,
              signal: controller.signal,
            }),
          onProgress: (status) => setReviewStatus(status),
        });
        finalRender = reviewed.finalRender;
        selfReviewReport = reviewed.report;
        setReviewStatus(null);
      }

      setCurrentImage(finalRender.image);
      setCurrentSelfReview(selfReviewReport ?? null);
      setCurrentRenderModel(finalRender.model);
      setCurrentRenderQuality(finalRender.quality ?? quality);

      const newItem = createHistoryItem({
        topic: trimmedTopic,
        mode,
        aspect,
        prompt: planRes.prompt,
        analysis: planRes.analysis,
        imageUrl: finalRender.image,
        model: finalRender.model,
        quality: finalRender.quality ?? quality,
        resolution: finalRender.resolution,
        selfReview: selfReviewReport,
      });
      setHistory((prev) => [newItem, ...prev]);
    } catch (err) {
      handleApiError(err, 'An unexpected error occurred while generating the infographic.');
    } finally {
      if (abortControllerRef.current === controller) {
        abortControllerRef.current = null;
      }
      setIsPlanning(false);
      setIsRendering(false);
      setReviewStatus(null);
    }
  };

  const handleRefine = async (instruction: string) => {
    if (!currentImage || !currentPrompt || isBusy) return;

    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;

    setErrorMessage(null);
    setIsRefining(true);

    try {
      const renderRes = await refineInfographic({
        prompt: currentPrompt,
        mode,
        aspect,
        quality,
        previousImageBase64: currentImage,
        editInstruction: instruction,
        apiKey,
        signal: controller.signal,
      });

      setCurrentImage(renderRes.image);
      setCurrentSelfReview(null);
      setCurrentRenderModel(renderRes.model);
      setCurrentRenderQuality(renderRes.quality ?? quality);

      const refinedItem = createHistoryItem({
        topic: topic.trim() || currentAnalysis?.title || 'Infographic',
        refinementNote: instruction,
        mode,
        aspect,
        prompt: currentPrompt,
        analysis: currentAnalysis || {},
        imageUrl: renderRes.image,
        model: renderRes.model,
        quality: renderRes.quality ?? quality,
        resolution: renderRes.resolution,
      });
      setHistory((prev) => [refinedItem, ...prev]);
    } catch (err) {
      handleApiError(err, 'Failed to refine infographic.');
    } finally {
      if (abortControllerRef.current === controller) {
        abortControllerRef.current = null;
      }
      setIsRefining(false);
    }
  };

  const handleSelectHistory = (item: HistoryItem) => {
    if (isBusy) return;
    setErrorMessage(null);
    setTopic(item.topic);
    setMode(item.mode);
    setAspect(item.aspect);
    setCurrentPrompt(item.prompt);
    setCurrentAnalysis(item.analysis);
    setCurrentImage(item.imageUrl);
    setCurrentSelfReview(item.selfReview ?? null);
    setCurrentRenderModel(item.model);
    setCurrentRenderQuality(item.quality ?? 'fast');
    scrollOutputIntoViewOnMobile();
  };

  const isGenerating = isPlanning || isRendering || isReviewing;

  const progressTitle = isPlanning
    ? 'Planning layout…'
    : isRendering
      ? 'Rendering draft…'
      : reviewStatus?.phase === 'revising'
        ? `Refining infographic (${reviewStatus.iteration}/${reviewStatus.maxIterations})…`
        : reviewStatus
          ? `Self-reviewing draft (${reviewStatus.iteration}/${reviewStatus.maxIterations})…`
          : 'Generating…';

  const progressSubtitle = isPlanning
    ? 'Structuring sections, takeaways, and color palette.'
    : isRendering
      ? 'Drawing typography, charts, and visual hierarchy with Nano Banana 3.'
      : reviewStatus?.phase === 'revising'
        ? (reviewStatus.summary || 'Applying targeted visual fixes with Nano Banana 3 before showing.')
        : 'Checking spelling, legibility, contrast, and visual hierarchy before showing.';

  return (
    <div className="app-container">
      <a href="#main-content" className="skip-link">
        Skip to content
      </a>

      <Header apiKey={apiKey} onOpenKeyDialog={() => setIsKeyDialogOpen(true)} />

      <main id="main-content" className="main-content" tabIndex={-1}>
        {errorMessage && (
          <div className="alert-banner error" role="alert">
            <div>
              <div className="alert-title">
                <AlertCircle size={16} aria-hidden="true" />
                <span>Error</span>
              </div>
              <div className="alert-body">{errorMessage}</div>
            </div>
            {!apiKey && (
              <button
                type="button"
                className="alert-action-btn"
                onClick={() => setIsKeyDialogOpen(true)}
              >
                Add API key
              </button>
            )}
          </div>
        )}

        <div className="studio-grid">
          <div className="studio-input-col">
            <TopicInput
              topic={topic}
              setTopic={setTopic}
              mode={mode}
              setMode={setMode}
              aspect={aspect}
              setAspect={setAspect}
              quality={quality}
              setQuality={setQuality}
              autoReview={autoReview}
              setAutoReview={setAutoReview}
              instructions={instructions}
              setInstructions={setInstructions}
              onSubmit={handleGenerate}
              isLoading={isBusy}
            />
          </div>

          <div className="studio-output-col" ref={outputColRef}>
            {isGenerating && (
              <section className="panel-card progress-card" role="status" aria-live="polite">
                <div className="progress-header">
                  <div className="progress-heading-group">
                    <Loader2 size={18} className="icon-spin accent-icon" aria-hidden="true" />
                    <div>
                      <h2 className="progress-title">{progressTitle}</h2>
                      <p className="progress-subtitle">{progressSubtitle}</p>
                    </div>
                  </div>

                  <div className="progress-controls">
                    <span className="elapsed-badge">{elapsedSeconds}s</span>
                    <button type="button" className="btn-secondary" onClick={handleCancel}>
                      Cancel
                    </button>
                  </div>
                </div>

                <ol className="stage-list">
                  <li className={`stage-item ${isPlanning ? 'active' : 'complete'}`}>
                    <span className="stage-marker" aria-hidden="true">
                      {isPlanning ? '1' : <Check size={12} />}
                    </span>
                    <span>Stage 1: Plan layout &amp; prompt</span>
                  </li>
                  <li
                    className={`stage-item ${
                      isRendering ? 'active' : isReviewing ? 'complete' : ''
                    }`}
                  >
                    <span className="stage-marker" aria-hidden="true">
                      {isReviewing ? <Check size={12} /> : '2'}
                    </span>
                    <span>Stage 2: Render infographic</span>
                  </li>
                  {autoReview && (
                    <li className={`stage-item ${isReviewing ? 'active' : ''}`}>
                      <span className="stage-marker" aria-hidden="true">3</span>
                      <span>
                        Stage 3: Self-review &amp; refine (up to {MAX_SELF_REVIEW_ITERATIONS} fixes)
                      </span>
                    </li>
                  )}
                </ol>

                {(isRendering || isReviewing) && currentAnalysis && (
                  <div className="live-plan-preview">
                    <div className="live-plan-eyebrow">Stage 1 plan ready</div>
                    {currentAnalysis.title && (
                      <h3 className="analysis-title">{currentAnalysis.title}</h3>
                    )}
                    {currentAnalysis.subtitle && (
                      <p className="analysis-subtitle">{currentAnalysis.subtitle}</p>
                    )}
                    {(typeof currentAnalysis.dataPointsCount === 'number' ||
                      typeof currentAnalysis.sectionsCount === 'number') && (
                      <div className="analysis-stat-row">
                        {typeof currentAnalysis.dataPointsCount === 'number' && (
                          <div className="analysis-stat">
                            <span className="stat-val">{currentAnalysis.dataPointsCount}</span>
                            <span className="stat-label">Data points</span>
                          </div>
                        )}
                        {typeof currentAnalysis.sectionsCount === 'number' && (
                          <div className="analysis-stat">
                            <span className="stat-val">{currentAnalysis.sectionsCount}</span>
                            <span className="stat-label">Layout sections</span>
                          </div>
                        )}
                      </div>
                    )}
                    {Array.isArray(currentAnalysis.brandColors) &&
                      currentAnalysis.brandColors.length > 0 && (
                        <PaletteSwatches colors={currentAnalysis.brandColors} />
                      )}
                  </div>
                )}
              </section>
            )}

            {!isGenerating && currentImage && (
              <div className="output-stack">
                {isRefining && (
                  <div className="refining-banner" role="status" aria-live="polite">
                    <div className="refining-banner-text">
                      <Loader2 size={16} className="icon-spin accent-icon" aria-hidden="true" />
                      <span>Refining…</span>
                    </div>
                    <div className="progress-controls">
                      <span className="elapsed-badge">{elapsedSeconds}s</span>
                      <button type="button" className="btn-secondary" onClick={handleCancel}>
                        Cancel
                      </button>
                    </div>
                  </div>
                )}

                <ResultView
                  imageUrl={currentImage}
                  topic={topic}
                  mode={mode}
                  aspect={aspect}
                  model={currentRenderModel}
                  quality={currentRenderQuality}
                  selfReview={currentSelfReview}
                />

                <RefineSection onRefine={handleRefine} isRefining={isRefining} />

                {currentAnalysis && currentPrompt && (
                  <details className="plan-disclosure">
                    <summary className="plan-disclosure-summary">
                      <span>{currentSelfReview?.enabled ? 'Plan, review & prompt' : 'Plan & prompt'}</span>
                      <ChevronDown size={16} className="options-chevron" aria-hidden="true" />
                    </summary>
                    <div className="plan-disclosure-body">
                      <ResearchPlanView
                        analysis={currentAnalysis}
                        prompt={currentPrompt}
                        selfReview={currentSelfReview}
                      />
                    </div>
                  </details>
                )}
              </div>
            )}

            {!isGenerating && !currentImage && (
              <CanvasBlueprint
                mode={mode}
                aspect={aspect}
                quality={quality}
                autoReview={autoReview}
                topic={topic}
              />
            )}
          </div>

          {history.length > 0 && (
            <section className="studio-history-col panel-card" aria-labelledby="history-heading">
              <h2 id="history-heading" className="panel-title panel-title-sm">
                <History size={15} aria-hidden="true" />
                <span>Session history ({history.length})</span>
              </h2>
              <div className="history-list">
                {history.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    className="mode-btn history-item-btn"
                    onClick={() => handleSelectHistory(item)}
                    disabled={isBusy}
                  >
                    <span className="mode-name">{formatTruncatedText(item.topic, 48)}</span>
                    {item.refinementNote && (
                      <span className="history-note">
                        Refined: {formatTruncatedText(item.refinementNote, 48)}
                      </span>
                    )}
                    <span className="mode-desc">
                      {new Date(item.timestamp).toLocaleTimeString()} · {getModeLabel(item.mode)} · {item.aspect}
                    </span>
                  </button>
                ))}
              </div>
            </section>
          )}
        </div>
      </main>

      <div className="mobile-generate-bar">
        {isBusy ? (
          <>
            <button type="button" className="btn-primary" disabled>
              <Loader2 size={16} className="icon-spin" aria-hidden="true" />
              <span>{isRefining ? 'Refining…' : 'Generating…'}</span>
            </button>
            <button type="button" className="btn-secondary" onClick={handleCancel}>
              Cancel
            </button>
          </>
        ) : (
          <button
            type="button"
            className="btn-primary"
            onClick={handleGenerate}
            disabled={!topic.trim()}
          >
            <Wand2 size={16} aria-hidden="true" />
            <span>Generate</span>
          </button>
        )}
      </div>

      <GeminiKeyDialog
        open={isKeyDialogOpen}
        onClose={() => setIsKeyDialogOpen(false)}
        apiKey={apiKey}
        onSaveKey={setApiKey}
      />
    </div>
  );
};
