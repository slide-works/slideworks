import { useState } from 'react';
import type { PollAnswer } from '../../polls/guest/usePollAnswer';
import { useCalmAnnouncement } from '../../polls/guest/useCalmAnnouncement';
import type { PollActivity } from '../../polls/types';
import { useT } from '../../i18n/useT';
import { QUICK_CARD_TEST_IDS } from './testIds';
import { quickChangeHint, quickClosed, quickFinal, quickNoName, quickOpen } from './texts';

// Past this many answers the card has no room to spare for the hint that a tap changes the answer.
const MOST_OPTIONS_WITH_HINT = 4;

export type QuickChoiceFootProps = {
  activity: PollActivity;
  answer: PollAnswer;
  // Percentages are on the card, so the count of answers so far goes with them.
  counted: boolean;
  // This guest has tapped an answer in the round. Without that, a failure is a read's and nothing of theirs was lost.
  tapped: boolean;
  onSendAgain(): void;
};

// Under the answers: what became of this guest's answer, how many the room has, whether it is open, and that a tap
// changes it.
export function QuickChoiceFoot({
  activity,
  answer,
  counted,
  tapped,
  onSendAgain,
}: QuickChoiceFootProps) {
  const t = useT();
  const { state, mine, picks, error, joinedLate } = answer;
  const loading = state === 'loading';
  const open = activity.phase === 'open';
  const answered = answer.tally?.answered ?? null;
  let count: string | null = null;
  if (!open && answered !== null) count = quickFinal(t, answered);
  else if (open && counted && mine !== null && answered !== null)
    count = t('{count, plural, one {# answer so far} other {# answers so far}}', {
      count: answered,
    });
  const announced = useCalmAnnouncement(open && count !== null ? count : '');
  // Said once when the answer goes through. A reconnect goes through 'loading' and back: what was said stays.
  const now = state === 'idle' && mine !== null ? t('Answer sent') : '';
  const [said, setSaid] = useState('');
  if (!loading && said !== now) setSaid(now);

  return (
    <div className="grid gap-1.5 text-[12px] text-(--sw-muted)">
      {state === 'failed' && (
        <div
          role="alert"
          className="grid gap-2 rounded-lg bg-(--sw-bad-soft) px-2.5 py-2 leading-snug text-(--sw-bad-ink)"
        >
          {tapped && <p className="font-semibold">{t('Your answer wasn’t sent.')}</p>}
          <p data-testid={QUICK_CARD_TEST_IDS.failed}>{error ?? t('Something went wrong.')}</p>
          {open && picks.length > 0 && (
            <button
              type="button"
              data-testid={QUICK_CARD_TEST_IDS.sendAgain}
              aria-label={t('Send again: {question}', { question: activity.question })}
              onClick={onSendAgain}
              className="flex min-h-11 items-center justify-center rounded-xl bg-(--sw-accent) px-3 text-[15px] font-bold text-(--sw-on-accent) focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--sw-accent-dark)"
            >
              {t('Send again')}
            </button>
          )}
        </div>
      )}
      {state === 'sending' && (
        <p
          role="status"
          data-testid={QUICK_CARD_TEST_IDS.sending}
          className="text-[13px] font-semibold"
        >
          {t('Sending your answer…')}
        </p>
      )}
      {state === 'idle' && mine !== null && (
        <p
          data-testid={QUICK_CARD_TEST_IDS.sent}
          className="flex items-center gap-1.5 text-[13px] font-semibold text-(--sw-good-ink)"
        >
          <span aria-hidden>✓</span>
          {t('Answer sent')}
        </p>
      )}
      {!open && mine === null && (state === 'idle' || (state === 'failed' && joinedLate)) && (
        <p
          data-testid={joinedLate ? QUICK_CARD_TEST_IDS.joinedLate : QUICK_CARD_TEST_IDS.noAnswer}
          className="rounded-lg bg-(--sw-paper) px-2.5 py-2 leading-snug"
        >
          {joinedLate
            ? t('You joined after this poll closed.')
            : t('You didn’t send an answer for this one.')}
        </p>
      )}
      <div className="flex flex-wrap justify-between gap-x-2">
        {count !== null ? (
          <span data-testid={QUICK_CARD_TEST_IDS.answered}>{count}</span>
        ) : (
          <span data-testid={QUICK_CARD_TEST_IDS.privacy}>{quickNoName(t)}</span>
        )}
        <span data-testid={QUICK_CARD_TEST_IDS.state} className="ml-auto">
          {open ? quickOpen(t) : quickClosed(t)}
        </span>
      </div>
      {state === 'idle' &&
        open &&
        mine !== null &&
        activity.options.length <= MOST_OPTIONS_WITH_HINT && (
          <p className="text-center">{quickChangeHint(t)}</p>
        )}
      <p role="status" className="sr-only">
        {said}
      </p>
      <p aria-live="polite" className="sr-only">
        {announced}
      </p>
    </div>
  );
}
