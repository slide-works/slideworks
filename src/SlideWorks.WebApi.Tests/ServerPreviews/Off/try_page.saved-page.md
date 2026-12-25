# Previewing a page: Release numbers  (release-numbers · <page> · revision 1)
Yours, private.
You're previewing one page on its own, as if it were a playbook with only this page in it.
Template: Talk (talk).
Don't call create_deck: a preview makes no deck, and nothing is saved in SlideWorks.

## How to preview it

1. The page may name inputs in bold. A playbook would declare them. Ask the person for the ones you need, in one message.
2. Gather the data with your own tools.
3. For code, use the code layout; for a chart, use the chart layout. When they can't show it, or the template doesn't allow them, call image_guide and make the picture its way, then put it in an image slot of a layout the template allows.
4. Get the template's layouts: call list_layouts with template "talk" and detail "compact".
5. Empty the folder `slideworks-previews/release-numbers/` in your working folder, then write every slide into `slideworks-previews/release-numbers/slides.json` in one go, as {"title": "…", "slides": [{"layout": "…", "slots": {…}, "notes": "…"}]}. Put each image file in the same folder and name it in its image slot, as {"image": "chart.png", "alt": "…"}. Don't name an image slide-<n>.png.
6. Save the script below as `slideworks-previews/release-numbers/preview.mjs`, then run `npm install --no-save --prefix slideworks-previews playwright@1.62.0` and `node slideworks-previews/release-numbers/preview.mjs`. The first run can take several minutes, because it may have to download a browser.
7. Fix what `refused` or the measured findings name in slides.json, and run the script again.
8. Look at every picture.
9. Show the pictures to the person and give them the path to `slideworks-previews/release-numbers/index.html`.

The script's address works for 60 minutes. After that, call try_page again.

## preview.mjs

```js
// Draws the slides in slides.json, beside this file, as pictures. Run it with Node from anywhere: node preview.mjs
import { spawnSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const PREVIEW = {"url":"<public-url>/render/draft#token=<token>\u0026template=talk\u0026version=0","page":"Release numbers","template":"Talk"};
const TIMEOUT_MS = 120000;
const dir = dirname(fileURLToPath(import.meta.url));

// The image files the slides name, which sit beside this file.
function imagesNamed(value, found) {
  if (Array.isArray(value)) value.forEach((item) => imagesNamed(item, found));
  else if (value && typeof value === "object") {
    if (typeof value.image === "string" && "alt" in value) found.add(value.image);
    Object.values(value).forEach((item) => imagesNamed(item, found));
  }
  return found;
}

const isFileHere = (name) =>
  !/[\\/]/.test(name) && existsSync(join(dir, name)) && statSync(join(dir, name)).isFile();

const escapeHtml = (value) =>
  String(value).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

async function launch() {
  const attempts = [{ channel: "chrome" }, { channel: "msedge" }];
  for (const executablePath of ["/usr/bin/chromium", "/usr/bin/chromium-browser", "/snap/bin/chromium", "/Applications/Chromium.app/Contents/MacOS/Chromium"]) {
    if (existsSync(executablePath)) attempts.push({ executablePath });
  }
  attempts.push({});
  for (const options of attempts) {
    try {
      return await chromium.launch(options);
    } catch {
      // Not on this computer: try the next one.
    }
  }
  const require = createRequire(import.meta.url);
  const cli = join(dirname(require.resolve("playwright/package.json")), "cli.js");
  const installed = spawnSync(process.execPath, [cli, "install", "--only-shell", "chromium"], { stdio: ["ignore", 2, 2] });
  if (installed.status !== 0) throw new Error("Could not download a browser.");
  return chromium.launch();
}

for (const file of readdirSync(dir)) {
  if (/^slide-\d+\.png$/.test(file) || file === "index.html") rmSync(join(dir, file));
}
const deck = JSON.parse(readFileSync(join(dir, "slides.json"), "utf8"));
const images = [...imagesNamed(deck.slides, new Set())].filter(isFileHere).map((name) => join(dir, name));

const browser = await launch();
try {
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
  await page.goto(PREVIEW.url);
  await page.setInputFiles('[data-testid="draft-images"]', images);
  await page.setInputFiles('[data-testid="draft-slides"]', join(dir, "slides.json"));
  await page.waitForSelector('[data-testid="draft-page"][data-settled="true"]', { timeout: TIMEOUT_MS });
  const failed = await page.getAttribute('[data-testid="draft-page"]', "data-error");
  if (failed) throw new Error(failed);

  const drawn = new Set();
  const refused = [];
  const findings = [];
  for (const slide of await page.locator('[data-testid="draft-slide"]').all()) {
    const number = Number(await slide.getAttribute("data-slide"));
    const error = await slide.getAttribute("data-error");
    if (error) {
      refused.push({ number, layout: await slide.getAttribute("data-layout"), error });
      continue;
    }
    findings.push(...JSON.parse((await slide.getAttribute("data-checks")) ?? "[]"));
    await slide.screenshot({ path: join(dir, `slide-${number}.png`) });
    drawn.add(number);
  }

  const figures = deck.slides.map((slide, index) => {
    const number = index + 1;
    if (!drawn.has(number)) {
      const why = refused.find((r) => r.number === number)?.error ?? "No picture.";
      const name = typeof slide.slots?.headline === "string" ? slide.slots.headline : slide.layout;
      return `<div class="bad"><b>${number}. ${escapeHtml(name)}: not drawn.</b><br>${escapeHtml(why)}</div>`;
    }
    const notes = slide.notes ? ` Notes: ${escapeHtml(slide.notes)}` : "";
    return `<figure><img src="slide-${number}.png" alt="Slide ${number}"><figcaption><b>${number}.</b>${notes}</figcaption></figure>`;
  });
  const when = new Date().toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
  const total = deck.slides.length;
  writeFileSync(
    join(dir, "index.html"),
    `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">` +
      `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src 'self' file:; style-src 'unsafe-inline'">` +
      `<title>${escapeHtml(PREVIEW.page)}</title><style>body{font-family:system-ui,sans-serif;max-width:960px;margin:24px auto;padding:0 16px}` +
      `img{width:100%;border:1px solid #ddd}figure{margin:0 0 24px}figcaption{white-space:pre-wrap}.bad{background:#fdecea;padding:12px;margin:0 0 24px}</style></head>` +
      `<body><h1>${escapeHtml(PREVIEW.page)}</h1><p>Template: ${escapeHtml(PREVIEW.template)} · ${escapeHtml(when)} · ${drawn.size} of ${total} slides drawn</p>` +
      `${figures.join("\n")}</body></html>\n`,
  );
  console.log(JSON.stringify({ drawn: drawn.size, total, refused, findings, index: join(dir, "index.html") }, null, 2));
} finally {
  await browser.close();
}
```

## Page

Show the numbers.
