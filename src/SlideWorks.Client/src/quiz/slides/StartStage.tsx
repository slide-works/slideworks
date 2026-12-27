import { useState } from 'react';
import { useT } from '../../i18n/useT';
import { SlideHeading } from '../../slides/blocks/SlideHeading';
import { secondsLeft } from '../../time/texts';
import { ReadyCount } from './QuizCounts';
import type { QuizLive, StartStageProps } from './stage';
import styles from './StartStage.module.css';
import { QUIZ_SLIDE_TEST_IDS as IDS } from './testIds';
import {
  accuracyRule,
  andMore,
  forEachOne,
  joinedCount,
  namesShowHere,
  questionsWord,
  quizName,
  rightAndFast,
  rightIsEnough,
  speedRule,
} from './texts';

// What a right answer is worth at most (C9).
const POINTS = 1000;

// The cells of the name wall: a name, or null for one that is free.
type Cells = (string | null)[];

// `wall` is newest first. A name that is still there keeps its cell, and a new one takes the first free cell, so no
// other name moves.
function seat(cells: Cells, wall: string[]): Cells {
  const incoming = wall.filter((name) => !cells.includes(name)).reverse();
  const next: Cells = cells.map((name) =>
    name !== null && wall.includes(name) ? name : (incoming.shift() ?? null),
  );
  next.push(...incoming);
  while (next.length > 0 && next.at(-1) === null) next.pop();
  return next;
}

// The quiz's start screen (dark): how it is played and, live, who has a name.
export function StartStage({ slots, live }: StartStageProps) {
  const t = useT();
  const count = slots.questions.length;
  return (
    <>
      <SlideHeading layout="quiz" kicker={quizName(t)} headline={slots.title} />
      <div className={`sw-body ${styles.body}`}>
        <div className={styles.rules}>
          <p data-testid={IDS.questionCount}>
            <b>{count}</b> {questionsWord(t, count)}
          </p>
          {live === null ? null : <Rules live={live} />}
        </div>
        {live === null ? (
          <p data-testid={IDS.wallEmpty} className={styles.empty}>
            {namesShowHere(t)}
          </p>
        ) : (
          <Wall live={live} />
        )}
      </div>
      {live === null ? null : (
        <div className={styles.foot}>
          <span data-testid={IDS.people} className={styles.people}>
            <ReadyCount count={live.quiz.ready} />
          </span>
          <span>{joinedCount(t, live.quiz.joined)}</span>
        </div>
      )}
    </>
  );
}

function Rules({ live }: { live: QuizLive }) {
  const t = useT();
  const { limit, scoring } = live.quiz;
  const speed = scoring === 'speed';
  return (
    <>
      <p data-testid={IDS.limit}>
        <b>{secondsLeft(t, limit)}</b> {forEachOne(t)}
      </p>
      <p data-testid={IDS.scoring}>
        <b>{(speed ? rightAndFast : rightIsEnough)(t)}</b>{' '}
        {(speed ? speedRule : accuracyRule)(t, POINTS)}
      </p>
    </>
  );
}

// The newest names the view carries, and how many others are ready.
function Wall({ live }: { live: QuizLive }) {
  const t = useT();
  const { wall, ready } = live.quiz;
  const [seated, setSeated] = useState(() => ({ wall, cells: seat([], wall) }));
  if (seated.wall !== wall) setSeated({ wall, cells: seat(seated.cells, wall) });
  const more = ready - wall.length;
  if (wall.length === 0) {
    return (
      <p data-testid={IDS.wallEmpty} className={styles.empty}>
        {namesShowHere(t)}
      </p>
    );
  }
  return (
    <ul data-testid={IDS.wall} className={styles.wall}>
      {seated.cells.map((name, cell) =>
        name === null ? (
          <li key={`free:${cell}`} aria-hidden="true" />
        ) : (
          <li key={`name:${name}`} dir="auto" data-testid={IDS.wallName} className={styles.name}>
            {name}
          </li>
        ),
      )}
      {more > 0 ? (
        <li data-testid={IDS.wallMore} className={styles.more}>
          {andMore(t, more)}
        </li>
      ) : null}
    </ul>
  );
}
