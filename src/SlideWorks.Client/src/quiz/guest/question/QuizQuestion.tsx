import { useId, useState } from 'react';
import { useT } from '../../../i18n/useT';
import type { PollActivity } from '../../../polls/types';
import { CardClock } from '../../../time/guest/CardClock';
import { readyClock } from '../../readyClock';
import type { QuizActivity, QuizGuest } from '../../types';
import type { QuizQuestionRow, QuizTap } from '../quizState';
import {
  changeMyName,
  falseAnswer,
  pickOneKicker,
  trueAnswer,
  trueFalseKicker,
  willStartClock,
} from '../texts';
import { QuizAnswers } from './QuizAnswers';
import { QuizQuestionFoot } from './QuizQuestionFoot';
import { QuizReadyCount } from './QuizReadyCount';
import { quizVerdict } from './quizVerdict';
import { QUIZ_QUESTION_TEST_IDS as IDS } from './testIds';

export type QuizQuestionProps = {
  row: QuizQuestionRow;
  // The question, its answers, `correct` once shown, the open round's `clock`, and `quiz` for readyClock and scoring.
  activity: PollActivity & { quiz: QuizActivity };
  presenter: string;
  // The tap on this round, or null. In 'failed' it is the one that was undone.
  tap: QuizTap | null;
  // The server's code for a 'failed' tap, or null when it got no answer.
  refusal: string | null;
  // The guest's points and place as read for this state, or null until that read lands.
  standing: QuizGuest | null;
  onChoose(pick: number): void;
  onChangeName(): void;
};

// The answer this card marks as the guest's: none once it was undone or came too late, nor while the phone can't tell.
function mineOf(row: QuizQuestionRow, tap: QuizTap | null, standing: QuizGuest | null) {
  if (row === 'shown') {
    if (standing !== null) return standing.answer?.pick ?? null;
    return tap?.send === 'sent' ? tap.pick : null;
  }
  if (tap === null || row === 'unknown' || tap.send === 'failed' || tap.send === 'late')
    return null;
  return tap.pick;
}

// A question on a guest's phone, from waiting to the shown answer (C11).
export function QuizQuestion({
  row,
  activity,
  presenter,
  tap,
  refusal,
  standing,
  onChoose,
  onChangeName,
}: QuizQuestionProps) {
  const t = useT();
  const headingId = useId();
  const { quiz, clock } = activity;
  const trueFalse = quiz.kind === 'true-false';
  // A true-or-false question's options are two empty strings: the reader's words go in them.
  const answers =
    trueFalse && activity.options.length === 2 ? [trueAnswer(t), falseAnswer(t)] : activity.options;
  const ready = row === 'ready' ? readyClock(quiz) : null;
  // Nothing says which answer is right before the answer is shown.
  const correct = row === 'shown' ? activity.correct : null;
  const taken = tap !== null && tap.send !== 'failed';
  const locked = taken || (row !== 'open' && row !== 'offline' && row !== 'failed');
  const verdict =
    correct !== null && standing !== null ? quizVerdict(t, correct, answers, standing) : null;

  // Read out once for a round's outcome: not again for a new place in the room or another language.
  const outcome = verdict && `${activity.round}/${verdict.outcome}`;
  const [said, setSaid] = useState<{ outcome: string; words: string } | null>(null);
  if (verdict && outcome !== said?.outcome) setSaid({ outcome: outcome!, words: verdict.words });

  return (
    <div data-testid={IDS.root} data-state={row} className="flex flex-1 flex-col gap-[0.5625rem]">
      <div className="flex flex-wrap items-center gap-2 text-[0.625rem] font-bold tracking-[.08em] uppercase">
        <p
          data-testid={IDS.kicker}
          className="rounded-[4px] bg-[#eef2ff] px-1.5 py-0.5 text-[#3730a3]"
        >
          {trueFalse ? trueFalseKicker(t) : pickOneKicker(t)}
        </p>
        {clock && <CardClock key={activity.round} clock={clock} />}
      </div>
      <h2
        id={headingId}
        data-testid={IDS.heading}
        className="font-head text-[1.0625rem] leading-snug font-bold"
      >
        {activity.question}
      </h2>
      {row === 'waiting' ? (
        <>
          <p
            data-testid={IDS.willStart}
            className="flex flex-1 items-center justify-center text-center text-[0.84375rem] text-(--sw-muted)"
          >
            {willStartClock(t, presenter)}
          </p>
          <button
            type="button"
            data-testid={IDS.change}
            onClick={onChangeName}
            className="min-h-11 rounded-xl border-[1.5px] border-(--sw-grid) bg-(--sw-paper) px-3 text-[0.84375rem] font-bold"
          >
            {changeMyName(t)}
          </button>
        </>
      ) : row === 'ready' ? (
        ready && <QuizReadyCount key={ready.closesAt} clock={ready} />
      ) : (
        <QuizAnswers
          headingId={headingId}
          answers={answers}
          mine={mineOf(row, tap, standing)}
          correct={correct === null ? null : correct - 1}
          locked={locked}
          onChoose={onChoose}
        />
      )}
      <QuizQuestionFoot
        row={row}
        presenter={presenter}
        scoring={quiz.scoring}
        tap={tap}
        refusal={refusal}
        verdict={verdict}
      />
      <p aria-live="polite" data-testid={IDS.announce} className="sr-only">
        {row === 'shown' && said?.outcome.startsWith(`${activity.round}/`) ? said.words : ''}
      </p>
    </div>
  );
}
