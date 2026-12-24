import { describe, expect, it } from 'vitest';
import { kind } from '../phones';
import { drawn } from '../screens/drawn.helpers';

const slot = { width: 1680, height: 580 };
const refusal = (host: HTMLElement) =>
  host.querySelector('[data-drawing-error]')?.getAttribute('data-drawing-error');

describe('phones Draw', () => {
  const screens = [
    { image: 'one.png', alt: 'One' },
    { image: 'two.png', alt: 'Two' },
  ];

  it('draw_WhenAScreenshotCannotBeDecoded_ShouldNameThatFile', async () => {
    const host = await drawn(kind, { screens }, slot, {
      'one.png': { width: 390, height: 844 },
      'two.png': 'broken',
    });
    expect(refusal(host)).toBe('images: "two.png" can\'t be read');
  });

  it('draw_WhenAScreenshotIsUnder160PxOnASide_ShouldRefuseItAsTooSmall', async () => {
    const host = await drawn(kind, { screens }, slot, {
      'one.png': { width: 390, height: 844 },
      'two.png': { width: 159, height: 400 },
    });
    expect(refusal(host)).toBe(
      'images: "two.png" is too small to show (159x400): use one at least 160 px on each side',
    );
  });

  it('draw_WhenEveryScreenshotIs160PxOnEachSide_ShouldDrawThem', async () => {
    const host = await drawn(kind, { screens }, slot, {
      'one.png': { width: 160, height: 160 },
      'two.png': { width: 160, height: 400 },
    });
    expect(refusal(host)).toBeUndefined();
    expect(host.querySelectorAll('[data-testid="phone"]')).toHaveLength(2);
  });
});
