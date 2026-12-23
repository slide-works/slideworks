# Look at the slides

{{pictures}}{{language}}

1. **Look at every picture** before you say the deck is done.
2. Then read `findings`: fix every error and warning, and preview again. Notes are for your eyes: look at them.
3. If you can't see the pictures, give the person the player link: {{player_url}}
<!-- when a slide has no picture -->
# Preview the slides yourself

{{pictures}} Draw {{those}} in headless Chromium and look at the PNGs before you say the deck is done.{{language}}

1. **Screenshot them in one browser.** Save as `shots.mjs`, run `npm install --no-save playwright@{{version}}` then `node shots.mjs`. It uses a Chrome, Edge or Chromium already on the computer:

```js
import { chromium } from "playwright";
async function launch() {
  for (const options of [{ channel: "chrome" }, { channel: "msedge" }, { executablePath: "/usr/bin/chromium" }]) {
    try { return await chromium.launch(options); } catch {}
  }
  return chromium.launch();
}
const browser = await launch();
const page = await browser.newPage({ viewport: { width: {{width}}, height: {{height}} } });
for (const n of [{{list}}]) {
  await page.goto("{{url}}".replace("{slide}", n));
  await page.waitForSelector("{{wait}}", { timeout: {{timeout_ms}} });
  await page.screenshot({ path: `slide-${n}.png` });
}
await browser.close();
```

2. **Only if it finds no browser:** `npx -y playwright@{{version}} install --only-shell chromium`, then run it again. Missing Linux libraries: `npx -y playwright@{{version}} install-deps chromium` as root.
3. **Can't run the script?** After step 2's install, keeping the quotes:

```bash
{{loop}}
```

   It needs Node 18+ (check: `npx -y playwright@{{version}} --version`). No `npx`? Use Python: `python3 -m venv .pw && .pw/bin/pip install 'playwright=={{minor}}.*'`, then `.pw/bin/python -m playwright …` in place of `npx -y playwright@{{version}} …`.
4. **Look at every PNG** before you say the deck is done. A slide that couldn't be drawn shows its error as text (such as `Rendering failed: image <id>`): report it, or for `Deck not found` see step 6.

   Then read `findings`: fix every error and warning, and preview again. Notes are for your eyes: look at them.
5. The page reads the token after `#` once and removes it from the address. A reload shows `Render token missing`: open the full URL again.
6. The URL expires in {{minutes}} minutes, and don't share it. An expired URL screenshots as `Deck not found`: call `preview_deck` again and take the screenshots again. After a timeout after {{timeout_seconds}} seconds, run it once more, then report it.
7. No shell or no browser? Say so and give the person the player link: {{player_url}}
