import React from 'react';
import { VisualMode, AspectRatio, ImageQualityOption } from '../types.ts';
import { getQualityLabel } from '../utils/studio.ts';
import { Wand2, Layers, Sliders, Image as ImageIcon, ChevronDown, ShieldCheck } from 'lucide-react';

interface TopicInputProps {
  topic: string;
  setTopic: (val: string) => void;
  mode: VisualMode;
  setMode: (val: VisualMode) => void;
  aspect: AspectRatio;
  setAspect: (val: AspectRatio) => void;
  quality: ImageQualityOption;
  setQuality: (val: ImageQualityOption) => void;
  autoReview: boolean;
  setAutoReview: (val: boolean) => void;
  instructions: string;
  setInstructions: (val: string) => void;
  onSubmit: () => void;
  isLoading: boolean;
}

const MODES_LIST: Array<{ id: VisualMode; label: string; desc: string }> = [
  { id: 'data-story', label: 'Data story', desc: 'Charts & hero stats' },
  { id: 'executive-summary', label: 'Executive', desc: 'KPIs & matrix' },
  { id: 'technical-deep-dive', label: 'Technical', desc: 'System flow' },
  { id: 'classroom', label: 'Classroom', desc: 'Visual steps' },
  { id: 'quick-slide', label: 'Quick slide', desc: 'Single hero slide' },
  { id: 'brandkit', label: 'Brand kit', desc: 'Palette & type' },
  { id: 'blog-post', label: 'Editorial hero', desc: 'Poster centerpiece' },
  { id: 'portfolio-showcase', label: 'Case study', desc: 'Timeline & grid' },
];

const ASPECT_LIST: Array<{ id: AspectRatio; w: number; h: number }> = [
  { id: '16:9', w: 18, h: 10 },
  { id: '1:1', w: 13, h: 13 },
  { id: '9:16', w: 9, h: 16 },
  { id: '3:4', w: 11, h: 14 },
  { id: '4:3', w: 15, h: 11 },
  { id: '1:4', w: 5, h: 16 },
  { id: '3:2', w: 16, h: 11 },
  { id: '21:9', w: 20, h: 9 },
];

const STARTERS: Array<{ label: string; prompt: string }> = [
  {
    label: 'Renewables 2024–2030',
    prompt: 'Global renewable energy transition trends 2024 to 2030 with key solar and wind growth metrics',
  },
  {
    label: 'Multi-agent patterns',
    prompt: 'Multi-agent AI orchestration architecture comparing Centralized vs Choreographed patterns',
  },
  {
    label: 'Core Web Vitals',
    prompt: 'Core Web Vitals checklist: LCP, INP, and CLS optimization best practices for frontend engineers',
  },
  {
    label: 'Postgres vs BigQuery',
    prompt: 'PostgreSQL vs BigQuery for analytical query workloads: throughput, cost, and index tradeoffs',
  },
];

