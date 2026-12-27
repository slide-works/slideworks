import { useLayoutEffect, useRef, useState, type FocusEvent, type ReactNode } from 'react';
import type { AudienceStatus } from '../../guest/useAudience';
import { useT } from '../../i18n/useT';
import { useCalmAnnouncement } from '../../polls/guest/useCalmAnnouncement';
import { LateNote } from '../../time/guest/LateNote';
import { GUEST_CLOCK_TEST_IDS } from '../../time/testIds';
import { lateAnswer, offlineWithLimit } from '../../time/texts';
import { questionWords } from './inputs';
import type { QuestionAnswerView } from './questionAnswerSession';
import { QUESTION_CARD_TEST_IDS as IDS } from './testIds';
import {
  answersCount,
  answeredElsewhere,
  answersSoFar,
  answerSent,
  canChangeNow,
  changeAnswer,
  changeAnswerLabel,
  changeLater,
  clear,
  clearLabel,
  joinedLate,
  neverSent,
  noAnswer,
  notOpenYet,
  notSent,
  offlineKept,
  questionChanged,
  questionClosed,
  questionErrorText,
  resultsLater,
  sendAgain,
  sendAgainLabel,
  sendAnswer,
  sendAnswerLabel,
  sendingAnswer,
  sendIt,
  sendItLabel,
} from './texts';

export type QuestionFootProps = {
  view: QuestionAnswerView;
  // A queued answer says "offline" only when the phone is.
  status: AudienceStatus;
  presenter: string;
  // The input's line while choosing, such as "2 of 4 rated".
  progress: string;
  onSend(): void;
  onClear(): void;
  onEdit(): void;
};

const BUTTON =
  'flex min-h-11 items-center justify-center rounded-xl px-3 py-1 font-bold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--sw-accent-dark) disabled:cursor-default';
const PRIMARY = `${BUTTON} bg-(--sw-accent) text-[0.9375rem] text-(--sw-on-accent) disabled:bg-(--sw-grid) disabled:text-(--sw-muted)`;
const GHOST = `${BUTTON} border-[1.5px] border-(--sw-grid) bg-(--sw-paper) text-[0.84rem] text-(--sw-ink)`;

function Note({ testId, children }: { testId: string; children: ReactNode }) {
  return (
    <p data-testid={testId} className="rounded-lg bg-(--sw-paper) px-2.5 py-2 leading-snug">
      {children}
    </p>
  );
}

function Problem({ children }: { children: ReactNode }) {
  return (
    <div
      role="alert"
      className="grid gap-2 rounded-lg bg-(--sw-bad-soft) px-2.5 py-2 leading-snug text-(--sw-bad-ink)"
    >
      {children}
    </div>
  );
}

