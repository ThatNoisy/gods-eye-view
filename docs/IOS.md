# God's Eye View on iOS

This document records the compatibility review, the architecture chosen for the
iOS app, and the exact build, signing and install steps. The browser version is
unchanged: `npm run dev` still serves the same Vue/Cesium application.

## What the iOS project is

`ios/App/App.xcodeproj` is a Capacitor 8.7.1 Swift application targeting iOS 15
and later, with an iPhone/iPad asset catalogue, a dark launch screen, microphone
and location usage descriptions, and a privacy manifest. It is built from the
existing `src/` application; no feature is reimplemented in Swift.

By default the build bundles `dist` inside the app. **No local server is needed
to install or launch it.** The globe and the app's bundled datasets ship in the
IPA. Live feeds are not static assets: aircraft, ships, satellites, weather,
cameras, news and voice are fetched from the network at runtime, and many of
them are brokered by the repository's server. A build can optionally point at a
running God's Eye View server to enable those layers.

The Xcode target uses Swift Package Manager, not CocoaPods. `ios/App/CapApp-SPM`
pins `capacitor-swift-pm` at the same 8.7.1 version as the npm packages.

## Architecture

```
iPhone 14 Pro / iPad
        │
        ▼
Capacitor WKWebView (native shell, status bar, safe areas, Safari hand-off)
        │  loads bundled dist by default
        ├──────────────► bundled app: Vue 3 + Vite + CesiumJS
        │                   bundled datasets and static layers
        │
        └── optional GEV_IOS_SERVER_URL ──► God's Eye View server
                                              /api provider proxies
                                              private keys in server .env
```

The default build has no server dependency: Capacitor serves the built Vue/
Cesium page from inside the app. The globe, bundled datasets and any provider
that the page can reach directly work as normal. Live feeds that need a
server-side proxy report their source unavailable until a server is configured.

Some builds set `GEV_IOS_SERVER_URL` instead. The WebView then loads the real
application from that running God's Eye View server. Every API request in the
app is relative (`/api/flights`, `/api/realtime/token`, `/api/weather/tile`, …),
so loading the page and its APIs from one server keeps them same-origin. That is
required by the server's same-site gate (`src/localRequestGate.mjs` and
`server/providers/common/same-site.js`) and means no CORS relaxation was needed.
It also keeps private provider keys on the server, exactly as in the browser
deployment.

There is no Node runtime inside an iOS app, so the server cannot be embedded.
Live provider data also cannot be “downloaded once”: it is time-sensitive, and
many providers require keys or refuse browser cross-origin requests. The app
therefore downloads its code and bundled datasets, not the live feeds.

## Compatibility review

The findings below were checked against the repository, not assumed from a
generic Capacitor template.

| Area | Finding | Where |
| --- | --- | --- |
| Build stack | Vue 3.5, Vite 8, Cesium 1.124+, Pinia 2, Node 24. `package.json` engines require Node `>=24.14 <25`. | `package.json` |
| iOS target | Capacitor 8.7.1 supports iOS 15+, Xcode 26. The project deploys to iOS 15.0 and runs on iPhone 14 Pro (iOS 16+). | `ios/App/App.xcodeproj` |
| WebGL | Cesium uses WebGL2. The project already works around Apple's Metal/ANGLE shader-link failure by keeping Cesium's per-vertex model atmosphere out of the pipeline on affected iOS/iPadOS devices. | `docs/CURRENT-STATE.md` “Model atmosphere on Apple Metal” |
| Memory | Touch-only and low-memory devices already receive a 160 MiB Google 3D tile cache, geometry workers capped at two, and tile-tree pruning. | `src/render/cesium/google3d.js`, `src/render/cesium/internals.js`, `docs/CURRENT-STATE.md` |
| Touch | The phone shell uses the existing mobile layout at ≤720 px, with 44 px targets, native multitouch, and the command dock above the tab bar. | `src/ui/mobileShell.js`, `src/ui/styles/mobile-shell.css` |
| Orientation | The iPhone supports portrait and both landscape orientations; iPad supports all four. The existing responsive layout reflows on rotation. | `Info.plist`, `src/ui/styles/responsive.css` |
| Safe areas | `viewport-fit=cover` is now set. The phone shell, tab bar, dock, credits and title actions use `env(safe-area-inset-*)`; the status bar draws light content over the dark scene. | `index.html`, `foundation.css`, `mobile-shell.css` |
| Microphone | Voice control uses `getUserMedia`. Capacitor's WKWebView grants media capture to the app's own origin; the app still needs the system microphone prompt. | `src/voice/*`, `Info.plist` |
| Location | The SDR receiver asks for a one-shot location with `navigator.geolocation`. The iOS prompt is declared with a usage description. | `src/sdr/controller.js`, `Info.plist` |
| Files | GeoJSON/KML/KMZ/GPX import uses hidden `<input type="file">`; scene and imagery exports use anchor downloads. WKWebView supports both without photo-library access. | `src/data/geoFileImport.js`, `src/scenes/sharing.js` |
| External media | YouTube, Facebook and X players load in frames; links leave the app through the system browser because no external host is added to `allowNavigation`. | `index.html`, `build/vite.js`, Capacitor navigation handler |
| Networking | The default bundled app needs no server; live layers need the network. If an optional server URL is used, HTTPS is required for distribution. ATS allows local networking only; arbitrary loads are off. HTTP is accepted for the simulator or a trusted LAN with an explicit warning. | `Info.plist`, `scripts/ios-server-url.mjs` |
| Secrets | Private provider keys are never bundled: there are no `VITE_` variants for them. Build-time public client keys (Google Maps, Cesium ion, Mapillary) are compiled into the app only if present in `.env`; restrict them. | `.env.example`, `capacitor.config.ts` |
| Status bar | The shell uses a dark background with light status-bar text and lets the page own the safe-area layout. | `Info.plist`, `capacitor.config.ts` |
| Native navigation | One full-screen WKWebView is the app; non-app URLs open in Safari, so external sources do not replace the globe. There is no separate native tab bar to drift from the app's own Layers/Context/More shell. | Capacitor `WebViewDelegationHandler` |

