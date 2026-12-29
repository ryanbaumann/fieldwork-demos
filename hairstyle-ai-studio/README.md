# Hairstyle AI Studio

Preview hairstyles on your own photos before visiting the salon. Upload a front portrait, pick or write a style, and refine private on-device looks.

The public source lives in [ryanbaumann/fieldwork-demos](https://github.com/ryanbaumann/fieldwork-demos/tree/main/hairstyle-ai-studio).

## Architecture

- This package contains the standalone React, Vite, Tailwind, IndexedDB history, refinement, and salon-brief frontend.
- All Gemini calls go through same-origin `/api/hairstyle-ai-studio/*` endpoints so server-side credentials stay off the client.
- Visitors can connect a personal Gemini API key at any time. The browser keeps a personal key in React memory only and sends it in the transient `X-Gemini-API-Key` header.
- Analytics events include enumerated funnel states only and exclude keys, photos, prompts, URLs, filenames, and raw errors.

## Models

| Task | Model |
| :--- | :--- |
| Opt-in style recommendation (`/analyze`) | `gemini-helium` (`LOW` thinking, structured JSON, zero `temperature`) |
| Fast image generation and refinement (`generationMode: 'fast'`) | `gemini-nano-banana-3` (`1K`, `minimal` thinking) |
| Studio image generation and refinement (`generationMode: 'studio'`, BYOK) | `gemini-nano-banana-3` (`2K`, `medium` thinking) |

The client derives look titles locally so each makeover uses one image model call.

## Standalone Local Development

Install dependencies and start the Vite dev server (bound to `127.0.0.1:3000`):

```bash
npm ci --ignore-scripts
npm run dev
```

Vite proxies `/api/*` to `PROXY_TARGET` (default `http://localhost:8080`). Point `PROXY_TARGET` at any backend server that implements the `/api/hairstyle-ai-studio/*` JSON contract below:

```bash
PROXY_TARGET=http://127.0.0.1:8080 npm run dev
```

## Backend API Contract (`/api/hairstyle-ai-studio/*`)

Send `Content-Type: application/json` on `POST` requests. When a visitor connects a personal key, the frontend also sends `X-Gemini-API-Key: <key>`.

| Method & Path | Request JSON | Success Response JSON (`200`) |
| :--- | :--- | :--- |
| `GET /api/hairstyle-ai-studio/quota` | None | `{ "enabled": boolean, "limit": number, "remaining": number, "resetAt": string }` |
| `POST /api/hairstyle-ai-studio/validate-key` | `{}` | `{ "valid": true }` |
| `POST /api/hairstyle-ai-studio/analyze` | `{ "base64Image": "data:image/...;base64,...", "availableStyles": [{ "id", "label", "description", "category" }] }` | `{ "recommendedStyleId": string \| null }` |
| `POST /api/hairstyle-ai-studio/generate` | `{ "images": { "front": string \| null, "side": string \| null, "back": string \| null }, "styleDescription": string, "styleReferenceImage": string \| null, "styleReferenceUrl": string \| null, "generationMode": "fast" \| "studio", "outputLayout": "single" \| "salon-sheet" \| "before-after" }` | `{ "image": "data:image/(png\|jpeg\|webp\|gif);base64,..." }` |
| `POST /api/hairstyle-ai-studio/refine` | `{ "currentImage": "data:image/...;base64,...", "refinementInstruction": string, "styleReferenceImage": string \| null, "styleReferenceUrl": string \| null, "generationMode": "fast" \| "studio", "outputLayout": "single" \| "salon-sheet" \| "before-after" }` | `{ "image": "data:image/(png\|jpeg\|webp\|gif);base64,..." }` |

Error responses return JSON `{ "error": string, "code": string }` with standard HTTP status codes (`400`, `401`, `429`, `502`, `503`, `504`). The frontend accepts only base64 raster image data URLs (`png`, `jpeg`, `webp`, `gif`) from `/generate` and `/refine`.

## Verification

Run typechecks, unit tests, and the production build:

```bash
npm run typecheck
npm test
npm run build
```

## Privacy

The app sends photos to the configured `/api/hairstyle-ai-studio/*` backend only when a visitor triggers a recommendation, generation, or refinement. The browser stores generated looks locally in IndexedDB, and visitors can delete items at any time.

## License

MIT. See [LICENSE](LICENSE).