export const TopicInput: React.FC<TopicInputProps> = ({
  topic,
  setTopic,
  mode,
  setMode,
  aspect,
  setAspect,
  quality,
  setQuality,
  autoReview,
  setAutoReview,
  instructions,
  setInstructions,
  onSubmit,
  isLoading,
}) => {
  const handleTextareaKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter' && topic.trim() && !isLoading) {
      e.preventDefault();
      onSubmit();
    }
  };

  return (
    <section className="panel-card" aria-label="Infographic configuration">
      <div className="form-group">
        <label className="form-label" htmlFor="topic-input">Topic or notes</label>
        <textarea
          id="topic-input"
          className="form-textarea"
          placeholder="Paste notes, metrics, or a topic to visualize..."
          value={topic}
          onChange={(e) => setTopic(e.target.value)}
          onKeyDown={handleTextareaKeyDown}
          disabled={isLoading}
        />
        <div className="starters-row" role="group" aria-labelledby="starters-label">
          <span id="starters-label" className="starters-label">Starters:</span>
          {STARTERS.map((starter) => (
            <button
              key={starter.label}
              type="button"
              className="starter-chip"
              onClick={() => setTopic(starter.prompt)}
              disabled={isLoading}
              title={starter.prompt}
            >
              {starter.label}
            </button>
          ))}
        </div>
      </div>

      <div className="form-group">
        <span id="mode-label" className="form-label">
          <Layers size={14} aria-hidden="true" />
          <span>Visual mode</span>
        </span>
        <div className="mode-grid" role="group" aria-labelledby="mode-label">
          {MODES_LIST.map((m) => (
            <button
              key={m.id}
              type="button"
              className={`mode-btn ${mode === m.id ? 'active' : ''}`}
              aria-pressed={mode === m.id}
              onClick={() => setMode(m.id)}
              disabled={isLoading}
            >
              <span className="mode-name">{m.label}</span>
              <span className="mode-desc">{m.desc}</span>
            </button>
          ))}
        </div>
      </div>

      <details className="options-disclosure">
        <summary className="options-summary">
          <span>Options</span>
          <span className="options-summary-right">
            <span>
              {aspect} · {getQualityLabel(quality)}
              {autoReview ? ' · Auto review' : ''}
            </span>
            <ChevronDown size={15} className="options-chevron" aria-hidden="true" />
          </span>
        </summary>

        <div className="options-body">
          <div className="form-group">
            <span id="aspect-label" className="form-label">Aspect ratio</span>
            <div className="aspect-row" role="group" aria-labelledby="aspect-label">
              {ASPECT_LIST.map((ar) => (
                <button
                  key={ar.id}
                  type="button"
                  className={`aspect-btn ${aspect === ar.id ? 'active' : ''}`}
                  aria-pressed={aspect === ar.id}
                  onClick={() => setAspect(ar.id)}
                  disabled={isLoading}
                >
                  <span
                    className="aspect-glyph"
                    style={{ width: `${ar.w}px`, height: `${ar.h}px` }}
                    aria-hidden="true"
                  />
                  <span>{ar.id}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="form-group">
            <span id="image-model-label" className="form-label">
              <ImageIcon size={14} aria-hidden="true" />
              <span>Render quality</span>
            </span>
            <div className="model-grid" role="group" aria-labelledby="image-model-label">
              <button
                type="button"
                className={`mode-btn ${quality === 'fast' ? 'active' : ''}`}
                aria-pressed={quality === 'fast'}
                onClick={() => setQuality('fast')}
                disabled={isLoading}
              >
                <span className="mode-name">Fast (1K)</span>
                <span className="mode-desc">Quick default</span>
              </button>
              <button
                type="button"
                className={`mode-btn ${quality === 'studio' ? 'active' : ''}`}
                aria-pressed={quality === 'studio'}
                onClick={() => setQuality('studio')}
                disabled={isLoading}
              >
                <span className="mode-name">Studio (2K)</span>
                <span className="mode-desc">Crisp detail · BYOK</span>
              </button>
            </div>
          </div>

          <div className="form-group">
            <span id="self-review-label" className="form-label">
              <ShieldCheck size={14} aria-hidden="true" />
              <span>Self-review</span>
            </span>
            <div className="model-grid" role="group" aria-labelledby="self-review-label">
              <button
                type="button"
                className={`mode-btn ${autoReview ? 'active' : ''}`}
                aria-pressed={autoReview}
                onClick={() => setAutoReview(true)}
                disabled={isLoading}
              >
                <span className="mode-name">Auto (≤2 fixes)</span>
                <span className="mode-desc">Checks before showing</span>
              </button>
              <button
                type="button"
                className={`mode-btn ${!autoReview ? 'active' : ''}`}
                aria-pressed={!autoReview}
                onClick={() => setAutoReview(false)}
                disabled={isLoading}
              >
                <span className="mode-name">Off</span>
                <span className="mode-desc">First render</span>
              </button>
            </div>
          </div>

          <div className="form-group">
            <label className="form-label" htmlFor="instructions-input">
              <Sliders size={14} aria-hidden="true" />
              <span>Custom instructions (optional)</span>
            </label>
            <input
              id="instructions-input"
              type="text"
              className="form-input"
              placeholder="e.g. Dark slate background, emerald accents, 3 key stats"
              value={instructions}
              onChange={(e) => setInstructions(e.target.value)}
              disabled={isLoading}
            />
          </div>
        </div>
      </details>

      <div className="desktop-generate-wrap">
        <button
          type="button"
          className="btn-primary"
          onClick={onSubmit}
          disabled={isLoading || !topic.trim()}
        >
          <Wand2 size={16} aria-hidden="true" />
          <span>{isLoading ? 'Generating…' : 'Generate'}</span>
        </button>
      </div>
    </section>
  );
};