### Assumptions and how each was checked

1. **The bundled app needs no server to launch.** Capacitor copies `dist` into
   the IPA. Layers whose data comes from bundled files work; layers whose source
   calls a relative `/api` route report unavailable until a server is set.
2. **A live-data server must be same-origin with its page.** Verified in
   `src/localRequestGate.mjs` and the key-setup gate. A bundled page cannot call
   a remote server's cost-bearing routes cross-origin, so the optional server
   build loads the page from that server.
3. **Cesium renders in WKWebView.** The upstream project already ships the
   Apple Metal compatibility path and memory limits. A physical-device render
   check is still required because this environment has no Xcode simulator.
4. **Microphone and location permissions.** Capacitor grants media capture for
   the app origin; iOS still presents the system prompt. Usage strings are in
   `Info.plist`; device verification is required to see the prompt and audio
   route.
5. **A signed IPA needs Apple credentials.** Xcode and Codemagic can produce the
   archive, but signing requires an Apple Developer team. No signing identity is
   stored in this repository.
6. **Node versions matter.** Use Node 24.14.0 or later in the 24 line, as the
   repository requires. Capacitor 8's CLI requires Node 22+ but the app's Vite
   build uses the repository's stricter engine.

## Optional live-data server

Skip this section for the default bundled app: it installs and runs with no
local server. Use it only when you want the server-backed live layers and voice.
The server is the repository's normal Vite server. Keys belong in its `.env`
(or environment), never in the iOS project.

### On a computer on the same network

```bash
cd gods-eye-view
npm ci
npm run dev -- --host 0.0.0.0 --port 4173
```

Use the computer's LAN address in the app, for example
`http://192.168.1.20:4173`. `localhost` inside the phone means the phone, not the
computer. The simulator can use `http://127.0.0.1:4173` because it shares the
Mac's loopback interface.

HTTP is enough to check the globe across a LAN, but iOS treats a non-local HTTP
origin as an insecure context: voice capture, clipboard writes and some other
web APIs need HTTPS. For voice on a physical phone, use an HTTPS server or a
trusted tunnel/certificate; do not treat a LAN HTTP build as a production app.

The first connection from a physical iPhone or iPad triggers the iOS Local
Network prompt. Accept it. If the server is reached through a hostname, add that
hostname to `GEV_ALLOWED_HOSTS`; plain IP addresses are already accepted.

For a full keyed setup, add provider keys through the app's **POWER UP** panel
while using the local server, or put them in the server's `.env` before launch.
Do not add them to the iOS project or pass them as `VITE_*` values.

### Hosted HTTPS server

For an app you distribute, run the Docker image (or the Node server) behind
HTTPS. The certificate must cover the hostname in `GEV_IOS_SERVER_URL`:

```bash
docker compose up -d
# Reverse proxy https://globe.example.com -> 127.0.0.1:4173
```

Set `GEV_ALLOWED_HOSTS=globe.example.com` on the server. If a reverse proxy
terminates TLS, follow the repository's `README.md` and `SECURITY.md` guidance
for `GEV_TRUSTED_PROXY_IPS` and the required `Host` / `X-Forwarded-*` headers.
Keep Provider Settings disabled on a shared instance
(`GEV_KEY_SETUP_TRUSTED_PEERS=none`) so users cannot write the server's keys.

