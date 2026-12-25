# InsightAgent

AI-powered business data analysis agent (API-first, Node.js + TypeScript + Express).

## Current Status

- **Phase 1 — Backend Project Foundation:** Implemented (Express app, Zod-validated env config, structured Pino logging, request ID middleware, centralized error handling, `GET /health`, graceful shutdown, and automated tests).
- **Seed Generator:** Available under `seed-generator/` for populating the `ecommerce` schema.

## Prerequisites

- Node.js `>=20.0.0`
- PostgreSQL (for the seed generator and upcoming database phases)

## Setup

1. Install dependencies:
   ```bash
   npm install
   ```
2. Copy `.env.example` to `.env` and fill in values as needed:
   ```bash
   cp .env.example .env
   ```

## Scripts

- `npm run dev` — Start the API server in watch mode with `tsx`.
- `npm run build` — Compile TypeScript to `dist/`.
- `npm start` — Run the compiled server from `dist/src/server.js`.
- `npm run typecheck` — Type-check without emitting files.
- `npm test` — Run all Vitest tests once.
- `npm run test:watch` — Run Vitest in watch mode.

## Health Check

```bash
curl http://localhost:3000/health
```

Returns `{ "status": "ok", "timestamp": "...", "uptimeSeconds": 0 }` along with an `x-request-id` response header.
