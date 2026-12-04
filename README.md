# LOST SIGNAL — Sector 09

**Four explorers. One signal. Nobody leaves alone.**

LOST SIGNAL is an original cooperative first-person horror-comedy escape game for **2–4 players**. You are a disposable research crew sent into a decommissioned underground facility to restart its generator, read the extraction code and get everyone out before the things in the dark find you.

Built from scratch with **Babylon.js + TypeScript** on the client and **Node.js + Colyseus + Rapier** on the server. Every model, texture, sound and logo is generated procedurally or drawn for this project — no third-party game assets.

![Main menu](docs/screenshots/menu.png)
![Lobby](docs/screenshots/lobby.png)

---

## Contents

- [What you get](#what-you-get)
- [Quick start](#quick-start)
- [How to play](#how-to-play)
- [Controls](#controls)
- [Mission walkthrough](#mission-walkthrough)
- [The creatures](#the-creatures)
- [Architecture](#architecture)
- [Project layout](#project-layout)
- [Configuration](#configuration)
- [Testing](#testing)
- [Deployment](#deployment)
- [Desktop build (Tauri)](#desktop-build-tauri)
- [Android build (Capacitor)](#android-build-capacitor)
- [PWA](#pwa)
- [Performance and quality](#performance-and-quality)
- [Known limitations](#known-limitations)
- [Credits](#credits)

---

## What you get

- **Real online co-op.** Private rooms with a six-character invite code, readiness, host start, live player sync, reconnection with a 30-second grace period and server-authoritative props, doors, mission state and creatures.
- **An eight-room facility.** Main Entrance, Central Corridor, Chemistry Lab, Storage, Generator Hall, Quarantine, Control Room and the Extraction Airlock, connected by six corridors and thirteen doors with open, keycard, power and code locks.
- **A three-act mission.** Recover three generator cores (heavy — two players or solo assist), install them, flip three breakers inside a 20-second window, read the extraction code, open the blast door and evacuate together.
- **Two original creatures.** *The Watcher* patrols, investigates noise and chases; *The Scrambler* skitters, steals loose props and runs away with them. Both are driven by server-side finite state machines with A* navigation.
- **Physics props.** Rapier 3D props can be picked up, carried, thrown and used; cores must be carried with both hands.
- **Procedural audio.** Web Audio synthesised footsteps, creature calls, breaker clunks, alarms and three music modes. No sample files.
- **Full game shell.** Main menu, private-room setup, lobby, HUD, pause menu, settings, keypad, breaker panel, results screen, credits, touch controls, toasts and a controls overlay.
- **Desktop and mobile input.** Pointer-lock mouse + keyboard, plus a virtual joystick, drag-look and on-screen buttons on touch devices.
- **Four quality presets** with adaptive resolution, PWA install support and packaging notes for Windows (Tauri) and Android (Capacitor).

---

## Quick start

Requirements: **Node.js 20 or newer** (developed on Node 24) and npm 10+.

```bash
npm install
npm test          # build shared types, then run the full test suite
npm run dev       # game server on :2567, Vite client on :3000
```

Open **http://localhost:3000**. Create a private room, share the six-character code, and press **Start Expedition** (the host can start alone for testing — heavy cores get a solo assist).

### Production build

```bash
npm run build     # typecheck everything, then build the client into client/dist
npm start         # single Node process on :2567 serving the API, WebSocket and client
```

Open **http://localhost:2567**. The server serves `client/dist`, the Colyseus matchmaking routes and the room WebSocket from one origin, so there is no proxy to configure.

---

## How to play

1. **Play → Create Private Room.** Your explorer name, colour and the room code are shown in the lobby.
2. Friends choose **Join with Code** and enter the six-character code, or open the invite URL directly (`/?room=CODE`).
3. Everyone presses **Ready Up**. The host presses **Start Expedition**.
4. Work together. Staying in the dark drains your suit faster, the flashlight battery drains while it is on, and creatures can down you. A downed explorer can be revived by holding **E** next to them.

The **Main Entrance is a safe room**: the Watcher will not hunt or damage explorers there, so the team can read the controls and get ready before heading in.
5. The run ends when the whole team stands on the extraction pad, or when every explorer is down.

There is no account system: a room is identified only by its code.

---

## Controls

| Action | Desktop | Mobile |
| --- | --- | --- |
| Move | `W` `A` `S` `D` / arrow keys | Left virtual joystick |
| Look | Mouse (click the view to lock the pointer) | Drag anywhere on the right side |
| Sprint | Hold `Shift` | Sprint button |
| Jump | `Space` | Jump button |
| Interact / pick up / insert core / revive | `E` | Use button |
| Throw held prop | Left mouse button | Throw button |
| Drop held prop | `G` | Drop button |
| Flashlight boost (drains battery) | `F` | Flare button |
| Breakers | `1` `2` `3` at the panel | Panel buttons |
| Pause / release mouse | `Esc` | Pause button |
| Keypad / terminal / breaker panel | `E` at the fixture, then use the panel | Tap the fixture |

Interactable objects show a prompt with the key and the action. The crosshair highlights what you are aiming at.

---

## Mission walkthrough

### 1. Collect the cores

Three generator cores spawn in randomised spots in the Chemistry Lab, Storage and Quarantine. They are heavy: with two or more explorers online, **two players must press E on the same core at the same time**. A solo player gets a solo assist, and a solo player may install a core alone.

The Quarantine door is **keycard locked**. A keycard spawns in Storage; pick it up and use it at the door.

### 2. Restore power

Carry each core to the Generator Hall and use **E** at an empty socket (three sockets along the north wall). When all three are installed the breaker panel activates.

All three breakers must be flipped **within 20 seconds**. Miss the window and they trip — try again. `1`, `2`, `3` work at the panel, or use the on-screen buttons.

### 3. Read the code and leave

Power opens the Control Room. Use the terminal there to read the four-digit extraction code. Enter it on the keypad beside the blast door in the Extraction Airlock. The blast door opens; **every living explorer** must stand on the evac pad at the same time to complete the mission.

The HUD always shows the current objective, core progress, suit integrity, flashlight charge and the team list.

---

## The creatures

**The Watcher** — a tall, thin silhouette with a single lamp. It follows a patrol route, turns toward noise and sprinting, investigates, then chases. It hits hard but is slower than a sprinting explorer. Break line of sight to make it lose you. It never enters the Main Entrance safe room.

**The Scrambler** — a low, many-legged scavenger. It patrols the side rooms, grabs loose props and drags them away, and screeches when startled. It will not kill you, but it will absolutely steal the mug you were going to throw at the Watcher.

The game contains no graphic violence: contact drains your suit, and a downed explorer kneels until revived. Creatures are stylised low-poly silhouettes.

---

## Architecture

```
Browser (Babylon.js)                     Node.js (Colyseus + Rapier)
┌─────────────────────────┐   WebSocket  ┌──────────────────────────────┐
│ input + local prediction│ ───────────▶ │ position clamp + collision   │
│ interpolation of peers  │ ◀─────────── │ props, doors, mission, AI    │
│ scene, HUD, audio       │  snapshots   │ 20 Hz simulation, 15 Hz snap │
└─────────────────────────┘              └──────────────────────────────┘
                 ▲                                       ▲
                 └──────── @lost-signal/shared ──────────┘
                    map · collision · movement · nav · mission rules
```

- **Shared, deterministic world.** `packages/shared` owns the facility layout, the axis-aligned collision world, the same `stepPlayer` kinematic step used for prediction and validation, the A* navigation grid and the pure mission state machine. Client and server cannot disagree about geometry or rules.
- **Client prediction, server authority.** The client predicts its own movement and sends position candidates; the server clamps each packet to a plausible distance for the elapsed time, resolves it against the shared colliders and rejects out-of-bounds values. Props, doors, the mission, creature positions and damage are owned by the server only.
- **Message-only Colyseus rooms.** No schema serialisation: the server sends compact JSON snapshots (players every tick, props as deltas with periodic full resyncs), plus discrete events (sounds, toasts, mission updates).
- **Rapier 3D** simulates dynamic props on the server at a fixed timestep. Held props are kinematic and follow the holder; thrown props get an impulse.
- **Reconnection.** Colyseus `allowReconnection` keeps a seat for 30 seconds, restores the same player id, position and inventory, and pushes a full snapshot on return.
- **Anti-cheat basics.** Name/colour/code sanitising, rate limiters on input and actions, distance checks on every interaction, speed-clamped positions, server-side door/keycard/breaker/keypad validation.

### Tick rates

| Loop | Rate |
| --- | --- |
| Server simulation | 20 Hz |
| Snapshots | 15 Hz (players), props delta + full every few seconds |
| Client input | up to 20 Hz |
| Client render | requestAnimationFrame |

---

## Project layout

```
packages/shared/src
  map.ts          facility layout, walls, doors, props, fixtures, anchors
  movement.ts     collision world + kinematic character step
  nav.ts          walkability grid and A*
  mission.ts      pure mission state machine
  protocol.ts     message names, tick rates, packet types
  validation.ts   sanitisers, colour list, rate limiter
  types.ts        shared network and gameplay types
server/src
  index.ts        HTTP server, /health, /api/config, static client
  rooms/SectorRoom.ts   authoritative room: players, props, doors, mission, events
  game/physics.ts Rapier world, prop bodies, hold/release, snapshots
  game/creatures.ts     Watcher + Scrambler state machines
client/src
  main.ts         screen flow, room creation/joining, pause, results
  ui.ts           every screen, HUD, panels, touch controls
  net.ts          Colyseus connection, snapshot merging, ping, reconnect
  input.ts        keyboard, pointer lock, touch joystick/buttons
  settings.ts     persisted settings and profile
  audio.ts        procedural Web Audio engine and music
  pwa.ts          service-worker registration
  scene/          engine, materials, level, props, characters, creatures, game loop
client/public     logo, icon, favicon, manifest, service worker, menu/cover art
tests/            mission, movement, map, nav, validation, two-client server test
docs/             desktop and mobile packaging guides
```

---

## Configuration

Copy `.env.example` for reference. Nothing is required to run locally.

| Variable | Where | Default | Meaning |
| --- | --- | --- | --- |
| `PORT` | server | `2567` | HTTP + WebSocket port |
| `HOST` | server | `0.0.0.0` | Bind address |
| `CLIENT_DIST` | server | `client/dist` | Static client directory |
| `VITE_SERVER_URL` | client build | same origin | Point the built client at a different game server (required for Tauri/Capacitor builds) |
| `ALLOWED_HOST` | Vite dev only | none | Extra hostname allowed through the dev server when previewing through a proxy |

> The dev server deliberately does not use a blanket host allowlist. Set `ALLOWED_HOST` to the exact preview hostname when tunnelling Vite.

---

## Testing

```bash
npm test
```

The suite runs with Vitest and covers **36 tests in 6 files**:

| File | What it proves |
| --- | --- |
| `tests/mission.test.ts` | Core order, breaker window and trip reset, code reveal, wrong/correct code, partial evacuation rejection, victory, failure, progress |
| `tests/movement.test.ts` | Forward/strafe direction per yaw, sprint speed, wall blocking, being pushed out of geometry, jump/landing, view vectors |
| `tests/map.test.ts` | Eight rooms, unique doors, wall generation, door colliders, clear spawn, A* routes from spawn to every room, socket, breaker, terminal, keypad and evac pad |
| `tests/nav.test.ts` | Straight paths, routing around a wall, out-of-bounds clamping, blocked-cell detection |
| `tests/validation.test.ts` | Name/colour/code sanitising, malformed position rejection, reach checks, rate limiting |
| `tests/server.test.ts` | Boots a real game server, joins two Colyseus clients to the same room, asserts player sync and host, readiness, start, server-side movement and teleport clamping |

**Manually verified in the browser during development:** main menu, private-room creation with a live room code, two-player sync in the lobby, starting a run, the 3D scene rendering, first-person movement (walk, sprint, collision), mouse look, prop pickup with an authoritative server grab, interaction prompts, door prompts, the HUD, the failure/results screen, door signage legibility on the approach side, the low-quality preset and the production static build.

**Not verified end-to-end:** a complete three-core run played to extraction in a real browser. The mission rules and the room's authoritative actions are covered by unit and integration tests, but the full loop has not been played start to finish in one session. Creature balance, late-game pacing and the touch layout on a physical phone also still need human playtesting.

---

## Deployment

The production target is a **single Node.js process**:

```bash
npm ci
npm run build
PORT=8080 npm start
```

It serves:

- `GET /health` — JSON health probe
- `GET /api/config` — public client configuration
- `POST /matchmake/*` — Colyseus matchmaking
- WebSocket `/<processId>/<roomId>` — room connections
- static files from `client/dist`, with SPA fallback

Put it behind any reverse proxy that forwards **HTTP and WebSocket upgrades** to the same port. Set `VITE_SERVER_URL` at build time only if the client is hosted on a different origin from the game server.

Rooms are in-memory: restarting the process ends active runs. For more than one process, Colyseus needs a shared presence/driver (for example Redis) — this project ships single-process by default.

---

## Desktop build (Tauri)

A ready-to-fill Tauri 2 scaffold lives in `src-tauri/`. Full instructions: **[docs/desktop-tauri.md](docs/desktop-tauri.md)**.

Short version:

```bash
npm run build
npm i -D @tauri-apps/cli
npx tauri icon client/public/icon.svg
npx tauri build
```

The packaged app must talk to a reachable game server, so build the client with `VITE_SERVER_URL=https://your-server.example`. Rust and the platform toolchains are not installed in this workspace, so **the desktop binary was not built here**.

---

## Android build (Capacitor)

`client/capacitor.config.json` is included. Full instructions: **[docs/mobile-capacitor.md](docs/mobile-capacitor.md)**.

```bash
npm i -D @capacitor/cli @capacitor/core @capacitor/android
VITE_SERVER_URL=https://your-server.example npm run build
npx cap add android
npx cap sync android
npx cap open android
```

Touch controls are built in and enable themselves on touch devices. No Android SDK is available in this workspace, so **the APK was not built here**.

---

## PWA

`client/public/manifest.webmanifest` and `client/public/sw.js` make the built client installable. The service worker caches the shell and static art, never the WebSocket or API. Installation is available from a production build over HTTPS (or localhost).

---

## Performance and quality

Settings offer **LOW / MEDIUM / HIGH / ULTRA**:

| Preset | Resolution scale | Shadows | Glow | Notes |
| --- | --- | --- | --- | --- |
| LOW | 0.6 | no | no | Best for integrated GPUs and phones |
| MEDIUM | 0.8 | no | no | Default |
| HIGH | 1.0 | 512 map | yes | Discrete GPU |
| ULTRA | 1.0 | 1024 map | yes | Discrete GPU |

The renderer also lowers resolution automatically when frame time stays high, and only the four nearest room lights are enabled per frame so the flashlight always fits in the material light budget. The game is playable on a software WebGL renderer at LOW; HIGH/ULTRA are intended for real GPUs.

---

## Known limitations

- **No hosted instance is included.** The repository ships a production build, a `Dockerfile`, a `render.yaml` blueprint and step-by-step instructions in `docs/deployment.md`. Run the Node process yourself, or deploy to any Node host with WebSocket support (Render, Fly.io, Railway, a VPS). See `docs/deployment.md`.
- **Desktop and Android packages are scaffolded, not built.** This environment has no Rust or Android SDK. Configuration and step-by-step docs are provided; binary output is not.
- **The full mission was not played end-to-end in a browser.** Unit tests cover every mission rule and a two-client integration test covers joining, readiness, start and authoritative movement. The remaining risk is pacing, not rules.
- **No voice or text chat.** The game uses pings, prompts, HUD state and proximity audio cues only.
- **Private rooms only.** There is no public server browser or matchmaking queue.
- **Single server process.** Rooms live in memory and are lost on restart; scaling out needs a Colyseus presence driver.
- **Creature balance is a first pass.** The Watcher can corner a lone explorer quickly; no difficulty setting exists yet.
- **No localisation.** The UI is English-only.

---

## Credits

Design, code, level layout, Low-poly geometry, procedural textures, Web Audio sound design, logo, icon and key art were created for this project. Built with [Babylon.js](https://www.babylonjs.com/), [Colyseus](https://colyseus.io/), [Rapier](https://rapier.rs/), [Vite](https://vitejs.dev/) and TypeScript.

*LOST SIGNAL is a work of fiction. Sector 09 does not exist. Please do not lick the generator cores.*
