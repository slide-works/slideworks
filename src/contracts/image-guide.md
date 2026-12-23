# Chart and code pictures

This guide is for an agent that needs a picture of a chart or of a code sample on a slide. Follow it so that every picture looks the same, whoever makes it.

## First: use a built-in layout

SlideWorks draws the `chart` layout (line or bar, 1 to 3 series) and the `bars` layout (2 to 6 named things) itself, in the deck's colours and fonts. Use them whenever they can show the data. Make a picture only for a chart they can't draw, such as stacked bars with a line, a scatter plot or a heat map, and for code.

## Where the picture goes

The template decides where a picture sits. Call `list_layouts` with the deck's template and use only an image slot of a layout it allows: the `image` layout's `image`, or `left.image` or `right.image` of `two-column`. If it allows neither, tell the person and don't work around it.

Make the picture the size of its slot. These are slide pixels on the 1920×1080 slide, and both scripts draw at 2× that:

| Slot | Size (width × height) | Code: longest line, most lines |
|---|---|---|
| `image` layout, picture below the headline | 1680 × 580 | 70, 12 |
| `image` layout with `points` | 936 × 580 | 55, 12 |
| `image` layout with `position` `right` | 856 × 840 | 48, 18 |
| `two-column`, `left.image` or `right.image` | 820 × 620 | 46, 13 |

A picture with a title of its own says the headline twice, so put no title in the picture. Keep every label at 22 px or more in slide pixels.

## Colours

Use the colour tokens of the deck's palette, not a library's defaults. `get_deck` names the deck's palette and `list_palettes` gives its tokens. A template of the person's own may carry its own palette: `get_template` shows it in the manifest. Draw on `card`, write in `ink` and `muted`, draw grid lines in `grid`, and draw data in `accent`, then `accent-past`, `good`, `bad` and `warn`. On a dark palette the same tokens give the dark picture.

## Setting up

Work in a new, empty folder, and keep each script and its picture there. You need Node 18 or later.

```bash
npm init -y && npm install --no-save playwright@1.62.0 chart.js@4.6.3 shiki@4.8.2
```

The licences: Playwright is Apache-2.0, Chart.js is MIT, and Shiki with its `github-light` and `github-dark` themes is MIT. Use no library whose licence doesn't allow it. The scripts use a Chrome, Edge or Chromium already on the computer. If there is none they say so, and `npx -y playwright@1.62.0 install --only-shell chromium` downloads one.

## A chart

One pinned library, Chart.js, and one complete script. Change `SIZE`, `COLOURS` and `DATA`, save it as `chart.mjs` and run `node chart.mjs`:

```js
// node chart.mjs: draws chart.png beside this file.
import { existsSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

// The slot the picture goes in, in slide pixels. It is drawn at twice this.
const SIZE = { width: 1680, height: 580 };
// The deck's palette tokens.
const COLOURS = { card: "#ffffff", ink: "#111827", muted: "#5b6474", grid: "#e3e6ec", accent: "#2f5bea", past: "#b9c8f8", bad: "#dc2626" };
// Your data.
const DATA = {
  type: "bar",
  data: {
    labels: ["Jan", "Feb", "Mar", "Apr", "May", "Jun"],
    datasets: [
      { label: "Features", data: [12, 14, 13, 17, 19, 22], backgroundColor: COLOURS.accent, stack: "work" },
      { label: "Fixes", data: [8, 7, 9, 6, 5, 4], backgroundColor: COLOURS.past, stack: "work" },
      { label: "Days to ship", data: [9, 8.5, 8, 7, 5.5, 4], type: "line", order: -1, borderColor: COLOURS.bad, backgroundColor: COLOURS.bad, borderWidth: 5, pointRadius: 6, yAxisID: "days" },
    ],
  },
  axes: { left: "Items shipped", right: "Days" },
};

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
  throw new Error("No browser. Run: npx -y playwright@1.62.0 install --only-shell chromium");
}

const here = dirname(fileURLToPath(import.meta.url));
const library = join(dirname(createRequire(import.meta.url).resolve("chart.js")), "chart.umd.js");
const browser = await launch();
try {
  const page = await browser.newPage({ viewport: SIZE, deviceScaleFactor: 2 });
  await page.setContent(`<body style="margin:0;background:${COLOURS.card}"><div style="box-sizing:border-box;width:${SIZE.width}px;height:${SIZE.height}px;padding:24px 32px"><canvas></canvas></div></body>`);
  await page.addScriptTag({ path: library });
  await page.evaluate(([chart, colours]) => {
    Chart.defaults.font.family = "system-ui, sans-serif";
    Chart.defaults.font.size = 24;
    Chart.defaults.color = colours.muted;
    const axis = (text, extra) => ({ title: { display: true, text }, grid: { color: colours.grid }, beginAtZero: true, ...extra });
    new Chart(document.querySelector("canvas"), {
      type: chart.type,
      data: chart.data,
      options: {
        animation: false,
        maintainAspectRatio: false,
        plugins: { legend: { labels: { color: colours.ink, boxWidth: 24 } } },
        scales: {
          x: { stacked: true, grid: { display: false } },
          y: axis(chart.axes.left, { stacked: true }),
          days: axis(chart.axes.right, { position: "right", grid: { display: false } }),
        },
      },
    });
  }, [DATA, COLOURS]);
  await page.screenshot({ path: join(here, "chart.png") });
} finally {
  await browser.close();
}
```