The app uses normal HTTPS, SSE and WebSocket traffic; no special native proxy is
required. Proxy buffering must not hold `/api/ghostmaps/events` open, and CCTV
HLS responses should pass through as they do for the browser.

## Build with Xcode

Prerequisites:

- macOS with Xcode 26 or later and its command-line tools selected.
- Node 24.14.0 or later.
- An Apple Developer team for a device build. A free Apple ID can run the
  simulator, but TestFlight/ad hoc distribution needs the paid program.
- No CocoaPods install is needed; the project uses Swift Package Manager.

```bash
npm ci
npm run ios:sync                         # bundled app, no server
npm run ios:open
```

For the optional server-backed build:

```bash
GEV_IOS_SERVER_URL=https://globe.example.com npm run ios:sync
```

`ios:sync` runs `npm run build`, copies `dist` into the Xcode target, refreshes
the Capacitor config, and verifies that the generated native config matches the
URL (or has none). Use `--skip-build` to reuse the current `dist`.

In Xcode:

1. Select the **App** target → **Signing & Capabilities**.
2. Choose your Team and change the bundle identifier
   `ai.godseyeview.app` to one your account owns.
3. Keep **Automatically manage signing** on unless your team uses manual
   profiles.
4. Select the **App** scheme and a connected iPhone 14 Pro or iPad.
5. Build and run (`⌘R`). On a physical device, enable Developer Mode and trust
   the developer certificate when iOS asks.
6. For an installable archive, choose **Product → Archive**, then distribute
   through the Organizer (TestFlight/App Store or Ad Hoc).

The project version is `0.4.0` and the build number is `1`. Increase
`CURRENT_PROJECT_VERSION` for every upload to App Store Connect.

If you do want live data and the server is on your Mac, use the simulator URL:

```bash
GEV_IOS_SERVER_URL=http://127.0.0.1:4173 npm run ios:sync
```

For a physical phone on the same Wi-Fi, use the Mac's LAN address instead and
keep the Mac's firewall open on port 4173. Without a server URL, the app stays
fully bundled and needs nothing else.

## Build without a Mac (Codemagic)

`codemagic.yaml` contains three workflows:

- **ios-testflight** — signed App Store build submitted to TestFlight.
- **ios-adhoc** — signed `.ipa` for iPhones whose UDIDs are in the ad hoc
  profile.
- **ios-simulator** — unsigned simulator build, useful for checking that the
  native target compiles.

Setup:

1. Push the repository to a Git provider Codemagic can read.
2. Connect an Apple Developer integration and an App Store Connect integration.
3. Upload or generate the signing certificate and provisioning profile for the
   bundle identifier. Change `ai.godseyeview.app` in `codemagic.yaml` if you use
   a different identifier.
4. Start **ios-testflight** for the default bundled app. It needs no server
   environment variable.
5. Install the build from TestFlight on the iPhone 14 Pro.

If you want the optional live-data server, add `GEV_IOS_SERVER_URL` as a
Codemagic environment variable pointing at your public HTTPS instance before
starting the build.

For **ios-adhoc**, register the phone's UDID in the Apple Developer portal,
include it in an ad hoc provisioning profile, select the ad hoc workflow, and
install the resulting IPA (for example with Apple Configurator or a signed
install link). TestFlight is simpler and avoids UDID management.

A paid Apple Developer Program membership is required for both TestFlight and ad
hoc distribution. There is no way to sign a permanent installable IPA with only
a free Apple ID and a cloud service. If you do not have the paid program, run the
app in the simulator with Xcode on a borrowed/rented Mac, or use the browser
version.

## iOS configuration reference

| Item | Value / file |
| --- | --- |
| Capacitor config | `capacitor.config.ts` |
| App name | God's Eye View |
| Bundle identifier | `ai.godseyeview.app` (change for your team) |
| Deployment target | iOS 15.0 |
| Devices | iPhone and iPad (`TARGETED_DEVICE_FAMILY = 1,2`) |
| Package manager | Swift Package Manager (`ios/App/CapApp-SPM`) |
| Web assets | `dist` → `ios/App/App/public` during `ios:sync` |
| Server URL | Optional `GEV_IOS_SERVER_URL` at sync/build time |
| App icon | `ios/App/App/Assets.xcassets/AppIcon.appiconset` |
| Launch screen | `ios/App/App/Base.lproj/LaunchScreen.storyboard` |
| Launch logo | `ios/App/App/Assets.xcassets/LaunchLogo.imageset` |
| Privacy manifest | `ios/App/App/PrivacyInfo.xcprivacy` |
| Icons/launch regeneration | `npm run ios:assets` |

