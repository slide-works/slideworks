import { useId, useLayoutEffect, useRef, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { useT } from '../../i18n/useT';
import type { QuestionCardProps } from '../../questions/guest/QuestionCard';
import { QuickRatingNumberFoot } from './QuickRatingNumberFoot';
import { QUICK_CARD_TEST_IDS } from './testIds';
import { quickKind, quickQuestion } from './texts';

export type QuickRatingNumberCardProps = QuestionCardProps & {
  testId: string;
  // Number has a Send button and Change my answer; a star sends itself and another star changes it.
  sends: boolean;
  // The stars or the number's field, named by the question's id.
  children(questionId: string): ReactNode;
};

// The card a Rating and a Number share: the kind, the round and the question, the answer's input and the foot. It
// scrolls with the page, or in its own box in the space under the slide (scroll), as a question's card does. A new
// question or round (view.question) is a new card, at the top.
export function QuickRatingNumberCard({
  testId,
  sends,
  children,
  scroll = 'own',
  ...card
}: QuickRatingNumberCardProps) {
  const t = useT();
  const questionId = useId();
  const { view } = card;
  const { activity } = view;
  const page = scroll === 'page';

  const box = useRef<HTMLDivElement>(null);
  const shown = useRef<number>(undefined);
  useLayoutEffect(() => {
    if (shown.current === view.question) return;
    shown.current = view.question;
    if (page && box.current!.getBoundingClientRect().top < 0) box.current!.scrollIntoView();
  }, [view.question, page]);

  // A button that sends or clears goes once it is pressed, so focus moves first: to the picked star or the first, else to
  // the foot, which opens no keyboard.
  const input = useRef<HTMLDivElement>(null);
  const focusAnswer = (foot: HTMLElement) => {
    const root = input.current!;
    const star =
      root.querySelector<HTMLElement>('input[type="radio"]:checked') ??
      root.querySelector<HTMLElement>('input[type="radio"]');
    (star ?? foot).focus({ preventScroll: true });
  };
  // The field is unlocked before it takes the focus, so a phone opens its keyboard.
  const change = () => {
    flushSync(card.onEdit);
    input.current!.querySelector('input')!.focus();
  };

  return (
    <div
      key={view.question}
      ref={box}
      data-testid={testId}
      className={page ? 'flex flex-1 scroll-mt-16 flex-col' : 'relative min-h-60 flex-1'}
    >
      <div className={`flex flex-col ${page ? 'flex-1' : 'absolute inset-0 overflow-y-auto'}`}>
        <article
          aria-labelledby={questionId}
          className="flex shrink-0 grow flex-col gap-3 rounded-[14px] bg-white px-[min(1rem,16px)] py-4 text-[#0f172a] shadow-[0_10px_30px_rgb(0_0_0/.25)] [overflow-wrap:anywhere] [&_button]:scroll-mb-36 [&_input]:scroll-mb-36"
        >
          <header className="flex flex-col gap-2">
            <div className="flex flex-wrap items-center justify-between gap-2 text-[0.625rem] font-bold tracking-[.08em] uppercase">
              <p
                data-testid={QUICK_CARD_TEST_IDS.kind}
                className="rounded-[4px] bg-[#eef2ff] px-1.5 py-0.5 text-[#3730a3]"
              >
                {quickKind(t, activity.quick!.preset)}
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
              dir="auto"
              className="font-head text-start text-[1.0625rem] leading-snug font-bold"
            >
              {quickQuestion(t, activity.question)}
            </h2>
          </header>
          <div ref={input} className="grow">
            {children(questionId)}
          </div>
          <QuickRatingNumberFoot
            {...card}
            sends={sends}
            onFocusAnswer={focusAnswer}
            onChangeAnswer={change}
          />
        </article>
      </div>
    </div>
  );
}