// What the card says under the input, one row of C8's table for each state, and the buttons that go with it.
export function QuestionFoot({
  view,
  status,
  presenter,
  progress,
  onSend,
  onClear,
  onEdit,
}: QuestionFootProps) {
  const t = useT();
  const { state, activity, mine, tally, failure, readRefusal, ready, locked, late } = view;
  const question = activity.question;
  const answered = tally?.answered ?? null;
  const conflictText = view.elsewhere ? answeredElsewhere(t) : questionChanged(t, presenter);
  const limited = !!activity.clock;
  const away = limited ? offlineWithLimit(t) : offlineKept(t);
  const offline = status === 'live' ? sendingAnswer(t) : away;
  const partDone = questionWords(activity.ask!).partDone(t);

  // While a send or a re-read is out the foot keeps its height, so a scrolled card doesn't move and then move back.
  const foot = useRef<HTMLDivElement>(null);
  const height = useRef(0);
  const waiting = state === 'loading' || state === 'sending';
  useLayoutEffect(() => {
    const box = foot.current!;
    box.style.minHeight = waiting ? `${height.current}px` : '';
    if (!waiting) height.current = box.offsetHeight;
  });

  // A focused button may be gone in the next state (a tap, a reconnect, the question closing): the focus then goes to
  // the foot instead of falling to the page.
  const focused = useRef<Element | null>(null);
  useLayoutEffect(() => {
    if (focused.current === null || focused.current.isConnected) return;
    focused.current = null;
    foot.current!.focus({ preventScroll: true });
  });
  const onBlur = ({ target }: FocusEvent) => {
    // Once the commit is over: a button still there was left by the guest, so there is nothing to rescue.
    queueMicrotask(() => {
      if (target.isConnected && focused.current === target) focused.current = null;
    });
  };

  const said: Record<QuestionAnswerView['state'], string> = {
    loading: '',
    notOpen: notOpenYet(t, presenter),
    choosing: mine === null ? '' : canChangeNow(t),
    sending: sendingAnswer(t),
    queued: offline,
    conflict: conflictText,
    // The problem box is an alert of its own.
    failed: '',
    sent: answerSent(t),
    closedSent: questionClosed(t),
    closedPartDone: `${questionClosed(t)} ${partDone}`,
    closedNotSent: `${questionClosed(t)} ${neverSent(t)}`,
    closedUntouched: noAnswer(t),
    joinedLate: joinedLate(t),
  };

  // A reconnect goes through 'loading' and back: what was said stays, so it isn't said again.
  const now = {
    state: late ? lateAnswer(t) : said[state],
    count: state === 'sent' && answered !== null ? answersSoFar(t, answered) : '',
  };
  const [heard, setHeard] = useState({ state: '', count: '' });
  if (state !== 'loading' && (heard.state !== now.state || heard.count !== now.count))
    setHeard(now);
  const counting = useCalmAnnouncement(heard.count);

  const closed = (
    <p data-testid={IDS.closed} className="flex flex-wrap justify-between gap-x-2">
      <span>{questionClosed(t)}</span>
      {answered !== null && <span>{answersCount(t, answered)}</span>}
    </p>
  );
  const button = (
    testId: string,
    look: string,
    text: string,
    label: string,
    onClick: () => void,
    disabled = false,
  ) => (
    <button
      key={testId}
      type="button"
      data-testid={testId}
      aria-label={label}
      disabled={disabled}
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
  const change = button(IDS.change, GHOST, changeAnswer(t), changeAnswerLabel(t, question), onEdit);

  const lines: Record<QuestionAnswerView['state'], () => ReactNode> = {
    loading: () =>
      readRefusal && (
        <Problem>
          <p data-testid={IDS.refused}>{questionErrorText(readRefusal, t)}</p>
        </Problem>
      ),
    notOpen: () => <Note testId={IDS.notOpen}>{notOpenYet(t, presenter)}</Note>,
    choosing: () => (
      <>
        <div className="flex flex-wrap justify-between gap-x-2">
          <span data-testid={IDS.progress}>{progress}</span>
          <span>{changeLater(t)}</span>
        </div>
        {button(IDS.send, PRIMARY, sendAnswer(t), sendAnswerLabel(t, question), onSend, !ready)}
      </>
    ),
    sending: () => (
      <p data-testid={IDS.sending} className="text-[0.8125rem] font-semibold">
        {sendingAnswer(t)}
      </p>
    ),
    queued: () => (
      <>
        <Note testId={IDS.queued}>
          {limited && status !== 'live' ? (
            <span data-testid={GUEST_CLOCK_TEST_IDS.offline}>{offline}</span>
          ) : (
            offline
          )}
        </Note>
        {change}
      </>
    ),
    conflict: () => (
      <>
        <Note testId={IDS.conflict}>{conflictText}</Note>
        {button(IDS.sendIt, PRIMARY, sendIt(t), sendItLabel(t, question), onSend, !ready)}
        {button(IDS.clear, GHOST, clear(t), clearLabel(t, question), onClear)}
      </>
    ),
    failed: () => (
      <>
        {activity.phase === 'closed' && closed}
        <Problem>
          <p className="font-semibold">{notSent(t)}</p>
          <p data-testid={IDS.failed}>{questionErrorText(failure!, t)}</p>
          {!locked &&
            button(
              IDS.sendAgain,
              PRIMARY,
              sendAgain(t),
              sendAgainLabel(t, question),
              onSend,
              !ready,
            )}
        </Problem>
      </>
    ),
    sent: () => (
      <>
        <p data-testid={IDS.sent} className="text-[0.8125rem] font-semibold text-(--sw-good-ink)">
          <span aria-hidden>✓ </span>
          {answerSent(t)}
        </p>
        {answered !== null && <p data-testid={IDS.answered}>{answersSoFar(t, answered)}</p>}
        {activity.results === 'afterClose' && !activity.roomSeesCounts && (
          <Note testId={IDS.resultsLater}>{resultsLater(t, presenter)}</Note>
        )}
        {change}
      </>
    ),
    closedSent: () => closed,
    closedPartDone: () => (
      <>
        {closed}
        <Note testId={IDS.notSent}>{partDone}</Note>
      </>
    ),
    closedNotSent: () => (
      <>
        {closed}
        <Note testId={IDS.notSent}>{neverSent(t)}</Note>
      </>
    ),
    closedUntouched: () => <Note testId={IDS.noAnswer}>{noAnswer(t)}</Note>,
    joinedLate: () => <Note testId={IDS.joinedLate}>{joinedLate(t)}</Note>,
  };

  return (
    <div
      ref={foot}
      tabIndex={-1}
      onFocus={(event) => (focused.current = event.target)}
      onBlur={onBlur}
      data-testid={IDS.foot}
      className="grid content-start gap-[0.4375rem] text-[0.75rem] text-(--sw-muted) outline-none"
    >
      {late ? (
        <>
          {activity.phase === 'closed' && closed}
          <LateNote />
        </>
      ) : (
        lines[state]()
      )}
      <p role="status" data-testid={IDS.announce} className="sr-only">
        {heard.state}
      </p>
      <p aria-live="polite" className="sr-only">
        {counting}
      </p>
    </div>
  );
}
