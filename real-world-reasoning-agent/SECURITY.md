# Security

Please do not open public issues for vulnerabilities or exposed credentials. Use [private vulnerability reporting](https://github.com/ryanbaumann/fieldwork-demos/security/advisories/new) to reach the maintainer.

Atlas expects only the restricted browser Maps key to reach client code.
Keep `GMP_SERVER_API_KEY`, optional `GMP_MCP_KEY`, and `GEMINI_API_KEY`
server-side in your hosting provider's secret store or runtime environment.

The optional in-app Gemini BYOK flow is explicitly tab-scoped: the raw key is held only in module memory, never local/session storage, URLs, app state, transcripts, telemetry, or logs. It is sent to the same-origin `/ai` proxy in `X-Atlas-Gemini-Key`; the proxy removes that private header and replaces it with the standard Gemini auth header only after pinning and allowlisting the upstream request. Because same-origin JavaScript can access any in-memory credential, users should connect personal keys only on deployments they trust and disconnect or reload when finished.

The standalone server (`server/index.mjs`) binds to `127.0.0.1` by default, enforces model and path allowlists, validates photo redirects against `*.googleusercontent.com`, and applies per-IP and daily spend limits.
