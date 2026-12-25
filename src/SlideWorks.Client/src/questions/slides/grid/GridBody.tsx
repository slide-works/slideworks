import { useT } from '../../../i18n/useT';
import type { QuestionBodyProps } from '../bodies';
import { seenResults } from '../seenResults';
import { ideaPlaceLabel } from '../texts';
import styles from './GridBody.module.css';
import { GridPlot } from './GridPlot';
import { gridIdeaTestId } from './testIds';
import { toneOf } from './tone';

// The 2x2 grid slide's body (SW-10, C7): the ideas, numbered in written order, and the grid with the labels of its
// axes' ends. With results the grid shows where each idea landed, and a screen reader hears that on the list.
export function GridBody({ slots, screen }: QuestionBodyProps<'grid'>) {
  const t = useT();
  const results = seenResults(screen, 'grid');
  const [left, right] = slots.x;
  const [bottom, top] = slots.y;
  // Up to five ideas are drawn large; more need the smaller size to stay whole.
  const many = slots.items.length > 5;
  return (
    <div className="flex h-full min-h-0 items-center gap-20 leading-[1.2] [overflow-wrap:break-word]">
      <ol
        className={`flex min-w-0 flex-1 list-none flex-col font-semibold ${
          many ? 'gap-2 text-[24px] leading-[1.15]' : 'gap-6 text-[32px]'
        }`}
      >
        {slots.items.map((item, position) => {
          const row = results?.rows[position] ?? null;
          return (
            <li
              key={position}
              data-testid={gridIdeaTestId(position)}
              dir="auto"
              className="relative flex items-center gap-4"
            >
              <b
                aria-hidden="true"
                className={`grid shrink-0 place-items-center rounded-full font-extrabold leading-none ${
                  many ? 'size-10 text-[20px]' : 'size-13 text-[26px]'
                } ${styles.badge} ${toneOf(position)}`}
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
        className="flex w-[1000px] shrink-0 flex-col gap-2 text-[24px] font-semibold text-(--sw-muted)"
      >
        <span className={`text-center ${styles.up}`}>
          <span dir="auto">{top}</span>
        </span>
        <GridPlot results={results} />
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
