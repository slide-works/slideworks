import { useId, useRef } from 'react';
import { useT } from '../../../i18n/useT';
import { answerLabel, correctTag, youTag } from '../texts';
import { QUIZ_QUESTION_TEST_IDS as IDS } from './testIds';
import { useFocusHandOn } from './useFocusHandOn';

export type QuizAnswersProps = {
  // The question's heading, which names the group.
  headingId: string;
  // The answers' texts, in order.
  answers: string[];
  // This guest's answer, 0-based, or null.
  mine: number | null;
  // The right answer, 0-based, or null until it is shown.
  correct: number | null;
  // No tap counts any more.
  locked: boolean;
  onChoose(pick: number): void;
  // Given the last answer's button, and null when it goes.
  lastRef(node: HTMLButtonElement | null): void;
};

const TAG = 'rounded-[4px] px-[0.3125rem] py-1 text-[0.59375rem] leading-none font-bold uppercase';

// The answers as buttons, each with its letter and full text. A locked one stays focusable, so a keyboard keeps its
// place: it is marked aria-disabled and its tap does nothing.
export function QuizAnswers({
  headingId,
  answers,
  mine,
  correct,
  locked,
  onChoose,
  lastRef,
}: QuizAnswersProps) {
  const t = useT();
  const id = useId();
  const group = useRef<HTMLDivElement>(null);
  useFocusHandOn(group);
  return (
    <div
      ref={group}
      role="group"
      aria-labelledby={headingId}
      data-testid={IDS.answers}
      className="flex flex-col gap-1.5"
    >
      {answers.map((text, position) => {
        const chosen = mine === position;
        const right = correct === position;
        const look = right
          ? 'border-(--sw-good)'
          : chosen
            ? 'border-(--sw-accent)'
            : 'border-(--sw-grid)';
        const described = [chosen && `${id}-you`, right && `${id}-correct`].filter(Boolean);
        return (
          <button
            // Answers are known by their position, which keeps the tapped button and its focus.
            key={position}
            ref={position === answers.length - 1 ? lastRef : undefined}
            type="button"
            data-testid={IDS.answer(position)}
            aria-label={answerLabel(t, String.fromCharCode(65 + position), text)}
            aria-describedby={described.length > 0 ? described.join(' ') : undefined}
            aria-pressed={chosen}
            aria-disabled={locked}
            onClick={() => {
              if (!locked) onChoose(position);
            }}
            className={`flex min-h-11 w-full scroll-mb-28 flex-wrap items-center gap-x-2.5 gap-y-1 rounded-[10px] border-[1.5px] px-[0.6875rem] py-[0.4375rem] text-left text-[0.84375rem] leading-tight font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--sw-accent) ${look} ${chosen ? 'bg-[color-mix(in_srgb,var(--sw-accent)_5%,var(--sw-card))]' : 'bg-(--sw-card)'} ${locked && !chosen && !right ? 'opacity-60' : ''} ${locked ? 'cursor-default' : 'cursor-pointer'}`}
          >
            <span
              aria-hidden
              className={`font-head grid size-[1.625rem] shrink-0 place-items-center rounded-[7px] text-[0.8125rem] font-extrabold ${chosen ? 'bg-(--sw-accent) text-(--sw-on-accent)' : 'bg-(--sw-accent-light) text-(--sw-accent-dark)'}`}
            >
              {String.fromCharCode(65 + position)}
            </span>
            {/* The marks go under the text before it gets so narrow that a word would break. */}
            <span className="min-w-[6em] flex-1">{text}</span>
            {(chosen || right) && (
              <span className="ml-auto flex max-w-full flex-wrap justify-end gap-1">
                {chosen && (
                  <em
                    id={`${id}-you`}
                    data-testid={IDS.you}
                    className={`${TAG} bg-(--sw-accent-light) text-(--sw-accent-dark) not-italic`}
                  >
                    {youTag(t)}
                  </em>
                )}
                {right && (
                  <em
                    id={`${id}-correct`}
                    data-testid={IDS.correct}
                    className={`${TAG} bg-(--sw-good-soft) text-(--sw-good-ink) not-italic`}
                  >
                    {correctTag(t)}
                  </em>
                )}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
