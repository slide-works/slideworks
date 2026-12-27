import { useEffect, useId, useRef, useState } from 'react';
import { useT } from '../../i18n/useT';
import { CardClock } from '../../time/guest/CardClock';
import { lateAnswer } from '../../time/texts';
import type { PollActivity } from '../types';
import { POLL_CARD_TEST_IDS } from '../testIds';
import { PollConflict } from './PollConflict';
import { PollFoot } from './PollFoot';
import { PollOptions, type PollBars } from './PollOptions';
import { PollOptionsMany } from './PollOptionsMany';
import { PollQueued } from './PollQueued';
import { PollVerdict } from './PollVerdict';
import { OpenAnswerCard } from './OpenAnswerCard';
import { usePollAnswer } from './usePollAnswer';

const samePicks = (a: number[], b: number[]) =>
  a.length === b.length && a.every((pick, i) => pick === b[i]);

// The poll on a guest's phone (V6): its kind, round and question, the options, and under them the foot, or the
// conflict or the queued note in its place, then the verdict once the answer is shown. The options scroll past five and
// the foot stays in view. A phone never shows counts before its guest has answered, whatever the setting; once the
// poll has closed it shows the final result to everyone.
export function PollCard({
  activity,
  presenter,
  code = '',
}: {
  activity: PollActivity;
  presenter: string;
  code?: string;
}) {
  if (activity.answers === 'text' || activity.answers === 'cloud') {
    return <OpenAnswerCard activity={activity} presenter={presenter} code={code} />;
  }
  return <ChoicePollCard activity={activity} presenter={presenter} />;
}

function ChoicePollCard({ activity, presenter }: { activity: PollActivity; presenter: string }) {
  const t = useT();
  const answer = usePollAnswer();
  const questionId = useId();
  const mine = answer.mine?.picks ?? null;
  // Pick several: once an answer is sent the boxes lock until "Change my answer". The edit holds for this round and this
  // answer's revision, so a new accepted answer or a new round locks them again without any reset.
  const editKey = `${activity.round ?? ''}:${answer.mine?.revision ?? 0}`;
  const [editing, setEditing] = useState<string | null>(null);
  const unlocked = editing === editKey;
  const locked =
    activity.pick === 'upTo' && mine !== null && samePicks(answer.picks, mine) && !unlocked;
  const list = useRef<HTMLDivElement>(null);
  // Set by the press, so focus moves only after "Change my answer", never because the key came back to an earlier value.
  const pressed = useRef(false);
  useEffect(() => {
    if (!unlocked) {
      pressed.current = false;
      return;
    }
    if (!pressed.current) return;
    pressed.current = false;
    // The boxes unlock and the button goes: focus moves to the first ticked box, else the first one that can be ticked.
    const root = list.current;
    (
      root?.querySelector<HTMLInputElement>('input:checked:not(:disabled)') ??
      root?.querySelector<HTMLInputElement>('input:not(:disabled)')
    )?.focus();
  }, [unlocked]);
  const change = () => {
    pressed.current = true;
    setEditing(editKey);
    answer.clear();
  };
  // Send ends the edit. The same picks as the answer sent are no change: nothing is sent (the hook would skip it and the
  // guest would wonder), the boxes lock again and the foot says "Answer sent".
  const send = () => {
    setEditing(null);
    if (unlocked && mine !== null && samePicks(answer.picks, mine)) return;
    answer.send();
  };
  const bars: PollBars | null =
    answer.tally?.counts && (mine !== null || activity.phase === 'closed')
      ? { counts: answer.tally.counts, answered: answer.tally.answered }
      : null;
  const options = {
    questionId,
    activity,
    disabled: answer.state === 'loading' || activity.phase !== 'open' || locked || !!answer.late,
    picks: answer.picks,
    mine,
    bars,
    onToggle: answer.toggle,
  };

  let below;
  if (answer.state === 'conflict')
    below = (
      <PollConflict
        activity={activity}
        presenter={presenter}
        elsewhere={answer.elsewhere}
        onSend={answer.send}
        onClear={answer.clear}
      />
    );
  else if (answer.state === 'queued') below = <PollQueued limited={!!activity.clock} />;
  else
    below = (
      <PollFoot
        activity={activity}
        presenter={presenter}
        picks={answer.picks}
        mine={answer.mine}
        answered={answer.tally?.answered ?? null}
        joinedLate={answer.joinedLate}
        state={answer.state}
        error={answer.error}
        onSend={send}
        onClear={change}
        editing={unlocked}
        late={answer.late}
        timed={answer.timed}
      />
    );

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2">
      <article
        data-testid={POLL_CARD_TEST_IDS.card}
        aria-labelledby={questionId}
        className="flex min-h-0 flex-1 flex-col gap-3 rounded-[14px] bg-white [&_button]:scroll-mb-36 [&_input]:scroll-mb-36 p-4 text-[#0f172a] shadow-[0_10px_30px_rgb(0_0_0/.25)]"
      >
        <header className="flex shrink-0 flex-col gap-2">
          <div
            className={`flex items-center justify-between gap-2 text-[10px] font-bold tracking-[.08em] uppercase ${activity.clock ? 'flex-wrap' : ''}`}
          >
            <p
              data-testid={POLL_CARD_TEST_IDS.kind}
              className="rounded-[4px] bg-[#eef2ff] px-1.5 py-0.5 text-[#3730a3]"
            >
              {activity.pick === 'one'
                ? t('Poll · Pick one')
                : t('Poll · Pick up to {max}', { max: activity.max })}
            </p>
            {activity.number > 1 && (
              <p data-testid={POLL_CARD_TEST_IDS.round} className="text-[#475569] normal-case">
                {t('Round {number}', { number: activity.number })}
              </p>
            )}
            {activity.clock && <CardClock key={activity.round} clock={activity.clock} />}
          </div>
          <h2
            id={questionId}
            data-testid={POLL_CARD_TEST_IDS.question}
            className="font-head text-[17px] leading-snug font-bold"
          >
            {activity.question}
          </h2>
        </header>
        <div ref={list} className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
          {activity.pick === 'one' ? (
            <PollOptions {...options} />
          ) : (
            <PollOptionsMany {...options} />
          )}
        </div>
        <div className="flex shrink-0 flex-col gap-2">
          {below}
          <p aria-live="polite" className="sr-only">
            {answer.late
              ? lateAnswer(t)
              : unlocked && activity.pick === 'upTo'
                ? t('You can change your answer now.')
                : ''}
          </p>
          {activity.correct !== null && (
            <PollVerdict correct={activity.correct} options={activity.options} mine={mine} />
          )}
        </div>
      </article>
      <p
        data-testid={POLL_CARD_TEST_IDS.privacy}
        className="flex shrink-0 items-center gap-1.5 px-1 text-[11px] text-(--sw-night-muted)"
      >
        <svg
          aria-hidden
          width="11"
          height="11"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="shrink-0"
        >
          <rect x="5" y="11" width="14" height="10" rx="2" />
          <path d="M8 11V7a4 4 0 0 1 8 0v4" />
        </svg>
        {t('Private: {presenter} sees totals only', { presenter })}
      </p>
    </div>
  );
}
