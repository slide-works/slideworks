import type { Locator } from 'playwright/test';
import { contrastRatio } from '../../../templates/editor/contrast';

// Spec-only support: the contrast of every text that is drawn in a picture against the colour it is drawn on, as the
// page shows them. Text kept for screen readers (clipped to a pixel) is left out.
export async function textContrasts(picture: Locator) {
  const found = await picture.evaluate((root) => {
    const probe = document.createElement('canvas');
    probe.width = probe.height = 1;
    const g = probe.getContext('2d', { willReadFrequently: true })!;
    const read = (colour: string): [number, number, number, number] => {
      g.clearRect(0, 0, 1, 1);
      g.fillStyle = '#000000';
      g.fillStyle = colour;
      g.fillRect(0, 0, 1, 1);
      const [r, gr, b, a] = g.getImageData(0, 0, 1, 1).data;
      return [r!, gr!, b!, a!];
    };
    const hex = ([r, gr, b]: number[]) =>
      `#${[r, gr, b].map((v) => v!.toString(16).padStart(2, '0')).join('')}`;
    const groundOf = (element: Element) => {
      for (let up: Element | null = element; up !== null; up = up.parentElement) {
        const colour = read(getComputedStyle(up).backgroundColor);
        if (colour[3] === 255) return hex(colour);
      }
      return '#ffffff';
    };
    const results: { text: string; fore: string; back: string }[] = [];
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
      const element = node.parentElement!;
      const text = (node.textContent ?? '').trim();
      const box = element.getBoundingClientRect();
      if (text === '' || box.width <= 1 || box.height <= 1) continue;
      results.push({
        text,
        fore: hex(read(getComputedStyle(element).color)),
        back: groundOf(element),
      });
    }
    return results;
  });
  return found.map((entry) => ({ ...entry, ratio: contrastRatio(entry.fore, entry.back) }));
}
