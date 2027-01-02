import type { PresenterFile } from '../types';

// The files to hand out on the slide in front, on the next one and on the one after (C9).
export type FilesAhead = {
  now: PresenterFile[];
  next: PresenterFile[];
  inTwo: PresenterFile[];
};

// Each file is in one list at most, by its nearest slide at or after the one in front. One already handed out is only
// ever in now. The files keep their order.
export function filesAhead(files: readonly PresenterFile[], slide: number): FilesAhead {
  const ahead: FilesAhead = { now: [], next: [], inTwo: [] };
  for (const file of files) {
    // Infinity for a file with no slide left.
    const away = Math.min(...file.slides.filter((n) => n >= slide)) - slide;
    if (away === 0) ahead.now.push(file);
    else if (file.handedOut) continue;
    else if (away === 1) ahead.next.push(file);
    else if (away === 2) ahead.inTwo.push(file);
  }
  return ahead;
}

export const anyAhead = ({ now, next, inTwo }: FilesAhead) =>
  now.length + next.length + inTwo.length > 0;
