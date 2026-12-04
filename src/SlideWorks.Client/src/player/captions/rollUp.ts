import type { CaptionLine } from '../../captions/types';

// The big screen's roll-up captions (what CaptionsLayer draws): every final of the run in seq order, each in a block of
// FINALS_PER_BLOCK finals. The text flows inside a block; a block is the unit the layer drops once it has rolled off the
// top, so dropping one never re-wraps the text after it. A final's block is fixed when it is added, so nothing moves
// between blocks later.
export type RollLine = CaptionLine & { block: number };

export type RollState = {
  lines: RollLine[];
  // How many finals the run has added, dropped ones included: the next final's place.
  added: number;
};

export const FINALS_PER_BLOCK = 6;

export const EMPTY_ROLL: RollState = { lines: [], added: 0 };

const blockOf = (place: number) => Math.floor(place / FINALS_PER_BLOCK);

// Adds the feed's finals. A seq already held is replaced where it is when the final carries a higher revision
// (SW-1149 C4). A new seq goes at the end; one older than the last held is left out, since putting it in the middle would
// re-wrap the text the room is reading. Returns the same state when nothing changed.
export function addFinals(state: RollState, finals: readonly CaptionLine[]): RollState {
  let { lines, added } = state;
  for (const final of finals) {
    const held = lines.find((line) => line.seq === final.seq);
    if (held) {
      if (final.revision > held.revision)
        lines = lines.map((line) => (line === held ? { ...final, block: held.block } : line));
      continue;
    }
    if (final.seq < (lines.at(-1)?.seq ?? -Infinity)) continue;
    lines = [...lines, { ...final, block: blockOf(added) }];
    added += 1;
  }
  return lines === state.lines ? state : { lines, added };
}

// The block the line still being spoken shows in: the one its final will go to.
export const partialBlock = (state: RollState): number => blockOf(state.added);

// Drops the blocks before `block`, which have rolled off the top.
export const dropBlocksBefore = (state: RollState, block: number): RollState => ({
  ...state,
  lines: state.lines.filter((line) => line.block >= block),
});
