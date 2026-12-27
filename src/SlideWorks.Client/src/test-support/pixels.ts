import type { Page } from 'playwright/test';

// A CSS colour as the pixels it paints, [red, green, blue, alpha], whatever form the browser computed it in. Two
// colour strings can differ and paint the same, so a test that means "can be seen" compares these.
export function pixelsOf(page: Page, colour: string): Promise<number[]> {
  return page.evaluate((value) => {
    const context = document.createElement('canvas').getContext('2d')!;
    context.fillStyle = value;
    context.fillRect(0, 0, 1, 1);
    return Array.from(context.getImageData(0, 0, 1, 1).data);
  }, colour);
}

// The WCAG contrast ratio of two opaque colours.
export function ratioOf(a: number[], b: number[]) {
  const luminance = ([r, g, blue]: number[]) => {
    const [x, y, z] = [r, g, blue].map((v) => {
      const s = v / 255;
      return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * x + 0.7152 * y + 0.0722 * z;
  };
  const [high, low] = [luminance(a), luminance(b)].sort((m, n) => n - m);
  return (high + 0.05) / (low + 0.05);
}
