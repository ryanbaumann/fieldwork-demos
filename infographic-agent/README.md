# Infographic Agent

Three-stage Gemini infographic studio that plans a visual-first layout, renders with Nano Banana 3, and self-reviews before showing the final infographic (requesting up to 2 targeted fixes when needed).

The public source lives in [ryanbaumann/fieldwork-demos](https://github.com/ryanbaumann/fieldwork-demos/tree/main/infographic-agent).

## Architecture

- This package contains the standalone React, Vite, and TypeScript frontend.
- All Gemini requests go through same-origin `/api/infographic-agent/*` routes so server-side credentials never enter the browser bundle.
- Visitors can optionally supply a personal Gemini API key in React tab memory; the client sends it in the transient `x-gemini-api-key` header.
- Rendered results accept only base64 raster image data URLs (`png`, `jpeg`, `webp`, `gif`) or credential-free `https://` image URLs.

## Standalone Local Development

Install dependencies and start the Vite dev server (bound to `127.0.0.1:3004`):

```bash
npm ci --ignore-scripts
npm run dev
```

Vite proxies `/api/*` to `PROXY_TARGET` (default `http://localhost:8080`). Point `PROXY_TARGET` at any backend server that implements the `/api/infographic-agent/*` JSON contract below:

```bash
PROXY_TARGET=http://127.0.0.1:8080 npm run dev
```

## Backend API Contract (`/api/infographic-agent/*`)

Send `Content-Type: application/json` on all requests. Include `x-gemini-api-key: <key>` when forwarding a personal Gemini API key.

| Method & Path | Request JSON | Success Response JSON (`200`) |
| :--- | :--- | :--- |
| `POST /api/infographic-agent/validate-key` | `{}` (requires `x-gemini-api-key` header) | `{ "valid": true }` |
| `POST /api/infographic-agent/prepare` | `{ "topic": string, "mode": VisualMode, "aspect": AspectRatio, "instructions"?: string }` | `{ "analysis": { "title"?: string, "subtitle"?: string, "sectionsCount"?: number, "dataPointsCount"?: number, "brandColors"?: string[], "sourceAttribution"?: string }, "prompt": string, "mode": VisualMode, "aspect": AspectRatio }` |
| `POST /api/infographic-agent/render` | `{ "prompt": string, "mode": VisualMode, "aspect": AspectRatio, "quality": "fast" \| "studio", "model": ImageModelOption, "imageModel": ImageModelOption, "previousImageBase64"?: string, "editInstruction"?: string }` | `{ "image": "data:image/(png\|jpeg\|webp\|gif);base64,...", "mimeType": string, "model": string, "quality": "fast" \| "studio", "resolution": "1K" \| "2K", "aspect": AspectRatio, "mode": VisualMode }` |
| `POST /api/infographic-agent/review` | `{ "imageBase64": string, "prompt": string, "analysis"?: InfographicAnalysis, "allTextStrings"?: string[], "mode": VisualMode, "aspect": AspectRatio, "iteration": 1 \| 2 }` | `{ "approved": boolean, "score": number, "summary": string, "issues": string[], "revisionInstruction": string, "iteration": number, "model": string }` |

Supported values:
- **`VisualMode`**: `'data-story' | 'executive-summary' | 'technical-deep-dive' | 'classroom' | 'quick-slide' | 'brandkit' | 'blog-post' | 'portfolio-showcase' | 'custom'`
- **`AspectRatio`**: `'1:1' | '9:16' | '16:9' | '3:4' | '4:3' | '1:4' | '3:2' | '21:9'`
- **`ImageQualityOption`**: `'fast'` (`gemini-nano-banana-3` at `1K` + `minimal` thinking) | `'studio'` (`gemini-nano-banana-3` at `2K` + `medium` thinking, BYOK)
- **`ImageModelOption`**: `'gemini-nano-banana-3'`

Error responses return JSON `{ "error": string, "code"?: string, "details"?: string }` with HTTP status codes (`400`, `401`, `429`, `502`, `503`, `504`).

## Verification

Run typechecks, unit tests, and the production build:

```bash
npm run typecheck
npm test
npm run build
```
