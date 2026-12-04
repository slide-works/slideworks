import { describe, expect, it } from 'vitest';
import { captionLine } from '../../test-support/fixtures/captions';
import { addFinals, dropBlocksBefore, EMPTY_ROLL, FINALS_PER_BLOCK, partialBlock } from './rollUp';

const final = (seq: number, text = `line ${seq}`, revision = 0) =>
  captionLine('finalTranslated', { seq, text, revision });

describe('rollUp', () => {
  it('addFinals_WhenNewSeqs_ShouldAppendInOrderAndKeepEarlierOnes', () => {
    const roll = addFinals(addFinals(EMPTY_ROLL, [final(1), final(2)]), [final(2), final(3)]);

    expect(roll.lines.map((line) => line.seq)).toEqual([1, 2, 3]);
    expect(roll.added).toBe(3);
  });

  it('addFinals_WhenAHigherRevision_ShouldReplaceTheLineWhereItIsInItsBlock', () => {
    const roll = addFinals(addFinals(EMPTY_ROLL, [final(1), final(2)]), [final(1, 'cleaned', 1)]);

    expect(roll.lines.map((line) => [line.seq, line.text, line.block])).toEqual([
      [1, 'cleaned', 0],
      [2, 'line 2', 0],
    ]);
  });

  it('addFinals_WhenTheSameOrLowerRevision_ShouldReturnTheSameState', () => {
    const roll = addFinals(EMPTY_ROLL, [final(1, 'first', 1)]);

    expect(addFinals(roll, [final(1, 'older', 0), final(1, 'again', 1)])).toBe(roll);
  });

  it('addFinals_WhenOlderThanTheLastLine_ShouldLeaveItOut', () => {
    const roll = addFinals(addFinals(EMPTY_ROLL, [final(5)]), [final(4)]);

    expect(roll.lines.map((line) => line.seq)).toEqual([5]);
  });

  it('addFinals_ShouldStartANewBlockEveryFinalsPerBlock', () => {
    const finals = Array.from({ length: FINALS_PER_BLOCK + 1 }, (_, index) => final(index + 1));

    const roll = addFinals(EMPTY_ROLL, finals);

    expect(roll.lines.at(FINALS_PER_BLOCK - 1)?.block).toBe(0);
    expect(roll.lines.at(FINALS_PER_BLOCK)?.block).toBe(1);
  });

  it('partialBlock_ShouldBeTheBlockTheNextFinalGoesTo', () => {
    const full = addFinals(
      EMPTY_ROLL,
      Array.from({ length: FINALS_PER_BLOCK }, (_, index) => final(index + 1)),
    );

    expect(partialBlock(full)).toBe(1);
    expect(addFinals(full, [final(FINALS_PER_BLOCK + 1)]).lines.at(-1)?.block).toBe(
      partialBlock(full),
    );
  });

  it('dropBlocksBefore_ShouldKeepThePlaceCountSoNewFinalsKeepTheirBlocks', () => {
    const roll = addFinals(
      EMPTY_ROLL,
      Array.from({ length: FINALS_PER_BLOCK + 1 }, (_, index) => final(index + 1)),
    );

    const dropped = dropBlocksBefore(roll, 1);

    expect(dropped.lines.map((line) => line.seq)).toEqual([FINALS_PER_BLOCK + 1]);
    expect(partialBlock(dropped)).toBe(partialBlock(roll));
  });
});
