import { describe, expect, it } from 'vitest';
import { captionLine } from '../../test-support/fixtures/captions';
import { CAPTION_HISTORY, mergeCaptionLines } from './useCaptionLines';

const final = (seq: number, overrides = {}) =>
  captionLine('finalTranslated', { seq, text: `line ${seq}`, ...overrides });
const seqs = (lines: { seq: number }[]) => lines.map((line) => line.seq);

describe('mergeCaptionLines', () => {
  it('mergeCaptionLines_WhenFeedMovesOn_ShouldKeepEvictedFinals', () => {
    let history = mergeCaptionLines([], [final(1)]);
    history = mergeCaptionLines(history, [final(1), final(2)]);
    history = mergeCaptionLines(history, [final(2), final(3)]);
    expect(seqs(history)).toEqual([1, 2, 3]);
  });

  it('mergeCaptionLines_WhenNothingNew_ShouldReturnTheSameHistory', () => {
    const lines = [final(1), final(2)];
    const history = mergeCaptionLines([], lines);
    expect(mergeCaptionLines(history, lines)).toBe(history);
  });

  it('mergeCaptionLines_WhenRevisionArrives_ShouldReplaceTheLine', () => {
    const history = mergeCaptionLines([], [final(1), final(2)]);
    const revised = final(1, { revision: 1, text: 'revised' });
    const next = mergeCaptionLines(history, [revised, final(2)]);
    expect(next.map((line) => line.text)).toEqual(['revised', 'line 2']);
  });

  it('mergeCaptionLines_WhenMoreThanTheBound_ShouldKeepTheNewestBySeq', () => {
    let history = mergeCaptionLines([], []);
    for (let seq = 1; seq <= CAPTION_HISTORY + 5; seq += 1)
      history = mergeCaptionLines(history, [final(seq)]);
    expect(history).toHaveLength(CAPTION_HISTORY);
    expect(history[0].seq).toBe(6);
    expect(history.at(-1)?.seq).toBe(CAPTION_HISTORY + 5);
  });

  it('mergeCaptionLines_WhenCaptionsGoOff_ShouldClearTheHistory', () => {
    const history = mergeCaptionLines([], [final(1), final(2)]);
    expect(mergeCaptionLines(history, [])).toEqual([]);
  });

  it('mergeCaptionLines_WhenFeedStartsAgainWithSameSeqs_ShouldReplaceTheHistory', () => {
    const history = mergeCaptionLines([], [final(1), final(2), final(3)]);
    // A language change: the new feed's catch-up has the same seqs, in the new language.
    const japanese = [final(2, { lang: 'ja', text: 'ni' }), final(3, { lang: 'ja', text: 'san' })];
    const next = mergeCaptionLines(history, japanese);
    expect(next.map((line) => line.text)).toEqual(['ni', 'san']);
  });
});
