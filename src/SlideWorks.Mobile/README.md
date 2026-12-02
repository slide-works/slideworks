# SlideWorks app

The SlideWorks phone app (Expo, expo-router, TypeScript), package `slide-works-mobile` in the pnpm workspace at
`src/`. Local development uses a development build, never Expo Go; release builds are made on EAS.

## Commands

From the repo root, after `pnpm install --frozen-lockfile` in `src/`:

| What                                                       | Command                                                    |
| ---------------------------------------------------------- | ---------------------------------------------------------- |
| Everything CI checks (Prettier, ESLint, tsc, Vitest, Jest) | `pnpm --dir src/SlideWorks.Mobile run check`               |
| Pure-module tests (`*.test.ts`, Vitest)                    | `pnpm --dir src/SlideWorks.Mobile exec vitest run <files>` |
| Screen tests (`*.spec.tsx`, Jest with jest-expo)           | `pnpm --dir src/SlideWorks.Mobile exec jest <files>`       |
| Bundle for Android without a device                        | `pnpm --dir src/SlideWorks.Mobile run export:android`      |
| Regenerate the theme after `tokens.css` changes            | `pnpm --dir src/SlideWorks.Mobile run tokens`              |

## Development build

The app needs a development build, never Expo Go: Expo Go does not register the `slideworks://` scheme (the sign-in
redirect never arrives on Android) and cannot load later native modules. `android/` and `ios/` are generated and
gitignored.

```bash
cd src/SlideWorks.Mobile
npx expo prebuild                 # generates android/ and ios/
npx expo run:android              # or: npx expo run:ios (macOS only); builds, installs and starts Metro
```

To start Metro alone later (the dev client is already installed), run `pnpm start` (`expo start --dev-client`).

`expo prebuild` rewrites the `android` and `ios` scripts in `package.json`. Do not commit that change, nor `android/`
or `ios/`: `git checkout -- package.json` after a prebuild.

`expo-audio` is patched (`src/patches/expo-audio@58.0.12.patch`, listed in `src/pnpm-workspace.yaml`) so the
subtitles' mic stream can list the connected mics and open a chosen one, Bluetooth headsets included. `package.json`
sets `expo.autolinking.buildFromSource` for it, because Android would otherwise link expo-audio's prebuilt library
and leave the patch out. Upgrading expo-audio means re-making the patch (`pnpm patch expo-audio`), or dropping it once
upstream can choose a stream's input.

The release build is made on EAS by the Mobile release workflow, see [docs/mobile-release.md](../../docs/mobile-release.md).
Before calling a release build good, run [docs/device-check.md](../../docs/device-check.md) on a real phone.

## Running against a local server

Start the server (`dotnet run --project src/SlideWorks.WebApi`, Kestrel on :5510) and type its address into Sign in.
Join has no server field: code entry always uses the hosted server, and only a link names another. Open
`slideworks://join/<code>?server=<encoded-origin>` on the device, for example
`adb shell am start -a android.intent.action.VIEW -d "slideworks://join/123456?server=http%3A%2F%2F10.0.2.2%3A5510"`
or `xcrun simctl openurl booted "slideworks://join/123456?server=http%3A%2F%2Flocalhost%3A5510"`. In Development the server's public URL defaults to `http://localhost:3000`, the web dev server's origin, so
set `SLIDEWORKS_PUBLIC_URL` to the address you type in the app: the confirm page's redirect and the app's issuer check
(`iss`) compare against it.

| Where the app runs      | Address to type                                                       | Server start                                                                                                                                                     |
| ----------------------- | --------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Android emulator        | `http://10.0.2.2:5510` (the emulator's alias for the host's loopback) | `SLIDEWORKS_PUBLIC_URL=http://10.0.2.2:5510 dotnet run --project src/SlideWorks.WebApi`                                                                          |
| iOS simulator           | `http://localhost:5510`                                               | `SLIDEWORKS_PUBLIC_URL=http://localhost:5510 dotnet run --project src/SlideWorks.WebApi`                                                                         |
| A real phone on the LAN | `http://<your computer's LAN address>:5510`                           | `ASPNETCORE_URLS=http://0.0.0.0:5510 SLIDEWORKS_PUBLIC_URL=http://<LAN address>:5510 dotnet run --project src/SlideWorks.WebApi` (open the port in the firewall) |

The app signs in over plain `http` only to local development hosts: `localhost`, `127.0.0.1`, `::1`, `10.0.2.2`,
private LAN addresses (10/8, 172.16/12, 192.168/16) and `*.local` names. Any other `http` address is refused; use
`https`. Release Android builds block cleartext traffic regardless.

Google may refuse a private-IP address as an OAuth redirect URI, so a LAN server often cannot complete Sign in. Joining
a talk through such a link needs no sign-in, so it works. To test Sign in from a phone, use the hosted server or a tunnelled
`https` address (set `SLIDEWORKS_PUBLIC_URL` to the tunnel's address and add its `/signin-google` as an authorised
redirect URI).

## Expo project

The app is the EAS project `@dickos-team/slideworks`: `app.json` holds its `owner` and `extra.eas.projectId`. A fork
that builds on its own EAS account runs `eas init` to replace both.

The React Native Perf Monitor overlay is unavailable in dev builds, because `app.json` blocks `SYSTEM_ALERT_WINDOW`.

## Tests: two runners and the harness

- **Vitest** runs pure modules (`src/**/*.test.ts`) in Node, with no React Native: the session and guest stores, links,
  the native-intent routing, the builders.
- **Jest** (`jest-expo`, React Native Testing Library) runs screens (`src/**/*.spec.tsx`), with a 15 s timeout.
  `render`, `renderHook`, `renderScreen` and `renderApp` are async: await them.
- Only test files and `jest.setup.ts` import `src/test-support/` (ESLint enforces it). Specs assert test ids from each
  screen's `testIds.ts`, never copy.

`src/test-support/`:

| Helper                                                     | What                                                                                                                                                                                     |
| ---------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `fakeApi(table)`                                           | Replaces `fetch` so the real core client runs. Keys `"METHOD /path"`; a value is a 200 body, `{ status, body?, headers? }`, or a function of the request. Unlisted → 404. `callsTo(key)` |
| `signedInApi(overrides?)`                                  | The table a signed-in app reads (`GET /api/me`, `GET /api/decks`).                                                                                                                       |
| `aMe()`, `aDeckRow()`, `aDeviceRow()`, `aJoinSummary()`, … | Builders from `src/contracts/screens/*.json`, typed with the core's types.                                                                                                               |
| `renderScreen(ui, { scheme })`                             | One screen on a 390×844 notched phone, light or dark, with its own query cache (`retry: false`).                                                                                         |
| `renderApp({ url, api, signedIn, guest })`                 | The real `app/` routes after seeding the stored session and guest id.                                                                                                                    |
| `fakeHub()`                                                | The next `createHubConnection`: records its `HubAuth` and invokes; `respond`, `emit`, `drop`, `restore`.                                                                                 |
| `mockStorage`, `webBrowser` (`nativeMocks.ts`)             | The in-memory secure and kv stores; `webBrowser.completeAuthSession(url)` / `cancelAuthSession()` settle the sign-in handoff.                                                            |

`jest.setup.ts` fakes every native module the app uses (secure-store, kv-store, web-browser, NetInfo, colour scheme,
safe area, constants, application, device, Sentry) and resets storage before each test. A native module added later
gets its fake there.
