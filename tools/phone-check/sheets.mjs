// Joins an area's pictures into sheets of up to eight, so a person or an agent opens few files. A picture taller than
// about two screens is cut into pieces, each with its own place on the sheet, so nothing is shrunk or left out.
import { mkdir, readFile } from 'node:fs/promises';
import { basename } from 'node:path';

const PER_SHEET = 8;

export async function sheets({ browser, size, pictures, folder, name }) {
  await mkdir(folder, { recursive: true });
  const cut = Math.max(size.height * 2, 1000);
  const tiles = [];
  for (const path of pictures) {
    const png = await readFile(path);
    const width = png.readUInt32BE(16);
    const height = png.readUInt32BE(20);
    const pieces = Math.ceil(height / cut);
    for (let piece = 0; piece < pieces; piece++) {
      tiles.push({
        label: `${basename(path, '.png')}${pieces > 1 ? ` (${piece + 1}/${pieces})` : ''}`,
        source: `data:image/png;base64,${png.toString('base64')}`,
        width,
        height: Math.min(cut, height - piece * cut),
        top: piece * cut,
      });
    }
  }
  const columns = size.width < 500 ? 4 : 2;
  const page = await browser.newPage();
  for (let first = 0; first < tiles.length; first += PER_SHEET) {
    const html = tiles
      .slice(first, first + PER_SHEET)
      .map(
        (tile) =>
          `<figure style="margin:0;width:${tile.width}px"><figcaption style="font:13px sans-serif;height:20px;overflow:hidden">${tile.label}</figcaption>` +
          `<div style="height:${tile.height}px;overflow:hidden;outline:1px solid #888">` +
          `<img src="${tile.source}" width="${tile.width}" style="display:block;margin-top:-${tile.top}px"></div></figure>`,
      )
      .join('');
    await page.setContent(
      `<body style="margin:0;padding:8px;background:#ff00aa22;display:grid;grid-template-columns:repeat(${columns},max-content);gap:8px;width:max-content;align-items:start">${html}</body>`,
    );
    const box = await page.locator('body').boundingBox();
    await page.setViewportSize({ width: Math.ceil(box.width), height: Math.ceil(box.height) });
    await page.screenshot({
      path: `${folder}/${name}-${String(first / PER_SHEET + 1).padStart(2, '0')}.png`,
      fullPage: true,
    });
  }
  await page.close();
}
