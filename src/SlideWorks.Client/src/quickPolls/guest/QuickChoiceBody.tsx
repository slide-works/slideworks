import { useId, useLayoutEffect, useRef, useState, type FC } from 'react';
import { PollConflict } from '../../polls/guest/PollConflict';
import type { PollCardProps } from '../../polls/guest/PollAnswerLive';
import { PollQueued } from '../../polls/guest/PollQueued';
import { usePollAnswer } from '../../polls/guest/usePollAnswer';
import { useT } from '../../i18n/useT';
import { presetWords } from './presetWords';
import { QuickChoiceFoot } from './QuickChoiceFoot';
import { QuickChoiceOption } from './QuickChoiceOption';
import letters from './QuickLetters.module.css';
import { QUICK_CARD_TEST_IDS } from './testIds';
import { quickKind, quickQuestion } from './texts';

const LETTERS = ['A', 'B', 'C', 'D'];

// A quick poll's choice card (yes or no, agree to disagree, A / B / C / D): a tap sends, another tap changes it while
// the poll is open. Percentages show only when the server sends this phone counts.
export const QuickChoiceBody: FC<PollCardProps> = ({ activity, presenter }) => {
  const t = useT();
  const answer = usePollAnswer();
  const questionId = useId();
  const list = useRef<HTMLDivElement>(null);
  const { preset, typed } = activity.quick!;
  const question = quickQuestion(t, activity.question);
  const texts = presetWords(t, preset, typed, activity.options);
  const tiles = preset === 'abcd' && !typed;
  const mine = answer.mine?.picks ?? null;
  const open = activity.phase === 'open';
  const { tally } = answer;
  const counts = tally?.counts && (mine !== null || !open) ? tally.counts : null;
  const shareOf = (position: number) =>
    counts === null
      ? null
      : tally!.answered > 0
        ? Math.round(((counts[position] ?? 0) / tally!.answered) * 100)
        : 0;

  // The card scrolls with the page, where the pinned reactions can lie over what is under the answers: news of an
  // answer that failed, waits or must be asked again is brought into view.
  const foot = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (answer.state === 'failed' || answer.state === 'conflict' || answer.state === 'queued')
      foot.current!.scrollIntoView({ block: 'nearest' });
  }, [answer.state]);

  const [tappedRound, setTappedRound] = useState<string | null>(null);
  const toggle = (position: number) => {
    setTappedRound(activity.round);
    answer.toggle(position);
  };

  // A button that sends or clears goes once it is pressed, so focus moves to the picked answer, or the first.
  const focusAnswer = () => {
    const root = list.current!;
    (root.querySelector<HTMLInputElement>('input:checked') ?? root.querySelector('input'))?.focus();
  };
  const sendAndFocus = () => {
    focusAnswer();
    answer.send();
  };
  const clearAndFocus = () => {
    focusAnswer();
    answer.clear();
  };

  let below;
  if (answer.state === 'conflict')
    below = (
      <div data-testid={QUICK_CARD_TEST_IDS.conflict}>
        <PollConflict
          activity={{ ...activity, question }}
          presenter={presenter}
          elsewhere={answer.elsewhere}
          onSend={sendAndFocus}
          onClear={clearAndFocus}
        />
      </div>
    );
  else
    below = (
      <>
        {answer.state === 'queued' && (
          <div data-testid={QUICK_CARD_TEST_IDS.queued}>
            <PollQueued />
          </div>
        )}
        <QuickChoiceFoot
          activity={{ ...activity, question }}
          answer={answer}
          counted={counts !== null}
          tapped={tappedRound === activity.round}
          onSendAgain={sendAndFocus}
        />
      </>
    );

  return (
    <div data-testid={QUICK_CARD_TEST_IDS.choice} className="flex min-h-0 flex-1 flex-col">
      <article
        aria-labelledby={questionId}
        className="flex min-h-0 flex-1 flex-col gap-3 rounded-[14px] bg-white p-4 text-[#0f172a] shadow-[0_10px_30px_rgb(0_0_0/.25)] [&_button]:scroll-mb-36 [&_input]:scroll-mb-36"
      >
        <header className="flex shrink-0 flex-col gap-2">
          <div className="flex items-center justify-between gap-2 text-[10px] font-bold tracking-[.08em] uppercase">
            <p
              data-testid={QUICK_CARD_TEST_IDS.kind}
              className="rounded-[4px] bg-[#eef2ff] px-1.5 py-0.5 text-[#3730a3]"
            >
              {quickKind(t, preset)}
            </p>
            {activity.number > 1 && (
              <p data-testid={QUICK_CARD_TEST_IDS.round} className="text-[#475569] normal-case">
                {t('Round {number}', { number: activity.number })}
              </p>
            )}
          </div>
          <h2
            id={questionId}
            // Focusable by script only: the sideways hint leaves the focus here when the poll hides it.
            tabIndex={-1}
            data-question-heading
            data-testid={QUICK_CARD_TEST_IDS.question}
            className="font-head text-[17px] leading-snug font-bold [overflow-wrap:anywhere]"
          >
            {question}
          </h2>
        </header>
        <div ref={list} className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
          <div
            data-testid={QUICK_CARD_TEST_IDS.options}
            role="radiogroup"
            aria-labelledby={questionId}
            className={tiles ? letters.grid : 'grid gap-1.5'}
          >
            {texts.map((text, position) => (
              <QuickChoiceOption
                // Options are known by their position, so a tapped radio keeps its focus.
                key={position}
                questionId={questionId}
                position={position}
                text={text}
                // An empty typed answer is sent as its letter, which would otherwise show twice.
                letter={
                  preset === 'abcd' && typed && text !== LETTERS[position]
                    ? LETTERS[position]
                    : undefined
                }
                tile={tiles}
                checked={answer.picks.includes(position)}
                you={mine?.includes(position) ?? false}
                share={shareOf(position)}
                disabled={answer.state === 'loading' || !open}
                onToggle={toggle}
              />
            ))}
          </div>
        </div>
        <div ref={foot} className="flex shrink-0 scroll-mb-36 flex-col gap-2">
          {below}
        </div>
      </article>
    </div>
  );
};
