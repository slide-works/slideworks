import { useEffect, useLayoutEffect, useRef, useState, type FocusEvent } from 'react';
import { flushSync } from 'react-dom';
import { useCalmAnnouncement } from '../../polls/guest/useCalmAnnouncement';
import { useT } from '../../i18n/useT';
import type { QuestionCardProps } from '../../questions/guest/QuestionCard';
import {
  answeredElsewhere,
  answerSent,
  answersSoFar,
  changeAnswer,
  changeAnswerLabel,
  clear,
  clearLabel,
  notSent,
  questionChanged,
  questionErrorText,
  roomAverage,
  sendAgain,
  sendAgainLabel,
  sendAnswer,
  sendAnswerLabel,
  sendingAnswer,
  sendIt,
  sendItLabel,
} from '../../questions/guest/texts';
import { QUICK_CARD_TEST_IDS as IDS } from './testIds';
import {
  quickClosed,
  quickFinal,
  quickNoName,
  quickOffline,
  quickOpen,
  quickQuestion,
} from './texts';

export type QuickRatingNumberFootProps = Pick<
  QuestionCardProps,
  'view' | 'status' | 'presenter' | 'onSend' | 'onClear'
> & {
  // There is a Send button and Change my answer.
  sends: boolean;
  onFocusAnswer(foot: HTMLElement): void;
  onChangeAnswer(): void;
};

const BUTTON =
  'flex min-h-11 items-center justify-center rounded-xl px-3 py-1 font-bold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--sw-accent-dark) disabled:cursor-default';
const PRIMARY = `${BUTTON} bg-(--sw-accent) text-[0.9375rem] text-(--sw-on-accent) disabled:bg-(--sw-grid) disabled:text-(--sw-muted)`;
const GHOST = `${BUTTON} border-[1.5px] border-(--sw-grid) bg-(--sw-paper) text-[0.84rem] text-(--sw-ink)`;
const PROBLEM =
  'grid gap-2 rounded-lg bg-(--sw-bad-soft) px-2.5 py-2 leading-snug text-(--sw-bad-ink)';

// The 409's question, which takes the focus when it appears, so a screen reader reads it once.
function Conflict({ text }: { text: string }) {
  const message = useRef<HTMLParagraphElement>(null);
  useEffect(() => message.current?.focus(), []);
  return (
    <p ref={message} tabIndex={-1} className="font-semibold leading-snug outline-none">
      {text}
    </p>
  );
}