## A code sample

One pinned highlighter, Shiki, in a window frame. Use `github-light` on a light slide and `github-dark` on a dark one, with `BAR` and `LABEL` from the palette. Change `SIZE` and `LIMITS` to the slot's row in the table above, then `FILE`, `LANGUAGE` and `CODE`, save it as `code.mjs` and run `node code.mjs`. Show the few lines that make the point, not the whole file.

```js
// node code.mjs: draws code.png beside this file.
import { existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { codeToHtml } from "shiki";

// The slot the picture goes in, in slide pixels. It is drawn at twice this.
const SIZE = { width: 1680, height: 580 };
// The most that slot holds at this type size. See the table in the guide.
const LIMITS = { columns: 70, lines: 12 };
// One theme for a light slide and one for a dark one.
const THEME = "github-light"; // dark: "github-dark"
const BAR = "#eef1f6"; // the palette's chip token
const LABEL = "#5b6474"; // the palette's muted token
const FILE = "RetryPolicy.cs";
const LANGUAGE = "csharp";
const CODE = `public async Task<T> RetryAsync<T>(Func<Task<T>> call, int tries = 3)
{
    for (var attempt = 1; ; attempt++)
    {
        try { return await call(); }
        catch (HttpRequestException) when (attempt < tries)
        {
            await Task.Delay(TimeSpan.FromSeconds(attempt));
        }
    }
}`;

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
  throw new Error("No browser. Run: npx -y playwright@1.62.0 install --only-shell chromium");
}

const lines = CODE.split("\n");
const columns = Math.max(...lines.map((line) => line.length));
if (lines.length > LIMITS.lines || columns > LIMITS.columns) {
  throw new Error(`Too much code: ${lines.length} lines, longest ${columns}. Cut it to ${LIMITS.lines} lines of ${LIMITS.columns}.`);
}
const highlighted = await codeToHtml(CODE, { lang: LANGUAGE, theme: THEME });
const dots = ["#ff5f57", "#febc2e", "#28c840"].map((c) => `<i style="width:16px;height:16px;border-radius:50%;background:${c}"></i>`).join("");
const browser = await launch();
try {
  const page = await browser.newPage({ viewport: SIZE, deviceScaleFactor: 2 });
  await page.setContent(
    `<style>body{margin:0;width:${SIZE.width}px;height:${SIZE.height}px;display:flex;flex-direction:column}` +
      `header{display:flex;gap:10px;align-items:center;height:56px;padding:0 24px;background:${BAR};color:${LABEL};font:22px system-ui,sans-serif}` +
      `header span{margin-left:14px}pre{flex:1;margin:0;padding:24px 32px;overflow:hidden}` +
      `code{font:26px/38px ui-monospace,Menlo,Consolas,"DejaVu Sans Mono",monospace}` +
      // Shiki puts a newline between its line spans, which is the line break.
      `</style><header>${dots}<span>${FILE}</span></header>${highlighted}`,
  );
  const spilled = await page.$eval("pre", (pre) => pre.scrollWidth > pre.clientWidth || pre.scrollHeight > pre.clientHeight);
  if (spilled) throw new Error("The code does not fit the picture. Cut lines or shorten them.");
  await page.screenshot({ path: join(dirname(fileURLToPath(import.meta.url)), "code.png") });
} finally {
  await browser.close();
}
```

In `CODE`, write a backslash as `\\`, a backtick as `\`` and `${` as `\${`.

## On the slide

1. **Look at the picture** before you use it: labels are readable, nothing is cut off and the colours match the deck.
2. **Upload it** with `upload_images` and put the id in the image slot. In a local preview (`try_page`), don't upload: put the file beside `slides.json` and use its file name as the image.
3. **Write alt text that says what the picture shows**, such as "Stacked bars of items shipped from January to June rising from 20 to 26, while days to ship fall from 9 to 4". For code, say what the code does.
4. **Preview the slide** and check the picture is not cut off or too small. The `image` layout takes `"frame": "none"` to drop its white card, which suits a dark code window.
