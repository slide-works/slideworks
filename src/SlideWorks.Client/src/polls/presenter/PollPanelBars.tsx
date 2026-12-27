import type { PollControlView } from '../types';
import {
  POLL_PANEL_TEST_IDS,
  pollPanelBarTestId,
  pollPanelCorrectTestId,
  pollPanelCountTestId,
  pollPanelRowTestId,
} from '../testIds';

// One row per option in the poll panel: its text, a bar and its count. The presenter always sees the counts, whatever
// the room sees (SW-6 V4). A bar is the share of people who answered that picked the option, so with pick several they
// can add up to more than the whole. Once the answer is shown, the correct row is marked in words, not colour alone.
// Counts change in place: nothing here takes or moves focus. In forced-colours mode a fill would be painted as the
// background and vanish, so it keeps a system Highlight fill inside a bordered track, and the correct mark is boxed.
// From sm up a long option is cut with an ellipsis; with wrap, on a tablet where no title can be read, it wraps.
export function PollPanelBars({ control, wrap }: { control: PollControlView; wrap: boolean }) {
  const { options, counts, answered, settings, answerShown } = control;
  const correct = answerShown ? settings.correct : null;
  return (
    <ul
      data-testid={POLL_PANEL_TEST_IDS.bars}
      aria-label="Answers per option"
      className="grid gap-1.5"
    >
      {options.map((option, position) => {
        const count = counts[position] ?? 0;
        const share = answered > 0 ? Math.min(100, Math.round((count / answered) * 100)) : 0;
        const isCorrect = correct === position + 1;
        return (
          <li
            key={position}
            data-testid={pollPanelRowTestId(position)}
            className="grid grid-cols-[minmax(0,1fr)_4rem_2.5rem] items-center gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(4rem,8rem)_2.5rem]"
          >
            <span className={`min-w-0 wrap-anywhere ${wrap ? '' : 'sm:truncate'}`} title={option}>
              {option}
              {isCorrect && (
                <span
                  data-testid={pollPanelCorrectTestId(position)}
                  className="ml-2 rounded bg-[#14532d] px-1.5 py-0.5 text-[11px] font-semibold text-[#86efac] forced-colors:border forced-colors:border-[CanvasText]"
                >
                  ✓ Correct
                </span>
              )}
            </span>
            <span
              className="h-1.5 overflow-hidden rounded-full bg-white/10 forced-colors:h-2.5 forced-colors:border forced-colors:border-[CanvasText]"
              aria-hidden="true"
            >
              <span
                data-testid={pollPanelBarTestId(position)}
                className={`block h-full rounded-full forced-colors:bg-[Highlight] forced-colors:forced-color-adjust-none ${isCorrect ? 'bg-[#4ade80]' : 'bg-[#6d8cff]'}`}
                style={{ width: `${share}%` }}
              />
            </span>
            <span
              data-testid={pollPanelCountTestId(position)}
              className="text-right font-mono tabular-nums"
            >
              {count}
            </span>
          </li>
        );
      })}
    </ul>
  );
}
