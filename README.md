# Fieldwork Labs — Public Demos

Standalone source code for the six public Labs demos hosted on [ryanbaumann.dev](https://ryanbaumann.dev).

> **Read-only mirror:** This repository is automatically synced from a private source repository. Please open an issue or discussion for feedback rather than submitting direct pull requests (see [CONTRIBUTING.md](CONTRIBUTING.md)).

## Demos

| Demo | Live App | Description |
| :--- | :--- | :--- |
| [`real-world-reasoning-agent`](real-world-reasoning-agent/) | [ryanbaumann.dev/real-world-reasoning-agent/](https://ryanbaumann.dev/real-world-reasoning-agent/) | Atlas: interactive map agent for spatial reasoning, live routes, and shared Google Maps Lists. |
| [`infographic-agent`](infographic-agent/) | [ryanbaumann.dev/infographic-agent/](https://ryanbaumann.dev/infographic-agent/) | Live studio that turns source text into researched infographic PNGs using Gemini. |
| [`hairstyle-ai-studio`](hairstyle-ai-studio/) | [ryanbaumann.dev/hairstyle-ai-studio/](https://ryanbaumann.dev/hairstyle-ai-studio/) | Try on hairstyles with Gemini before committing at the salon. |
| [`strava-explorer`](strava-explorer/) | [ryanbaumann.dev/strava-explorer/](https://ryanbaumann.dev/strava-explorer/) | Fly Strava routes in Photorealistic 3D with follow-camera animation, elevation profile, and ride photos. |
| [`aqi-map`](aqi-map/) | [ryanbaumann.dev/aqi-map/](https://ryanbaumann.dev/aqi-map/) | Location-first air-quality map with live US AQI, particle pollution, and health guidance. |
| [`isochrones`](isochrones/) | [ryanbaumann.dev/isochrones/](https://ryanbaumann.dev/isochrones/) | Set two starting points and find places inside both travel-time areas. |

## Standalone Quickstart

Requires Node.js 22+. Each demo is a self-contained Vite package (with shared client analytics in [`shared/analytics.mjs`](shared/analytics.mjs)):

```bash
cd <demo>
npm ci --ignore-scripts
npm run dev
```

Check each demo's `README.md` for required environment variables (such as a browser-restricted Google Maps Platform API key).

### Backend Proxy Contracts (`hairstyle-ai-studio` and `infographic-agent`)

In local development, `hairstyle-ai-studio` and `infographic-agent` proxy `/api/*` requests through Vite to `PROXY_TARGET` (default `http://localhost:8080`):

```bash
PROXY_TARGET=http://127.0.0.1:8080 npm run dev
```

Point `PROXY_TARGET` at any backend server that implements the demo's `/api/hairstyle-ai-studio/*` or `/api/infographic-agent/*` JSON contract documented in that demo's `README.md`. Both demos also support connecting a personal Gemini API key in tab memory without a hosted allowance backend.

## License

MIT — see [LICENSE](LICENSE).
