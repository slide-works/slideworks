// "Has it finished drawing?" (C3). A drawing that finishes later than the page's first paint carries
// data-drawing="pending" from its first render, then "done" or "failed". "failed" is terminal; the drawing sets
// data-drawing-error with the reason when nothing readable is left to show.

const PENDING = '[data-drawing="pending"]';
const FAILED = '[data-drawing-error]';
const QUIET_FRAMES = 2;
const DEADLINE_MS = 10_000;

// Resolves once two animation frames in a row find nothing pending under root, so a drawing that replaces another is
// caught. Rejects with `Rendering failed: {reason}` as soon as a drawing sets data-drawing-error, and with
// `Rendering failed: a drawing did not finish` after 10 seconds.
export function drawingsSettled(root: HTMLElement): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    let quiet = 0;
    let frame = 0;
    const finish = (done: () => void) => {
      cancelAnimationFrame(frame);
      clearTimeout(deadline);
      done();
    };
    const deadline = setTimeout(
      () => finish(() => reject(new Error('Rendering failed: a drawing did not finish'))),
      DEADLINE_MS,
    );
    const find = (selector: string) =>
      root.matches(selector) ? root : root.querySelector(selector);
    const look = () => {
      const failed = find(FAILED);
      if (failed !== null) {
        const reason = failed.getAttribute('data-drawing-error') ?? '';
        finish(() => reject(new Error(`Rendering failed: ${reason}`)));
        return;
      }
      quiet = find(PENDING) === null ? quiet + 1 : 0;
      if (quiet >= QUIET_FRAMES) finish(resolve);
      else frame = requestAnimationFrame(look);
    };
    frame = requestAnimationFrame(look);
  });
}
