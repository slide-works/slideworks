import { Fragment, useId } from 'react';
import { useT } from '../../../../i18n/useT';
import type { RankingResults } from '../../../types';
import type { QuestionBodyProps } from '../../bodies';
import { emptyRows } from '../../emptyRows';
import { ResultRows } from '../../ResultRows';
import { seenResults } from '../../seenResults';
import {
  countHeading,
  countsNotShown,
  firstChoices,
  lastCount,
  leadsMark,
  outMark,
  wholeNumber,
  winsMark,
} from '../../texts';
import styles from './RunoffBody.module.css';
import { runoffColumns, type RunoffColumn } from './runoffColumns';
import { RUNOFF_SLIDE_TEST_IDS as IDS, runoffColumnTestId, runoffItemTestId } from './testIds';

// Up to this many items get the design's sizes; more would not fit the slide's body, so they get the dense ones.
const ROOMY_UP_TO = 5;

type Runoff = NonNullable<RankingResults['runoff']>;

type ColumnProps = {
  column: RunoffColumn;
  heading: string;
  items: string[];
  // How many answers a full bar stands for.
  answered: number;
  // The position marked as winning or leading in this column, or null.
  winner: number | null;
  open: boolean;
};

function Column({ column, heading, items, answered, winner, open }: ColumnProps) {
  const t = useT();
  const headingId = useId();
  const { count, step, positions } = column;
  return (
    <div data-testid={runoffColumnTestId(count)} className={styles.column}>
      <h3 id={headingId} data-testid={IDS.heading} className={styles.heading}>
        {heading}
      </h3>
      <ol aria-labelledby={headingId} className={styles.items}>
        {positions.map((position) => {
          const state = step.out.includes(position)
            ? 'out'
            : position === winner
              ? open
                ? 'leads'
                : 'wins'
              : undefined;
          const mark = state && { out: outMark, leads: leadsMark, wins: winsMark }[state](t);
          const votes = step.votes[position] ?? 0;
          const written = wholeNumber(t, votes);
          return (
            <li
              key={position}
              data-testid={runoffItemTestId(count, position)}
              data-state={state}
              aria-label={`${items[position]}${mark ?? ''}, ${written}`}
              className={styles.item}
            >
              <span className={styles.line}>
                <span dir="auto" data-testid={IDS.name} className={styles.name}>
                  {items[position]}
                </span>
                {mark === undefined ? null : (
                  <span data-testid={IDS.mark} className={styles.mark}>
                    {mark}
                  </span>
                )}
                <b data-testid={IDS.votes} className={styles.votes}>
                  {written}
                </b>
              </span>
              <span className={styles.track} aria-hidden="true">
                <i
                  data-testid={IDS.bar}
                  className={styles.bar}
                  style={{ width: `${Math.min(votes / answered, 1) * 100}%` }}
                />
              </span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

// The run-off: a column per count, or every item with an empty track until there are results.
export function RunoffBody({ slots, screen, hidden }: QuestionBodyProps<'ranking'>) {
  const t = useT();
  const results = seenResults(screen, 'ranking');
  const runoff: Runoff | null = results?.runoff ?? null;
  if (screen === null || results === null || runoff === null)
    return <ResultRows>{emptyRows(slots.items, hidden)}</ResultRows>;

  const { columns, skipped } = runoffColumns(runoff.counts, results.rows);
  const total = runoff.counts.length;
  const headingOf = (count: number) =>
    count === 1 ? firstChoices(t) : count === total ? lastCount(t) : countHeading(t, count);

  return (
    <div
      data-testid={IDS.columns}
      data-dense={slots.items.length > ROOMY_UP_TO ? '' : undefined}
      data-skipped={skipped ? '' : undefined}
      className={styles.runoff}
    >
      {columns.map((column, index) => (
        <Fragment key={column.count}>
          <Column
            column={column}
            heading={headingOf(column.count)}
            items={slots.items}
            answered={screen.answered}
            winner={column.count === total ? runoff.winner : null}
            open={screen.phase === 'open'}
          />
          {skipped !== null && index === 0 ? (
            <p data-testid={IDS.skipped} className={styles.skipped}>
              {countsNotShown(t, skipped.from, skipped.to)}
            </p>
          ) : null}
        </Fragment>
      ))}
    </div>
  );
}
