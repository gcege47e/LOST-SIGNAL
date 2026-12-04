# Android build with Capacitor

`client/capacitor.config.json` packages the built client as an Android WebView app. Touch controls are already implemented and enable automatically on touch devices. **No Android SDK is available in this workspace**, so no APK was built here; the configuration and steps below are the supported path.

## Prerequisites

- Node 20+ and project dependencies
- Android Studio with an SDK (API 34 recommended) and a JDK 17+
- A reachable game server over HTTPS (or plain HTTP for local device testing)

## 1. Build the client against your server

The packaged app cannot reach `localhost:2567` on your development machine. Build with the public address of the game server:

```bash
VITE_SERVER_URL=https://your-game-server.example npm run build
```

`client/dist` is the `webDir` in `client/capacitor.config.json`.

## 2. Add Capacitor

```bash
npm i -D @capacitor/cli @capacitor/core @capacitor/android
cd client
npx cap add android
npx cap sync android
```

Capacitor writes `client/android/`. Keep it out of version control unless you intend to maintain native changes.

## 3. Run on a device

```bash
cd client
npx cap open android     # Android Studio, then Run
```

Or with a connected device:

```bash
npx cap run android
```

For quick checks you can set `server.url` in `capacitor.config.json` to a LAN URL and use `npx cap sync`, but ship a real build that points at your production server.

## 4. Touch controls

The client detects `ontouchstart` / `maxTouchPoints` and shows:

- a left virtual joystick for movement
- drag-look on the right half of the screen
- sprint, jump, use, drop, throw, flare and pause buttons
- the keypad, breaker panel and terminal as tappable overlays

The layout is designed for landscape. Set `android:screenOrientation="sensorLandscape"` in `client/android/app/src/main/AndroidManifest.xml` if you want to lock it.

## Notes and limits

- `androidScheme: "https"` gives the WebView a secure origin so WebGL, pointer events and storage behave consistently.
- The game needs a network connection; there is no offline mode.
- The service worker is only useful in a browser, not inside the packaged WebView.
- Haptics and native fullscreen are not wired up.
- The touch layout, performance and creature balance have **not** been tested on a physical phone in this environment — do a device pass before shipping.
