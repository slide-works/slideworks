// Draws each picture file you name as a PNG, beside it, on this computer. Run it with Node from anywhere:
//   node draw.mjs <file>.json [more.json]
// The data and the images are read here and given to a SlideWorks page in a browser on this computer; they are not sent anywhere.
// It prints { drawn: [{ file, picture, width, height }], failed: [{ file, error }] } and exits with 1 when any file failed.
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import { basename, dirname, join, resolve } from "node:path";
import { chromium } from "playwright";

const PICTURE = __PICTURE__;
const TIMEOUT_MS = 60000;
const SCALE = 2;

// The file names the data gives to fields called "image", at any depth.
function imagesNamed(value, found) {
  if (Array.isArray(value)) value.forEach((item) => imagesNamed(item, found));
  else if (value && typeof value === "object") {
    for (const [key, item] of Object.entries(value)) {
      if (key === "image" && typeof item === "string") found.add(item);
      else imagesNamed(item, found);
    }
  }
  return found;
}

const pngOf = (file) => file.replace(/\.json$/i, "") + ".png";

// A path as the file systems of macOS and Windows tell two of them apart: without case, and with an accent written
// composed or decomposed the same.
const same = (path) => resolve(path).normalize("NFC").toLowerCase();

const NOT_DRAWN = "Not drawn: another file in this run has an image that its finished picture would replace. Fix that first.";

// Before anything is drawn: does the finished picture of any file in the run replace an image that any file in the run
// uses? The agent's own screenshot is never touched, so the run is refused whole, in whatever order the files come.
// Returns what to tell each file that uses such an image; empty when there is no clash.
function clashes(files) {
  const found = new Map();
  for (const file of files) {
    let data;
    try {
      data = JSON.parse(readFileSync(file, "utf8").replace(/^\uFEFF/, ""));
    } catch {
      continue; // Not readable or not JSON: it names no images, and is refused when it is drawn.
    }
    if (!data || typeof data !== "object" || Array.isArray(data)) continue;
    for (const name of imagesNamed(data, new Set())) {
      if (/[\\/]/.test(name)) continue; // Refused on its own when the file is drawn.
      const maker = files.find((other) => same(pngOf(other)) === same(join(dirname(file), name)));
      if (maker === undefined || found.has(file)) continue;
      found.set(
        file,
        maker === file
          ? `images: "${name}" would be overwritten by the finished picture. Rename ${file}.`
          : `images: "${name}" would be overwritten by the finished picture of ${maker}. Rename ${maker}`,
      );
    }
  }
  return found;
}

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

// The picture's data with the look added, and the image files it needs. A file that is not JSON goes to the page as it is,
// which says so in its own words.
function prepare(file) {
  // Windows PowerShell writes UTF-8 with a byte order mark; the page strips it, so this must too.
  const text = readFileSync(file, "utf8").replace(/^\uFEFF/, "");
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    return { body: Buffer.from(text, "utf8"), images: [] };
  }
  const names = data && typeof data === "object" && !Array.isArray(data) ? [...imagesNamed(data, new Set())] : [];
  const images = [];
  for (const name of names) {
    if (/[\\/]/.test(name)) throw new Error(`images: "${name}" must be a file name with no folder`);
    if (!/\.(png|jpe?g|webp)$/i.test(name)) throw new Error(`images: "${name}" must be a png, jpg, jpeg or webp file`);
    const path = join(dirname(file), name);
    if (!existsSync(path) || !statSync(path).isFile()) throw new Error(`images: "${name}" is not beside ${file}`);
    images.push(path);
  }
  const body = data && typeof data === "object" && !Array.isArray(data) ? { ...data, look: PICTURE.look } : data;
  return { body: Buffer.from(JSON.stringify(body), "utf8"), images };
}

async function draw(browser, file) {
  const { body, images } = prepare(file);
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: SCALE });
  try {
    await page.goto(PICTURE.url);
    await page.setInputFiles('[data-testid="picture-images"]', images);
    await page.setInputFiles('[data-testid="picture-file"]', { name: basename(file), mimeType: "application/json", buffer: body });
    try {
      await page.waitForSelector('[data-testid="picture-page"][data-settled="true"]', { timeout: TIMEOUT_MS });
    } catch (error) {
      if (error?.name === "TimeoutError") throw new Error(`The picture did not finish drawing in ${TIMEOUT_MS / 1000} seconds`);
      throw error;
    }
    const failed = await page.getAttribute('[data-testid="picture-page"]', "data-error");
    if (failed !== null) throw new Error(failed || "The picture could not be drawn");
    const picture = page.locator('[data-testid="picture"]');
    const box = await picture.boundingBox();
    if (!box) throw new Error("The page drew no picture");
    const path = pngOf(file);
    await picture.screenshot({ path });
    return { file, picture: path, width: Math.round(box.width * SCALE), height: Math.round(box.height * SCALE) };
  } finally {
    await page.close();
  }
}

const files = process.argv.slice(2);
if (files.length === 0) {
  console.error("Usage: node draw.mjs <file>.json [more.json]");
  process.exit(2);
}

const drawn = [];
const failed = [];
const refused = clashes(files);
if (refused.size > 0) {
  for (const file of files) failed.push({ file, error: refused.get(file) ?? NOT_DRAWN });
  console.log(JSON.stringify({ drawn, failed }, null, 2));
  process.exit(1);
}
const browser = await launch();
try {
  for (const file of files) {
    try {
      drawn.push(await draw(browser, file));
    } catch (error) {
      failed.push({ file, error: error instanceof Error ? error.message : String(error) });
    }
  }
} finally {
  await browser.close();
}
console.log(JSON.stringify({ drawn, failed }, null, 2));
if (failed.length > 0) process.exitCode = 1;
