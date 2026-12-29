import React from 'react';
import { AspectRatio, ImageQualityOption, VisualMode } from '../types.ts';
import { formatTruncatedText, getModeLabel, getQualityLabel } from '../utils/studio.ts';

interface CanvasBlueprintProps {
  mode: VisualMode;
  aspect: AspectRatio;
  quality: ImageQualityOption;
  autoReview: boolean;
  topic: string;
}

const FRAME_DIMS: Record<AspectRatio, { w: number; h: number }> = {
  '16:9': { w: 460, h: 259 },
  '1:1': { w: 290, h: 290 },
  '9:16': { w: 196, h: 348 },
  '3:4': { w: 236, h: 315 },
  '4:3': { w: 380, h: 285 },
  '1:4': { w: 120, h: 356 },
  '3:2': { w: 420, h: 280 },
  '21:9': { w: 480, h: 206 },
};

const SchematicBody: React.FC<{ mode: VisualMode }> = ({ mode }) => {
  switch (mode) {
    case 'executive-summary':
      return (
        <div className="bp-body bp-exec" aria-hidden="true">
          <div className="bp-kpis">
            <span className="bp-kpi bp-kpi-accent" />
            <span className="bp-kpi" />
            <span className="bp-kpi" />
          </div>
          <div className="bp-matrix">
            <span className="bp-cell bp-cell-hero" />
            <span className="bp-cell" />
            <span className="bp-cell" />
            <span className="bp-cell" />
          </div>
        </div>
      );
    case 'technical-deep-dive':
      return (
        <div className="bp-body bp-tech" aria-hidden="true">
          <div className="bp-flow-row">
            <span className="bp-node" />
            <span className="bp-arrow" />
            <span className="bp-node bp-node-accent" />
            <span className="bp-arrow" />
            <span className="bp-node" />
          </div>
          <div className="bp-layer" />
        </div>
      );
    case 'classroom':
      return (
        <div className="bp-body bp-steps" aria-hidden="true">
          <div className="bp-step"><span className="bp-dot bp-dot-accent" /><span className="bp-line" /></div>
          <div className="bp-step"><span className="bp-dot" /><span className="bp-line" /></div>
          <div className="bp-step"><span className="bp-dot" /><span className="bp-line" /></div>
        </div>
      );
    case 'quick-slide':
      return (
        <div className="bp-body bp-slide" aria-hidden="true">
          <span className="bp-hero-shape" />
          <span className="bp-line bp-line-short" />
        </div>
      );
    case 'brandkit':
      return (
        <div className="bp-body bp-brand" aria-hidden="true">
          <div className="bp-swatches">
            <span className="bp-swatch bp-swatch-1" />
            <span className="bp-swatch bp-swatch-2" />
            <span className="bp-swatch bp-swatch-3" />
          </div>
          <div className="bp-specimen">Aa</div>
        </div>
      );
    case 'blog-post':
      return (
        <div className="bp-body bp-editorial" aria-hidden="true">
          <div className="bp-editorial-copy">
            <span className="bp-line bp-line-strong" />
            <span className="bp-line bp-line-short" />
          </div>
          <span className="bp-editorial-art" />
        </div>
      );
    case 'portfolio-showcase':
      return (
        <div className="bp-body bp-case" aria-hidden="true">
          <span className="bp-artifact" />
          <div className="bp-timeline">
            <span className="bp-dot bp-dot-accent" />
            <span className="bp-rail" />
            <span className="bp-dot" />
            <span className="bp-rail" />
            <span className="bp-dot" />
          </div>
        </div>
      );
    case 'data-story':
    default:
      return (
        <div className="bp-body bp-chart" aria-hidden="true">
          <div className="bp-bars">
            <span className="bp-bar" style={{ height: '38%' }} />
            <span className="bp-bar" style={{ height: '62%' }} />
            <span className="bp-bar bp-bar-accent" style={{ height: '92%' }} />
            <span className="bp-bar" style={{ height: '54%' }} />
          </div>
          <div className="bp-hero-stat">
            <span className="bp-stat-block" />
            <span className="bp-line bp-line-short" />
          </div>
        </div>
      );
  }
};

export const CanvasBlueprint: React.FC<CanvasBlueprintProps> = ({
  mode,
  aspect,
  quality,
  autoReview,
  topic,
}) => {
  const dims = FRAME_DIMS[aspect] ?? FRAME_DIMS['16:9'];
  const previewTitle = topic.trim() ? formatTruncatedText(topic.trim(), 52) : '';

  return (
    <section className="panel-card blueprint-card" aria-label="Canvas preview">
      <div className="blueprint-stage">
        <div
          className="blueprint-frame"
          style={{
            aspectRatio: `${dims.w} / ${dims.h}`,
            maxWidth: `${dims.w}px`,
            maxHeight: `${dims.h}px`,
          }}
        >
          <div className="bp-header">
            {previewTitle ? (
              <div className="bp-live-title">{previewTitle}</div>
            ) : (
              <span className="bp-title-bar" aria-hidden="true" />
            )}
            <span className="bp-mode-pill">{getModeLabel(mode)}</span>
          </div>

          <SchematicBody mode={mode} />

          <div className="bp-footer" aria-hidden="true">
            <span className="bp-caption-bar" />
            <span className="bp-ratio-tag">{aspect}</span>
          </div>
        </div>
      </div>

      <div className="blueprint-meta-row">
        <ol className="blueprint-pipeline" aria-label="Generation stages">
          <li>1 Plan</li>
          <li aria-hidden="true" className="blueprint-sep">→</li>
          <li>2 Render</li>
          {autoReview && (
            <>
              <li aria-hidden="true" className="blueprint-sep">→</li>
              <li>3 Auto-review (≤2)</li>
            </>
          )}
        </ol>
        <span className="blueprint-spec">
          {aspect} · {getQualityLabel(quality)}
        </span>
      </div>
    </section>
  );
};
