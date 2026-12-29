import React from 'react';
import { Download, ExternalLink } from 'lucide-react';
import { AspectRatio, ImageQualityOption, SelfReviewReport, VisualMode } from '../types.ts';
import { formatSelfReviewMeta, getModeLabel, getModelLabel } from '../utils/studio.ts';

interface ResultViewProps {
  imageUrl: string;
  topic: string;
  mode: VisualMode;
  aspect: AspectRatio;
  model: string;
  quality?: ImageQualityOption;
  selfReview?: SelfReviewReport | null;
}

const RASTER_IMAGE_DATA_URL_RE = /^data:image\/(?:png|jpeg|webp|gif);base64,/i;

export function isSafeImageUrl(url: string): boolean {
  if (!url) return false;
  if (RASTER_IMAGE_DATA_URL_RE.test(url)) return true;
  if (!url.startsWith('https://')) return false;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' && !parsed.username && !parsed.password;
  } catch {
    return false;
  }
}

export const ResultView: React.FC<ResultViewProps> = ({
  imageUrl,
  topic,
  mode,
  aspect,
  model,
  quality,
  selfReview,
}) => {
  const safeImage = isSafeImageUrl(imageUrl);
  const reviewMeta = formatSelfReviewMeta(selfReview);

  const handleDownload = () => {
    if (!safeImage) {
      return;
    }
    const link = document.createElement('a');
    link.href = imageUrl;
    const cleanSlug =
      topic
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '')
        .slice(0, 40) || 'infographic';
    link.download = `${cleanSlug}-${aspect.replace(':', 'x')}.png`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handleOpenNewTab = () => {
    if (!safeImage) {
      return;
    }
    const win = window.open('about:blank', '_blank');
    if (win) {
      win.opener = null;
      const img = win.document.createElement('img');
      img.src = imageUrl;
      img.alt = topic ? `Infographic for ${topic}` : 'Infographic';
      img.style.maxWidth = '100%';
      img.style.height = 'auto';
      img.style.display = 'block';
      win.document.documentElement.style.colorScheme = 'light dark';
      win.document.body.style.margin = '0';
      win.document.body.style.backgroundColor = 'Canvas';
      win.document.body.replaceChildren(img);
    }
  };

  return (
    <div className="result-display">
      <div className="image-preview-wrapper">
        {safeImage ? (
          <img
            src={imageUrl}
            alt={topic ? `Infographic for ${topic}` : 'Generated infographic'}
            className="infographic-image"
          />
        ) : (
          <div className="infographic-image-fallback" role="alert">
            Unable to display image: unsupported URL format.
          </div>
        )}
      </div>

      <div className="image-actions-bar">
        <div className="result-meta">
          {aspect} · {getModeLabel(mode)} · {getModelLabel(model, quality)}
          {reviewMeta ? ` · ${reviewMeta}` : ''}
        </div>

        <div className="result-action-buttons">
          <button
            type="button"
            className="btn-secondary"
            onClick={handleOpenNewTab}
            disabled={!safeImage}
            title="Open image in new tab"
          >
            <ExternalLink size={14} aria-hidden="true" />
            <span>Open</span>
          </button>
          <button
            type="button"
            className="btn-primary btn-primary-compact"
            onClick={handleDownload}
            disabled={!safeImage}
          >
            <Download size={14} aria-hidden="true" />
            <span>Download</span>
          </button>
        </div>
      </div>
    </div>
  );
};
