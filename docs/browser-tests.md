# Browser tests

## Acceptance tests

`src/SlideWorks.AcceptanceTests` starts the real app on a Kestrel port (production `Program.cs`, temp database) and drives the SPA bundle in a browser. Build the client first, and install the browser once:

```bash
(cd src && pnpm install --frozen-lockfile) && pnpm --dir src/SlideWorks.Client run build   # emits the bundle into src/SlideWorks.WebApi/wwwroot
dotnet build src/SlideWorks.AcceptanceTests
pwsh src/SlideWorks.AcceptanceTests/bin/Debug/net10.0/playwright.ps1 install --with-deps chromium
dotnet test src/SlideWorks.AcceptanceTests
```

## Component tests

```bash
cd src/SlideWorks.Client && pnpm run test-ct   # functional assertions; screenshots may false-fail locally
```

Screenshot assertions (`toHaveScreenshot()`) will likely fail on your machine even on unchanged code: the fonts installed there don't match the container the baselines were drawn in. Only commit a baseline drawn in that container, by CI or with `ct-redraw`.

- **With Docker:** `tools/agent/ct-redraw <spec file> [-g <title regex>]` redraws one spec's baselines in the image of CI's `playwright` job and lists each as new, changed or unchanged. It installs into a copy of `src/`, so your `node_modules` is left alone and no file ends up owned by root.
- **From CI:** a missing baseline makes the `playwright` job write the image, upload it in that shard's `ct-new-baselines-<shard>` artifact and fail. `tools/agent/ct-baselines --apply` fetches those. For a changed baseline, the shard's `playwright-report-<shard>` artifact has `<name>-actual.png`; check it, then commit it as `<spec>.spec.tsx-snapshots/<name>-linux.png`.

A pull request that adds or changes a baseline lists each one under "Screenshot changes" in its description, with what changed and why.

## No internet

Neither kind of browser test can reach an address outside this machine. Every browser sends such a request to a proxy that refuses it, and the test fails with the address it tried. The component tests start theirs in `playwright/outsideGuard.ts`, the acceptance tests in `Support/OutsideProxy.cs`. In component tests a made-up `.example` server, as the fixtures use for profile pictures, is refused without failing the test.

When the code under test needs an outside address, answer it in the test with `page.route` (`RouteAsync` in C#). A route misses a `keepalive` request sent while the page is left, which the proxy still catches.

The test hosts send their usage counts to a port nothing listens on (`NoFindingsSent`), and the `me` fixture has them off.
