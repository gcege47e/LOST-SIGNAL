# Desktop build with Tauri 2

The Tauri scaffold in `src-tauri/` wraps the built client in a native window for Windows, macOS and Linux. It is **configuration only** — no binary was produced in this workspace because Rust and the platform toolchains are not installed here.

## Prerequisites

- Node 20+ and the project dependencies (`npm install`)
- Rust stable (`rustup`) with the target for your OS
- Windows: WebView2 runtime (preinstalled on Windows 11) and the MSVC build tools
- macOS: Xcode command line tools
- Linux: `libwebkit2gtk-4.1-dev`, `build-essential`, `libssl-dev`, `libayatana-appindicator3-dev`

## 1. Build the web client for the server it will talk to

A desktop build cannot use `localhost:3000` from the Vite dev server. Point the client at a reachable game server at build time:

```bash
VITE_SERVER_URL=https://your-game-server.example npm run build
```

The result is written to `client/dist`. The Tauri config uses that folder as `frontendDist`.

> If the URL is HTTPS, the server needs a valid certificate: a desktop webview will not accept a self-signed certificate without extra configuration.

## 2. Install the Tauri CLI

```bash
npm i -D @tauri-apps/cli
```

## 3. Generate the icon set

Tauri needs PNG/ICO/ICNS icons. The source SVG is already in the project:

```bash
npx tauri icon client/public/icon.svg
```

This writes `src-tauri/icons/*`, which the bundler picks up automatically.

## 4. Run or build

```bash
npx tauri dev     # dev window against http://localhost:3000 (starts Vite via beforeDevCommand)
npx tauri build   # release bundles in src-tauri/target/release/bundle
```

Windows installers (`.msi` / `.exe`), macOS `.dmg` and Linux `.deb`/`.AppImage` are produced by the standard Tauri bundler. Code signing is not configured; add your certificates before distributing.

## Notes and limits

- `beforeDevCommand` runs `npm run dev`, which starts **both** the game server and Vite. The desktop window loads the Vite URL, and the built app loads `client/dist`.
- The game server is a separate Node process. A packaged desktop build does not embed it; host it anywhere the players can reach, or bundle a bundled-sidecar setup yourself (not included).
- Fullscreen can be enabled by changing `fullscreen` to `true` in `src-tauri/tauri.conf.json` or by pressing `F11` in the webview.
- Pointer lock, WebGL and Web Audio all work in WebView2/WKWebView. On Linux, WebKitGTK performance varies by driver; use the LOW quality preset on weak GPUs.
- No Tauri binary was built or tested in this environment — treat the scaffold as a verified configuration, not a tested installer.
