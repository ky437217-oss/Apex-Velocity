# Apex Velocity

A browser-based 3D racing game built with React, Three.js, Vite, Express, and WebSockets.

## Current features

- 3D racing scene with local vehicle physics and AI opponents
- Garage with three chassis classes, paint finishes, liveries, rims, underglow, and upgrades
- Two tracks: Solaris GP and Neon Harbor
- Solo races, multiplayer rooms, countdowns, race telemetry, and room chat
- Driver profile saved in browser local storage
- Lap-time leaderboard served by the Express API

## Requirements

- Node.js 22.12+ (Node 22 LTS recommended)
- npm

## Run locally

```bash
npm install
npm run dev
```

Open http://localhost:3000.

The development server runs Express and mounts the Vite dev middleware. The WebSocket endpoint is available at `/ws`.

## Production build

```bash
npm install
npm run build
npm start
```

The production server serves the generated `dist/` directory and exposes `GET /api/health`, `GET /api/rooms`, and leaderboard endpoints.

## Deploying

This project needs a long-running Node server because multiplayer uses WebSockets. Deploy it as a Node web service (not a static-only site). A Render Blueprint is included in `render.yaml`.

- Build: `npm install && npm run build`
- Start: `npm start`
- Health check: `/api/health`

### Important persistence note

The current leaderboard is stored in `.data/leaderboard.json` on the server filesystem. On hosts with ephemeral filesystems, leaderboard changes can be lost when the service restarts or is redeployed. Use a persistent disk or move leaderboard storage to a managed database before relying on permanent records. Multiplayer rooms are intentionally in-memory and disappear when the server restarts.

## Configuration

Copy `.env.example` to `.env` for local environment configuration. The current racing and multiplayer implementation does not require a Gemini API key; do not add real secrets to Git.

## Known scope / verification

This repository currently has no automated test suite or CI workflow. Run `npm run lint` and `npm run build` before release. A successful build does not replace browser testing of WebGL, keyboard/touch controls, and two-client multiplayer behavior.
