import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { Video } from './Video';
import type { SurfaceState } from '../store';
import type { ComponentNode } from '../protocol';

function makeSurface(): SurfaceState {
  return {
    id: 's1',
    catalogId: 'atlas://maps-agentic-ui-catalog',
    scenario: 'cinema',
    components: {},
    dataModel: {},
    rootId: 'root',
    rev: 1,
  };
}

describe('Video poster URL gating', () => {
  it('renders poster when allowed by isAllowedImageUrl', () => {
    const node: ComponentNode = {
      id: 'v1',
      component: 'Video',
      url: 'https://example.com/clip.mp4',
      poster: 'data:image/png;base64,iVBORw0KGgo=',
    };
    const html = renderToStaticMarkup(<Video node={node} surface={makeSurface()} />);
    expect(html).toContain('poster="data:image/png;base64,iVBORw0KGgo="');
  });

  it('omits unsafe poster URLs (svg data URLs, javascript:, traversal)', () => {
    for (const badPoster of [
      'data:image/svg+xml;base64,PHN2Zz4=',
      'javascript:alert(1)',
      '/api/real-world-reasoning-agent/gmp/../../writer/',
      '/writer/secret.png',
    ]) {
      const node: ComponentNode = {
        id: 'v1',
        component: 'Video',
        url: 'https://example.com/clip.mp4',
        poster: badPoster,
      };
      const html = renderToStaticMarkup(<Video node={node} surface={makeSurface()} />);
      expect(html).toContain('<video');
      expect(html).not.toContain('poster=');
    }
  });
});
