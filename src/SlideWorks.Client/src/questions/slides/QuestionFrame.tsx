import { useRef, type ComponentType } from 'react';
import { useT } from '../../i18n/useT';
import { Kicker } from '../../slides/blocks/Kicker';
import { useJoin } from '../../slides/JoinContext';
import type { PollScreen } from '../../slides/PollContext';
import { useMarkPollSlide } from '../../slides/PollScreenLive';
import type { Slots } from '../../slides/slots';
import { useFitText, type FitBudget } from '../../slides/useFitText';
import type { QuestionAsk } from '../types';
import { AnswersCount } from './AnswersCount';
import { BODIES, type QuestionBodyProps } from './bodies';
import styles from './QuestionFrame.module.css';
import { QUESTION_SLIDE_TEST_IDS as IDS } from './testIds';
import { closedState, hiddenNote, notOpenState, openState, roundNumber } from './texts';
import { useQuestionScreen } from './useQuestionScreen';

// Up to 120 characters on at most two lines, as the poll's question.
const QUESTION_FIT: FitBudget = { start: 60, floor: 40, lines: 2, lineHeight: 1.12 };

type QuestionLayout = QuestionAsk['type'] | 'grid' | 'guess' | 'pin';

const STATES: Record<PollScreen['phase'], typeof openState> = {
  draft: notOpenState,
  open: openState,
  closed: closedState,
};

export type QuestionFrameProps<L extends QuestionLayout> = {
  layout: L;
  slots: Slots[L];
  // Left out, the slide draws none.
  kicker?: string;
  // What the footer says the numbers are. Hidden results say when they show instead.
  note?: string;
};

// The slide of every question type (SW-10, C7): the join pill while the deck is live, the kicker, the question, the
// type's body from BODIES and, with live data, the state, the answer count, the note and the round.
export function QuestionFrame<L extends QuestionAsk['type']>(props: QuestionFrameProps<L>) {
  const screen = useQuestionScreen(props.layout, props.slots);
  return <QuestionFrameView {...props} screen={screen} />;
}

// The frame around a live screen its caller read.
export function QuestionFrameView<L extends QuestionLayout>(
  props: QuestionFrameProps<L> & { screen: PollScreen | null },
) {
  const { layout, slots, kicker, note, screen } = props;
  const t = useT();
  const joined = useJoin();
  useMarkPollSlide();
  const questionRef = useRef<HTMLHeadingElement>(null);
  useFitText(questionRef, QUESTION_FIT, slots.question);

  const hidden = screen !== null && screen.phase === 'open' && screen.counts === null;
  const Body = BODIES[layout] as ComponentType<QuestionBodyProps<L>> | undefined;

  return (
    <div data-testid={`layout-${layout}`} className={`sw-layout ${styles.frame}`}>
      <div data-testid={IDS.slide} className="contents">
        {joined?.live ? (
          <p data-testid={IDS.join} className={styles.join}>
            {joined.join.hostLabel} · <b>{joined.join.codeLabel}</b>
          </p>
        ) : null}
        <Kicker testId={IDS.kicker} text={kicker} />
        <h2 ref={questionRef} dir="auto" data-testid={IDS.question} className={styles.question}>
          {slots.question}
        </h2>
        <div className={`sw-body ${styles.body}`}>
          {Body === undefined ? null : <Body slots={slots} screen={screen} hidden={hidden} />}
        </div>
        {screen === null ? null : (
          <div className={styles.foot}>
            <span data-testid={IDS.state} data-phase={screen.phase} className={styles.state}>
              {STATES[screen.phase](t)}
            </span>
            {screen.phase === 'draft' ? null : (
              <span data-testid={IDS.answered} className={styles.answered}>
                <AnswersCount count={screen.answered} />
              </span>
            )}
            <span className={styles.notes}>
              {hidden ? (
                <span data-testid={IDS.hiddenNote} className={styles.hiddenNote}>
                  <svg viewBox="0 0 10 12" aria-hidden="true">
                    <path
                      fill="currentColor"
                      d="M2 5V3.5a3 3 0 0 1 6 0V5h.5A1.5 1.5 0 0 1 10 6.5v4A1.5 1.5 0 0 1 8.5 12h-7A1.5 1.5 0 0 1 0 10.5v-4A1.5 1.5 0 0 1 1.5 5zm1.3 0h3.4V3.5a1.7 1.7 0 0 0-3.4 0z"
                    />
                  </svg>
                  {hiddenNote(t)}
                </span>
              ) : note === undefined ? null : (
                <span data-testid={IDS.note}>{note}</span>
              )}
              {screen.number > 1 ? (
                <span data-testid={IDS.round}>{roundNumber(t, screen.number)}</span>
              ) : null}
            </span>
          </div>
        )}
      </div>
    </div>
  );
}
