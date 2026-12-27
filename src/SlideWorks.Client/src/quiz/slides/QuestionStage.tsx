import { useRef } from 'react';
import { useT } from '../../i18n/useT';
import { AnswersCount } from '../../questions/slides/AnswersCount';
import { Kicker } from '../../slides/blocks/Kicker';
import { useFitText, type FitBudget } from '../../slides/useFitText';
import { ClockRing } from '../../time/slides/ClockRing';
import type { RoundClock } from '../../time/types';
import { useCountdown } from '../../time/useCountdown';
import { readyClock } from '../readyClock';
import styles from './QuestionStage.module.css';
import type { QuestionStageProps, QuizLive } from './stage';
import { QUIZ_SLIDE_TEST_IDS as IDS, quizTileCorrectTestId, quizTileCountTestId } from './testIds';
import {
  answersAppear,
  answerShowsLater,
  closedState,
  correctTag,
  getReady,
  gotItRight,
  openState,
  pickOneKicker,
  questionWaiting,
  trueFalseKicker,
  wholeNumber,
} from './texts';

// Up to 120 characters, on two lines where they fit and never under the poll question's 40 px.
const QUESTION_FIT: FitBudget = { start: 60, floor: 40, lines: 2, lineHeight: 1.12 };

// The answers step down until they are no taller than the slide's body: long options in wide letters.
const bodyHeight = (list: HTMLElement) => list.parentElement!.clientHeight;
const TILES_FIT: FitBudget = { start: 40, floor: 24, maxHeight: bodyHeight };
const ROWS_FIT: FitBudget = { start: 36, floor: 22, maxHeight: bodyHeight };

const LETTERS = ['A', 'B', 'C', 'D'];

// One question (light). Before it has opened it is given no options and stands alone, or counts 3, 2, 1. Open and
// closed it has its tiles, two to a row, and once the answer is shown a row for each with its count.
export function QuestionStage({ question, options, live, arriving }: QuestionStageProps) {
  const t = useT();
  const trueFalse = question.kind === 'true-false';
  const tiles = arriving ? [] : (options ?? question.options ?? []);
  const phase = live?.quiz.phase;
  const ready = live === null ? null : readyClock(live.quiz);
  const clock = phase === 'open' ? live?.clock : undefined;
  const correct = live?.quiz.correct ?? null;
  const counts = live?.counts ?? null;
  // What the answers are fitted to: their texts, and whether the footer takes its room from the body.
  const fitted = JSON.stringify([question.question, tiles, live === null]);
  return (
    <>
      <Kicker testId={IDS.kicker} text={(trueFalse ? trueFalseKicker : pickOneKicker)(t)} />
      <Question text={question.question} />
      <div className={`sw-body ${styles.body}`}>
        {ready === null ? null : <Countdown clock={ready} />}
        {tiles.length === 0 ? null : correct !== null && counts !== null ? (
          <Answers options={tiles} counts={counts} correct={correct} fitted={fitted} />
        ) : (
          <Tiles options={tiles} fitted={fitted} />
        )}
      </div>
      {live === null ? null : <Footer live={live} />}
      {clock ? <ClockRing clock={clock} /> : null}
    </>
  );
}

// A component of its own, so that it is fitted before the answers measure the room it leaves them.
function Question({ text }: { text: string }) {
  const ref = useRef<HTMLHeadingElement>(null);
  useFitText(ref, QUESTION_FIT, text);
  return (
    <h2 ref={ref} dir="auto" data-testid={IDS.question} className={styles.question}>
      {text}
    </h2>
  );
}

// 3, 2, 1. It only counts: the answers come with the state that opens the question, so it stays at 1 until then.
function Countdown({ clock }: { clock: RoundClock }) {
  const countdown = useCountdown(clock);
  if (countdown === null) return null;
  return (
    <p data-testid={IDS.getReady} className={styles.countdown}>
      {Math.max(1, countdown.seconds)}
    </p>
  );
}

function Tiles({ options, fitted }: { options: string[]; fitted: string }) {
  const ref = useRef<HTMLOListElement>(null);
  useFitText(ref, TILES_FIT, fitted);
  return (
    <ol ref={ref} className={styles.tiles}>
      {options.map((option, position) => (
        <li key={position} data-testid={IDS.tile} className={styles.tile}>
          <b className={styles.letter}>{LETTERS[position]}</b>
          <span dir="auto" className={styles.option}>
            {option}
          </span>
        </li>
      ))}
    </ol>
  );
}

type AnswersProps = {
  options: string[];
  counts: number[];
  // 1-based.
  correct: number;
  fitted: string;
};

// The answer shown: each option with how many picked it, and the right one with a tick and a word as well as its colour.
function Answers({ options, counts, correct, fitted }: AnswersProps) {
  const t = useT();
  const ref = useRef<HTMLOListElement>(null);
  useFitText(ref, ROWS_FIT, fitted);
  const most = Math.max(1, ...counts);
  return (
    <ol ref={ref} className={styles.rows}>
      {options.map((option, position) => {
        const right = correct === position + 1;
        return (
          <li
            key={position}
            data-testid={IDS.tile}
            className={right ? `${styles.row} ${styles.right}` : styles.row}
          >
            <b className={styles.letter}>
              {right ? (
                <svg viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="3.5"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M4 13l5 5L20 6"
                  />
                </svg>
              ) : (
                LETTERS[position]
              )}
            </b>
            <span className={styles.option}>
              <span dir="auto">{option}</span>
              {right ? (
                <span data-testid={quizTileCorrectTestId(position)} className={styles.tag}>
                  {correctTag(t)}
                </span>
              ) : null}
            </span>
            <span className={styles.track} aria-hidden="true">
              <i
                className={styles.bar}
                style={{ width: `${((counts[position] ?? 0) / most) * 100}%` }}
              />
            </span>
            <span data-testid={quizTileCountTestId(position)} className={styles.count}>
              {wholeNumber(t, counts[position] ?? 0)}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

// What the question is doing, how many have answered and what the room is waiting for.
function Footer({ live }: { live: QuizLive }) {
  const t = useT();
  const { phase, presenter, gotRight } = live.quiz;
  if (phase === 'waiting') {
    return (
      <div className={styles.foot}>
        <span data-testid={IDS.waiting}>{questionWaiting(t, presenter)}</span>
      </div>
    );
  }
  const open = phase === 'open';
  return (
    <div className={styles.foot}>
      <span data-testid={IDS.status} data-phase={open ? 'open' : 'closed'} className={styles.state}>
        {(phase === 'ready' ? getReady : open ? openState : closedState)(t)}
      </span>
      {phase === 'ready' ? (
        <span>{answersAppear(t)}</span>
      ) : (
        <>
          <span data-testid={IDS.answered} className={styles.answered}>
            <AnswersCount count={live.answered} />
          </span>
          <span className={styles.notes}>
            {gotRight === null ? (
              <span data-testid={IDS.locked} className={styles.locked}>
                {answerShowsLater(t, presenter)}
              </span>
            ) : (
              <span data-testid={IDS.gotRight}>{gotItRight(t, gotRight, live.answered)}</span>
            )}
          </span>
        </>
      )}
    </div>
  );
}
