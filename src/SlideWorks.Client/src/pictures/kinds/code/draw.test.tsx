import { describe, expect, it } from 'vitest';
import { kind } from '../code';
import { drawn } from '../screens/drawn.helpers';

const column = { width: 820, height: 620 };
const refusal = (host: HTMLElement) =>
  host.querySelector('[data-drawing-error]')?.getAttribute('data-drawing-error');
const wide = (columns: number) => ({ text: 'x'.repeat(columns), language: 'text' as const });

describe('code Draw', () => {
  it('draw_WhenTheCodeIsOneColumnTooWideForTheColumn_ShouldRefuseItInTheWordsOfCheck', async () => {
    const host = await drawn(kind, wide(47), column, {});
    expect(refusal(host)).toBe(
      'data.text: too much code for this picture: 1 lines, longest 47 characters',
    );
  });

  it('draw_WhenTheCodeFitsTheColumnExactly_ShouldDrawIt', async () => {
    const host = await drawn(kind, wide(46), column, {});
    expect(refusal(host)).toBeUndefined();
    expect(host.querySelector('[data-testid="code-panel"]')).not.toBeNull();
  });

  it('draw_WhenOnlyTheAfterSideIsTooWideForTheColumn_ShouldNameThatSide', async () => {
    const host = await drawn(kind, { ...wide(10), after: wide(19) }, column, {});
    expect(refusal(host)).toBe(
      'data.after.text: too much code for this picture: 1 lines, longest 19 characters',
    );
  });

  it('draw_WhenBeforeAndAfterFitTheColumnExactly_ShouldDrawBoth', async () => {
    const host = await drawn(kind, { ...wide(18), after: wide(18) }, column, {});
    expect(refusal(host)).toBeUndefined();
    expect(host.querySelector('[data-testid="code-after-panel"]')).not.toBeNull();
  });

  it('draw_WhenTheCodeIsTwoColumnsTooWideForTheSlotLess48Px_ShouldRefuseWhatTheFullWidthWouldHold', async () => {
    // 1680 px would hold 107 columns at 24 px; the window keeps 24 px free at each side, which holds 106.
    const host = await drawn(kind, wide(107), { width: 1680, height: 580 }, {});
    expect(refusal(host)).toBe(
      'data.text: too much code for this picture: 1 lines, longest 107 characters',
    );
  });
});