`npm run ios:assets` regenerates the 1024 px opaque icon and the launch logo from
`public/logo.svg` with `sharp`. The outputs are committed so Xcode builds do not
need an image toolchain.

## Security notes

- Private provider keys are never in the IPA. Build-time public client keys
  (Google Maps, Cesium ion, Mapillary) can be compiled in if they are in the
  build `.env`; restrict them to the intended APIs.
- With a server URL, private keys stay on that server. The IPA contains no
  `OPENAI_API_KEY`, AISStream, OpenSky, TomTom, FIRMS or Liveuamap secret.
- A server build is loaded over HTTPS for distribution. ATS keeps arbitrary
  loads off; `NSAllowsLocalNetworking` is only for the simulator or a trusted LAN.
- Provider Settings is loopback-only on the server. Do not expose it on a shared
  deployment.
- The app opens external links in Safari rather than letting a third-party page
  replace the globe.
- Review `SECURITY.md` before exposing the server to the internet. This wrapper
  does not relax any of the server's gates.

## Device test checklist

Run this on an iPhone 14 Pro and an iPad after signing:

- The globe appears within a few seconds over satellite imagery; Cesium does not
  stop with “An error occurred while rendering.”
- One-finger drag orbits, pinch zooms, two-finger tilt works, and a tap selects
  an aircraft/vessel.
- Rotate to landscape and back: controls stay inside the notch/home-indicator
  safe areas, the mobile tab bar remains usable, and the app does not reload.
- With the optional live-data server configured, turn on Flights, Satellites,
  Weather and a CCTV layer; open a camera card.
- With the optional server configured, start voice control and speak: the system
  microphone prompt appears once, the waveform moves, and stopping releases the
  microphone.
- Ask the radio receiver to use the current location: the location prompt appears
  once and denying it leaves the radio usable without a location.
- Open an external source link: Safari opens; returning leaves the globe alive.
- Import a small GeoJSON file, export a scene or share link, and copy the link.
- Background the app for a minute and return: the page resumes, or reloads
  cleanly if iOS reclaimed the WebView.
- For a server build, open the app with the server stopped: the app shows a
  clear loading/connection failure instead of a blank white screen; start the
  server and reload. The default bundled build has no such dependency.

## Known limits

- “Everything is downloaded” covers the app bundle and its bundled datasets. It
  cannot cover live flights, ships, satellites, weather, cameras or news: those
  are time-sensitive network feeds, and many require the server's key/CORS
  proxies. The default bundled app shows the globe and static data; server-bound
  layers say their source is unavailable until a server URL is built in.
- Map tiles also need a network connection unless you supply your own offline
  tile pack; none is included.
- iOS may suspend the WKWebView in the background; live tracking is not a
  background location/telemetry service.
- Features the server exposes only to loopback clients (Provider Settings and
  the ChatGPT/Codex OAuth path) are not available when the app loads a remote
  server. Configure provider keys in the server's `.env` and use an API key for
  voice on a hosted deployment.
- A physical-device build and signed IPA could not be produced in this Linux
  environment. The Xcode project, assets, configuration and cloud workflow are
  provided; the first real build must be run in Xcode or Codemagic.
- Server-only features (voice, live vessels, proxied cameras/news and provider
  keys) are unavailable in the default bundled build. That is a server-bound
  capability, not a static asset that can be shipped.
- Apple App Review guideline 4.2 asks a wrapper to provide a lasting native
  experience. Review the current guideline and provider terms before submitting.
  If you ship the optional server variant, give the reviewer a reachable demo
  URL and any required sign-in in the review notes.
- Data-provider terms and attribution still apply. The app does not grant new
  redistribution rights for Google 3D Tiles, Street View, CCTV or other
  provider content; see `DATA_SOURCES.md`, `THIRD_PARTY_NOTICES.md` and
  `LICENSE`.

## File map

```
capacitor.config.ts              Capacitor app id, web dir, server URL, iOS options
codemagic.yaml                   TestFlight, ad hoc and simulator workflows
ios/App/App.xcodeproj            Xcode project
ios/App/App/Info.plist           permissions, ATS, status bar, iPadOS compatibility
ios/App/App/LaunchScreen...      dark launch screen
ios/App/App/Assets.xcassets      app icon and launch logo
ios/App/App/PrivacyInfo...       privacy manifest
ios/App/CapApp-SPM               Swift Package Manager Capacitor dependency
scripts/ios-sync.mjs             build + cap sync + URL verification
scripts/ios-server-url.mjs       URL validation and HTTP warning
scripts/generate-ios-assets.mjs  icon/launch asset generation
```
