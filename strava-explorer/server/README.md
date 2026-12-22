# Strava OAuth broker

This directory contains the standalone Node.js HTTP service that acts as the production OAuth token broker and photo proxy.

## Purpose

The static Vite frontend must not publish the Strava client secret in a browser-exposed `VITE_` variable. This broker keeps `STRAVA_CLIENT_SECRET` in your hosting provider's secret store and exposes only the minimal endpoints needed by the browser:

- `POST /api/strava/token` with `{ "code": "..." }` exchanges a Strava authorization code for Strava's token payload.
- `POST /api/strava/refresh` with `{ "refresh_token": "..." }` refreshes a Strava access token.
- `POST /api/strava/deauthorize` with `{ "access_token": "..." }` revokes the current Strava token during logout.
- `GET /api/photo-proxy?url=...` fetches Strava's CloudFront-hosted activity photos with CORS headers so Google Maps 3D can use them as custom marker images.
- `GET /healthz` returns `{ "ok": true }` for health checks.

The broker intentionally does not proxy Strava activity APIs or store activity data. The frontend still calls Strava activity endpoints directly with the current athlete's bearer token.

## Runtime environment

Required runtime variables:

```dotenv
STRAVA_CLIENT_ID=YOUR_STRAVA_CLIENT_ID
STRAVA_CLIENT_SECRET=YOUR_STRAVA_CLIENT_SECRET
ALLOWED_ORIGIN=https://your-app.example.com
```

Optional overrides:

```dotenv
STRAVA_TOKEN_URL=https://www.strava.com/oauth/token
STRAVA_DEAUTHORIZE_URL=https://www.strava.com/oauth/deauthorize
PORT=8080
MAX_PHOTO_PROXY_BYTES=8388608
```

Store `STRAVA_CLIENT_SECRET` in your hosting provider's secret manager and inject it at runtime rather than baking it into container images or source files. Set `ALLOWED_ORIGIN` to the exact origin serving the frontend (the broker fails closed when `ALLOWED_ORIGIN` is unset or set to `*`).

## Local smoke check

```bash
PORT=19080 \
STRAVA_CLIENT_ID=dummy \
STRAVA_CLIENT_SECRET=dummy \
node server.js
```

Then open `http://127.0.0.1:19080/healthz`.
