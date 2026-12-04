# LOST SIGNAL — Production deployment

LOST SIGNAL is a **single Node.js process** that serves the built client, the Colyseus matchmaking routes and the room WebSocket from one origin. It cannot run on static-only or serverless platforms that do not support persistent Node processes and WebSocket upgrades (this includes Freebuff Sites / Cloudflare Workers). Use a Node host with WebSocket support.

## Option A — Render (recommended, free tier available)

1. Push this repository to GitHub (or connect the local folder via Render's Git import).
2. In the Render dashboard: **New → Blueprint** and select `render.yaml` from the repo root. Render will create the web service with the correct build/start commands and health check.
3. Alternatively, **New → Web Service**, runtime **Node**, and set:
   - Build command: `npm ci && npm run build`
   - Start command: `npm start`
   - Health check path: `/health`
4. Render injects `PORT` automatically. The server reads `process.env.PORT`, so no manual port configuration is required. `HOST` defaults to `0.0.0.0`.
5. After the first deploy succeeds, open the Render URL (e.g. `https://lost-signal.onrender.com`). The client is served from the same origin, so no `VITE_SERVER_URL` is needed and there is no CORS/proxy to configure.
6. Free tier instances sleep after 15 minutes of inactivity; the first request after sleep takes ~30 s to wake. Upgrade to a paid instance for always-on multiplayer.

### Environment variables (Render)

| Key | Value | Notes |
| --- | --- | --- |
| `NODE_ENV` | `production` | |
| `HOST` | `0.0.0.0` | |
| `CLIENT_DIST` | `client/dist` | default; only override if you move the build output |
| `PORT` | (provided by Render) | do not set manually |

`VITE_SERVER_URL` is **not** set for same-origin deployments. Set it only if you host the client on a different origin from the game server.

## Option B — Docker (any container host)

```bash
docker build -t lost-signal .
docker run -p 8080:2567 -e PORT=2567 lost-signal
```

Open `http://localhost:8080`. The image builds the shared types, typechecks, bundles the client, and runs `npm start`. Expose the container port that matches `PORT`.

## Option C — Any Node host (VPS, Fly.io, Railway, Heroku, DigitalOcean App Platform)

```bash
npm ci
npm run build
PORT=8080 HOST=0.0.0.0 npm start
```

Put the process behind a reverse proxy (nginx, Caddy, Cloudflare) that forwards **HTTP and WebSocket upgrades** to the same port. The server handles `/health`, `/api/config`, `/matchmake/*`, the room WebSocket and static files.

## Verifying a deployment

- `GET /health` → `{"ok":true,"game":"LOST SIGNAL",...}`
- `GET /api/config` → `{"room":"sector09","maxPlayers":4,"version":"1.0.0"}`
- Open the root URL in a browser: the menu loads, no login required.
- Create a private room, share the code from a second device/browser, join, ready up, start.

## Notes

- Rooms are in-memory: restarting the process ends active runs.
- For more than one process, Colyseus needs a shared presence/driver (e.g. Redis) — this project ships single-process by default.
- HTTPS is provided by the host (Render/Fly/Cloudflare). The service worker and PWA install require HTTPS (or localhost).
- No secrets are required: there is no account system and no database. Do not put `VITE_SERVER_URL` or any key in frontend code.