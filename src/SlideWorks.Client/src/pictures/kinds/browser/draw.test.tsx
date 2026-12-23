import { describe, expect, it } from 'vitest';
import { kind } from '../browser';
import { drawn } from '../screens/drawn.helpers';

const slot = { width: 1680, height: 580 };
const base = { image: 'shot.png', alt: 'A page' };

const refusal = (host: HTMLElement) =>
  host.querySelector('[data-drawing-error]')?.getAttribute('data-drawing-error');

describe('browser Draw', () => {
  it('draw_WhenTheScreenshotCannotBeDecoded_ShouldRefuseInItsOwnWords', async () => {
    const host = await drawn(kind, base, slot, { 'shot.png': 'broken' });
    expect(refusal(host)).toBe('images: "shot.png" can\'t be read');
  });

  it('draw_WhenTheScreenshotIsUnder160PxOnASide_ShouldRefuseItAsTooSmall', async () => {
    const host = await drawn(kind, base, slot, { 'shot.png': { width: 640, height: 64 } });
    expect(refusal(host)).toBe(
      'images: "shot.png" is too small to show (640x64): use one at least 160 px on each side',
    );
  });

  it('draw_WhenTheScreenshotIs160PxOnEachSide_ShouldDrawIt', async () => {
    const host = await drawn(kind, base, slot, { 'shot.png': { width: 160, height: 160 } });
    expect(refusal(host)).toBeUndefined();
    expect(host.querySelector('[data-drawing="done"]')).not.toBeNull();
  });

  it('draw_WhenTheNumbersCannotBeLaidApartOnTheScreenshot_ShouldRefuseWithAReasonForTheAgent', async () => {
    const notes = [10, 30, 50, 70, 90].map((y) => ({ x: 20, y, text: 'Menu' }));
    const host = await drawn(kind, { ...base, notes }, slot, {
      'shot.png': { width: 180, height: 180 },
    });
    expect(refusal(host)).toBe(
      "data.notes: the numbers don't fit apart on this screenshot: use fewer notes or a taller crop",
    );
  });

  it('draw_WhenADotIsMovedFarFromItsPlace_ShouldDrawALineToAMarkAtTheTruePlace', async () => {
    const notes = [50, 51, 52].map((x) => ({ x, y: 50, text: 'Close' }));
    const host = await drawn(kind, { ...base, notes }, slot, {
      'shot.png': { width: 1600, height: 1000 },
    });
    expect(host.querySelectorAll('[data-testid="browser-leader"]').length).toBeGreaterThan(0);
    const alone = await drawn(kind, { ...base, notes: [{ x: 50, y: 50, text: 'Alone' }] }, slot, {
      'shot.png': { width: 1600, height: 1000 },
    });
    expect(alone.querySelectorAll('[data-testid="browser-leader"]')).toHaveLength(0);
  });

  it('draw_WhenADotIsMoved_ShouldTakeTheOnAccentColourForItsRingAndNotTheCard', async () => {
    const host = await drawn(kind, { ...base, notes: [{ x: 50, y: 50, text: 'One' }] }, slot, {
      'shot.png': { width: 1600, height: 1000 },
    });
    const dot = host.querySelector<HTMLElement>('[data-testid="browser-dot"]')!;
    expect(dot.style.border).toContain('var(--sw-on-accent)');
  });
});
