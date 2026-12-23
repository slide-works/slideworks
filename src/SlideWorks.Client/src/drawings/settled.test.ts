import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { drawingsSettled } from './settled';

const FRAME = 16;
const FAKED = [
  'setTimeout',
  'clearTimeout',
  'requestAnimationFrame',
  'cancelAnimationFrame',
] as const;

function drawing(state: 'pending' | 'done' | 'failed', error?: string): HTMLElement {
  const element = document.createElement('div');
  element.setAttribute('data-drawing', state);
  if (error !== undefined) element.setAttribute('data-drawing-error', error);
  return element;
}

// Records how the promise ended, so a test can ask "not yet" without waiting on it.
function watch(root: HTMLElement) {
  const ended: { value?: 'resolved' | { rejected: string } } = {};
  void drawingsSettled(root).then(
    () => (ended.value = 'resolved'),
    (error: Error) => (ended.value = { rejected: error.message }),
  );
  return ended;
}

const frames = (count: number) => vi.advanceTimersByTimeAsync(FRAME * count);

describe('drawingsSettled', () => {
  let root: HTMLElement;
  beforeEach(() => {
    vi.useFakeTimers({ toFake: [...FAKED] });
    root = document.createElement('div');
    document.body.append(root);
  });
  afterEach(() => {
    root.remove();
    vi.useRealTimers();
  });

  it('drawingsSettled_WhenNothingIsPending_ShouldResolveAfterTwoFrames', async () => {
    const ended = watch(root);
    await frames(1);
    expect(ended.value).toBeUndefined();
    await frames(1);
    expect(ended.value).toBe('resolved');
  });

  it('drawingsSettled_WhenADrawingIsPending_ShouldWaitUntilItIsDone', async () => {
    const pending = drawing('pending');
    root.append(pending);
    const ended = watch(root);
    await frames(10);
    expect(ended.value).toBeUndefined();
    pending.setAttribute('data-drawing', 'done');
    await frames(2);
    expect(ended.value).toBe('resolved');
  });

  it('drawingsSettled_WhenADrawingMountsLate_ShouldWaitForIt', async () => {
    const ended = watch(root);
    await frames(1);
    const late = drawing('pending');
    root.append(late);
    await frames(5);
    expect(ended.value).toBeUndefined();
    late.setAttribute('data-drawing', 'done');
    await frames(2);
    expect(ended.value).toBe('resolved');
  });

  it('drawingsSettled_WhenADrawingIsReplacedByAnother_ShouldWaitForTheSecond', async () => {
    const first = drawing('done');
    root.append(first);
    const ended = watch(root);
    await frames(1);
    first.remove();
    const second = drawing('pending');
    root.append(second);
    await frames(5);
    expect(ended.value).toBeUndefined();
    second.setAttribute('data-drawing', 'done');
    await frames(2);
    expect(ended.value).toBe('resolved');
  });

  it('drawingsSettled_WhenAPendingDrawingIsUnmounted_ShouldStopWaitingForIt', async () => {
    const pending = drawing('pending');
    root.append(pending);
    const ended = watch(root);
    await frames(3);
    expect(ended.value).toBeUndefined();
    pending.remove();
    await frames(2);
    expect(ended.value).toBe('resolved');
  });

  it('drawingsSettled_WhenADrawingFailsWithAReason_ShouldRejectWithIt', async () => {
    root.append(drawing('failed', 'the chart has no data'));
    const ended = watch(root);
    await frames(1);
    expect(ended.value).toEqual({ rejected: 'Rendering failed: the chart has no data' });
  });

  it('drawingsSettled_WhenADrawingFailsWithoutAReason_ShouldResolve', async () => {
    root.append(drawing('failed'));
    const ended = watch(root);
    await frames(3);
    expect(ended.value).toBe('resolved');
  });

  it('drawingsSettled_WhenTheRootIsTheDrawing_ShouldWaitForIt', async () => {
    root.setAttribute('data-drawing', 'pending');
    const ended = watch(root);
    await frames(4);
    expect(ended.value).toBeUndefined();
    root.setAttribute('data-drawing', 'done');
    await frames(2);
    expect(ended.value).toBe('resolved');
  });

  it('drawingsSettled_WhenADrawingStaysPending_ShouldRejectAfterTenSeconds', async () => {
    root.append(drawing('pending'));
    const ended = watch(root);
    await vi.advanceTimersByTimeAsync(9_900);
    expect(ended.value).toBeUndefined();
    await vi.advanceTimersByTimeAsync(200);
    expect(ended.value).toEqual({ rejected: 'Rendering failed: a drawing did not finish' });
  });
});