// Under the stars or the number: what became of this guest's answer, the buttons that go with it, what the room has,
// and whether the poll is open.
export function QuickRatingNumberFoot({
  view,
  status,
  presenter,
  onSend,
  onClear,
  sends,
  onFocusAnswer,
  onChangeAnswer,
}: QuickRatingNumberFootProps) {
  const t = useT();
  const { state, activity, mine, tally, failure, readRefusal, ready, locked } = view;
  const question = quickQuestion(t, activity.question);
  const open = activity.phase === 'open';
  const foot = useRef<HTMLDivElement>(null);

  // The card scrolls with the page, where the pinned reactions can lie over what is under the input: news of an
  // answer that failed, waits or must be asked again is brought into view.
  useLayoutEffect(() => {
    if (state === 'failed' || state === 'conflict' || state === 'queued')
      foot.current!.scrollIntoView({ block: 'nearest' });
  }, [state]);

  // A focused button may be gone in the next state (a reconnect, the poll closing): the focus then goes to the foot
  // instead of falling to the page.
  const focused = useRef<Element | null>(null);
  useLayoutEffect(() => {
    if (focused.current === null || focused.current.isConnected) return;
    focused.current = null;
    foot.current!.focus({ preventScroll: true });
  });
  const onBlur = ({ target }: FocusEvent) => {
    queueMicrotask(() => {
      if (target.isConnected && focused.current === target) focused.current = null;
    });
  };

  // The room's numbers show beside an answer that counts, or once the poll has closed, and only when they are sent.
  // A change on its way keeps them, as a choice does.
  const changing = (state === 'loading' || state === 'sending') && mine !== null;
  const counted = !open || state === 'sent' || changing;
  const average = counted ? (tally?.room?.[0] ?? null) : null;
  const answered = tally?.answered ?? null;
  let count: string | null = null;
  if (!open && answered !== null) count = quickFinal(t, answered);
  else if (counted && mine !== null && activity.roomSeesCounts && answered !== null)
    count = answersSoFar(t, answered);
  const announced = useCalmAnnouncement(open && count !== null ? count : '');

  const conflictText = view.elsewhere ? answeredElsewhere(t) : questionChanged(t, presenter);
  const waitingText = status === 'live' ? sendingAnswer(t) : quickOffline(t);
  const noAnswer =
    !open &&
    mine === null &&
    state !== 'loading' &&
    state !== 'sending' &&
    state !== 'failed' &&
    state !== 'queued' &&
    state !== 'conflict';

  // Said from a region that is always there. A reconnect goes through 'loading' and back: what was said stays.
  let now = '';
  if (state === 'sent') now = answerSent(t);
  else if (state === 'sending') now = sendingAnswer(t);
  else if (state === 'queued') now = waitingText;
  else if (!open) now = quickClosed(t);
  const [said, setSaid] = useState('');
  if (state !== 'loading' && said !== now) setSaid(now);

  const button = (
    testId: string,
    look: string,
    text: string,
    label: string,
    onClick: () => void,
  ) => (
    <button
      key={testId}
      type="button"
      data-testid={testId}
      aria-label={label}
      disabled={testId !== IDS.change && testId !== IDS.clear && !ready}
      onClick={({ currentTarget }) => {
        // Safari doesn't focus a tapped button, and only the focus on a button is rescued when it goes.
        currentTarget.focus({ preventScroll: true });
        onClick();
      }}
      className={look}
    >
      {text}
    </button>
  );
  const andFocus = (act: () => void) => () => {
    onFocusAnswer(foot.current!);
    act();
  };
  // Clear puts the answer that counts back, so the focus follows once it shows.
  const clearAndFocus = () => {
    flushSync(onClear);
    onFocusAnswer(foot.current!);
  };
  const change =
    sends &&
    button(IDS.change, GHOST, changeAnswer(t), changeAnswerLabel(t, question), onChangeAnswer);

  return (
    <div
      ref={foot}
      tabIndex={-1}
      onFocus={(event) => (focused.current = event.target)}
      onBlur={onBlur}
      className="grid scroll-mb-36 content-start gap-1.5 text-[0.75rem] text-(--sw-muted) outline-none"
    >
      {state === 'loading' && readRefusal && (
        <div role="alert" className={PROBLEM}>
          <p data-testid={IDS.failed}>{questionErrorText(readRefusal, t)}</p>
        </div>
      )}
      {state === 'choosing' &&
        sends &&
        button(IDS.send, PRIMARY, sendAnswer(t), sendAnswerLabel(t, question), andFocus(onSend))}
      {state === 'sending' && (
        <p data-testid={IDS.sending} className="text-[0.8125rem] font-semibold">
          {sendingAnswer(t)}
        </p>
      )}
      {state === 'queued' && (
        <>
          <p
            data-testid={IDS.queued}
            className="rounded-lg bg-(--sw-warn-soft) px-2.5 py-2 text-[0.8125rem] leading-snug font-semibold text-(--sw-warn-ink)"
          >
            {waitingText}
          </p>
          {change}
        </>
      )}
      {state === 'conflict' && (
        <div
          data-testid={IDS.conflict}
          className="grid gap-2 rounded-xl bg-(--sw-warn-soft) px-3 py-2.5 text-[0.8125rem] text-(--sw-warn-ink)"
        >
          <Conflict text={conflictText} />
          {button(IDS.sendIt, PRIMARY, sendIt(t), sendItLabel(t, question), andFocus(onSend))}
          {button(IDS.clear, GHOST, clear(t), clearLabel(t, question), clearAndFocus)}
        </div>
      )}
      {state === 'failed' && (
        <div role="alert" className={PROBLEM}>
          <p className="font-semibold">{notSent(t)}</p>
          <p data-testid={IDS.failed}>{questionErrorText(failure!, t)}</p>
          {!locked &&
            button(
              IDS.sendAgain,
              PRIMARY,
              sendAgain(t),
              sendAgainLabel(t, question),
              andFocus(onSend),
            )}
        </div>
      )}
      {(state === 'sent' || state === 'closedSent') && (
        <>
          <p
            data-testid={IDS.sent}
            className="flex items-center gap-1.5 text-[0.8125rem] font-semibold text-(--sw-good-ink)"
          >
            <span aria-hidden>✓</span>
            {answerSent(t)}
          </p>
          {state === 'sent' && change}
        </>
      )}
      {noAnswer && (
        <p
          data-testid={state === 'joinedLate' ? IDS.joinedLate : IDS.noAnswer}
          className="rounded-lg bg-(--sw-paper) px-2.5 py-2 leading-snug"
        >
          {state === 'joinedLate'
            ? t('You joined after this poll closed.')
            : t('You didn’t send an answer for this one.')}
        </p>
      )}
      {average !== null && (
        <p data-testid={IDS.results} className="text-[0.9375rem] font-bold text-[#1e3a8a]">
          {roomAverage(t, average)}
        </p>
      )}
      <div className="flex flex-wrap justify-between gap-x-2">
        {count !== null ? (
          <span data-testid={IDS.answered}>{count}</span>
        ) : (
          <span data-testid={IDS.privacy}>{quickNoName(t)}</span>
        )}
        <span data-testid={IDS.state} className="ml-auto">
          {open ? quickOpen(t) : quickClosed(t)}
        </span>
      </div>
      <p role="status" className="sr-only">
        {said}
      </p>
      <p aria-live="polite" className="sr-only">
        {announced}
      </p>
    </div>
  );
}
