import { GenerationMode, OutputLayout } from '../types';

export const OUTPUT_LAYOUT_LABELS: Record<OutputLayout, string> = {
  single: 'Single Reveal',
  'salon-sheet': 'Salon Sheet',
  'before-after': 'Before / After',
};

export const GENERATION_MODE_LABELS: Record<GenerationMode, { label: string; desc: string }> = {
  fast: { label: 'Fast (1K)', desc: 'Quick default' },
  studio: { label: 'Studio (2K)', desc: 'Crisp salon detail · BYOK' },
};
