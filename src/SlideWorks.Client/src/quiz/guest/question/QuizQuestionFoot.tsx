import { useState, type ReactNode } from 'react';
import { useT } from '../../../i18n/useT';
import { questionClosed } from '../../../questions/guest/texts';
import type { QuizScoring } from '../../types';
import type { QuizQuestionRow, QuizTap } from '../quizState';
import {
  answeredAfter,
  answerSent,
  closedAnswered,
  closedNotAnswered,
  firstTapCounts,
  lateAnswer,
  offlineWithLimit,
  quizRefusal,
  sending,
  tapAgain,
} from '../texts';
import type { QuizVerdictState } from './quizVerdict';
import { QUIZ_QUESTION_TEST_IDS as IDS } from './testIds';
import { useHiddenUnder } from './useHiddenUnder';

export type QuizQuestionFootProps = {
  row: QuizQuestionRow;
  presenter: string;
  scoring: QuizScoring;
  tap: QuizTap | null;
  refusal: string | null;
  // Once shown and read.
  verdict: QuizVerdictState | null;
  // The last answer's button, or null while there are no answers.
  lastAnswer: HTMLElement | null;
};

// Amber for a miss, as on a poll: it isn't an error.
const VERDICT_LOOK = {
  right: 'bg-(--sw-good-soft) text-(--sw-good-ink)',
  miss: 'bg-(--sw-warn-soft) text-(--sw-warn-ink)',
  none: 'bg-(--sw-paper) text-(--sw-ink)',
} as const;

const NOTE = 'rounded-lg px-2.5 py-2';

// What the card says under the answers, by row.
export function QuizQuestionFoot({
  row,
  presenter,
  scoring,
  tap,
  refusal,
  verdict,
  lastAnswer,
}: QuizQuestionFootProps) {
  const t = useT();
  const [foot, setFoot] = useState<HTMLDivElement | null>(null);
  const more = useHiddenUnder(lastAnswer, foot);
  const late = (
    <p
      role="alert"
      data-testid={IDS.late}
      className={`${NOTE} bg-(--sw-warn-soft) text-(--sw-warn-ink)`}
    >
      {lateAnswer(t)}
    </p>
  );
  const closed = (words: string) => (
    <p data-testid={IDS.closed} className={`${NOTE} bg-(--sw-paper)`}>
      {words}
    </p>
  );

  function said(): ReactNode {
    switch (row) {
      case 'waiting':
      case 'ready':
        return null;
      case 'open':
        return (
          <p data-testid={IDS.firstTap}>{firstTapCounts(t, presenter, scoring === 'accuracy')}</p>
        );
      case 'sending':
        return <p data-testid={IDS.sending}>{sending(t)}</p>;
      case 'sent':
        return (
          <div className="flex flex-wrap justify-between gap-x-2">
            <p
              data-testid={IDS.sent}
              className="text-[0.8125rem] font-semibold text-(--sw-good-ink)"
            >
              <span aria-hidden>✓ </span>
              {answerSent(t)}
            </p>
            {tap?.elapsedMs != null && (
              <p data-testid={IDS.after}>{answeredAfter(t, tap.elapsedMs / 1000)}</p>
            )}
          </div>
        );
      case 'offline':
        return (
          <p role="status" data-testid={IDS.offline} className={`${NOTE} bg-(--sw-paper)`}>
            {offlineWithLimit(t)}
          </p>
        );
      case 'failed':
        return (
          <p
            role="alert"
            data-testid={IDS.failed}
            className={`${NOTE} bg-(--sw-bad-soft) text-(--sw-bad-ink)`}
          >
            {refusal === null ? tapAgain(t) : quizRefusal(t, 'answer', refusal)}
          </p>
        );
      case 'closedAnswered':
        return closed(closedAnswered(t, presenter));
      case 'closedNotAnswered':
        return closed(closedNotAnswered(t));
      // The phone doesn't know yet whether an answer counts, so it claims nothing about one.
      case 'unknown':
        return closed(questionClosed(t));
      case 'late':
        return late;
      case 'shown':
        // A late answer is said until the next round (C3).
        if (tap?.send !== 'late' && verdict === null) return null;
        return (
          <>
            {tap?.send === 'late' && late}
            {verdict && (
              <p
                data-testid={IDS.verdict}
                className={`rounded-[10px] px-[0.6875rem] py-[0.5625rem] text-[0.8125rem] leading-snug font-semibold ${VERDICT_LOOK[verdict.outcome]}`}
              >
                {verdict.words}
              </p>
            )}
          </>
        );
    }
  }

  const content = said();
  if (content === null) return null;
  // As drawn, the foot stays in view while the card scrolls under it, so a short phone shows that the tap counted and the
  // verdict. With large text on a short screen it would hide the answers, so there it scrolls with them.
  return (
    <div
      ref={setFoot}
      data-testid={IDS.foot}
      // 34rem: 20 px browser text on a 640 px phone is 32rem tall, and doesn't stick.
      className="bottom-0 mt-auto grid gap-[0.4375rem] bg-white py-1 text-xs text-(--sw-muted) [@media(min-height:34rem)]:sticky"
    >
      {/* More answers are under the foot. It takes no tap: that goes to the answer beneath. */}
      {more && (
        <div
          aria-hidden
          data-testid={IDS.more}
          className="pointer-events-none absolute inset-x-0 bottom-full flex h-9 items-end justify-center bg-linear-to-t from-white to-transparent"
        >
          <svg
            width="22"
            height="22"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="rounded-full bg-white text-(--sw-accent-dark) shadow-[0_1px_4px_rgb(0_0_0/.3)]"
          >
            <path d="M12 6v12M7 13l5 5 5-5" />
          </svg>
        </div>
      )}
      {content}
    </div>
  );
}
