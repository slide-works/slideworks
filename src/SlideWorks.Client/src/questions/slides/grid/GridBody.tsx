import { useSlideLook } from '../../../slides/chrome/lookContext';
import { useT } from '../../../i18n/useT';
import type { QuestionBodyProps } from '../bodies';
import { seenResults } from '../seenResults';
import { ideaPlaceLabel } from '../texts';
import { plotOf } from './geometry';
import styles from './GridBody.module.css';
import { GridPlot } from './GridPlot';
import { gridIdeaTestId } from './testIds';
import { ideaToneOf, tonesOf } from './tones';
import { toneStyle } from './toneStyle';
import { useGridFit } from './useGridFit';

// The 2x2 grid slide's body (SW-10, C7): the ideas, numbered in written order, and the grid with the labels of its
// axes' ends. With results the grid shows where each idea landed, and a screen reader hears that on the list.
export function GridBody({ slots, screen }: QuestionBodyProps<'grid'>) {
  const t = useT();
  const results = seenResults(screen, 'grid');
  const [left, right] = slots.x;
  const [bottom, top] = slots.y;
  const look = useSlideLook();
  const tones = tonesOf(look);
  const toneOf = (position: number) => ideaToneOf(tones, look.palette.tokens.card, position);
  const { box, width, tall } = useGridFit(screen !== null);
  return (
    <div
      ref={box}
      className={`flex h-full min-h-0 items-center justify-between gap-[60px] [overflow-wrap:break-word] ${styles.body}`}
    >
      <ol className={`flex shrink-0 list-none flex-col font-semibold ${styles.list}`}>
        {slots.items.map((item, position) => {
          const row = results?.rows[position] ?? null;
          const tone = toneOf(position);
          return (
            <li
              key={position}
              data-testid={gridIdeaTestId(position)}
              dir="auto"
              className="relative flex items-center gap-4"
            >
              <b
                aria-hidden="true"
                data-ringed={tone.ringed ? '' : undefined}
                style={toneStyle(tone)}
                className={`grid shrink-0 place-items-center rounded-full font-extrabold leading-none ${styles.badge} ${tone.ringed ? styles.ringed : ''}`}
              >
                {position + 1}
              </b>
              <span dir="auto" aria-hidden={row !== null} className="min-w-0">
                {item}
              </span>
              {row === null ? null : (
                <span className="sr-only">
                  {ideaPlaceLabel(
                    t,
                    item,
                    { across: row.x / 10, up: row.y / 10 },
                    slots.x,
                    slots.y,
                  )}
                </span>
              )}
            </li>
          );
        })}
      </ol>
      {/* x runs from the left and y from the bottom on every deck, so the grid and its labels never mirror. */}
      <div
        dir="ltr"
        style={{ width }}
        className={`flex shrink-0 flex-col gap-2 leading-[1.2] font-semibold text-(--sw-muted) ${
          // A narrow plot leaves the labels less room: smaller, so they still fit the body's height.
          width < 1000 ? 'text-[20px]' : 'text-[24px]'
        }`}
      >
        <span className={`text-center ${styles.up}`}>
          <span dir="auto">{top}</span>
        </span>
        <GridPlot results={results} plot={plotOf(width, tall)} toneOf={toneOf} />
        <div className="grid grid-cols-3 items-start gap-6">
          <span className={styles.low}>
            <span dir="auto">{left}</span>
          </span>
          <span className={`text-center ${styles.down}`}>
            <span dir="auto">{bottom}</span>
          </span>
          <span className={`text-right ${styles.high}`}>
            <span dir="auto">{right}</span>
          </span>
        </div>
      </div>
    </div>
  );
}
