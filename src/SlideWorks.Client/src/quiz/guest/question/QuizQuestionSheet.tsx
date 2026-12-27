import type { QuizQuestionProps } from './QuizQuestion';
import { QuizQuestion } from './QuizQuestion';

export type QuizQuestionSheetCard = Omit<QuizQuestionProps, 'onChoose' | 'onChangeName'>;

const nothing = () => {};

// For component tests only: the question's states side by side, each in a card as wide as a phone's and framed as
// QuizCard frames it, so one screenshot shows them all.
export function QuizQuestionSheet({
  cards,
  width,
}: {
  cards: QuizQuestionSheetCard[];
  width: number;
}) {
  return (
    <div
      data-testid="quiz-question-sheet"
      className="grid w-max grid-cols-4 items-stretch gap-3 bg-(--sw-night) p-3"
    >
      {cards.map((card, i) => (
        <article
          key={i}
          style={{ width }}
          className="flex min-h-[26rem] flex-col gap-[0.5625rem] rounded-[14px] bg-white p-[0.8125rem] text-[#0f172a] [overflow-wrap:anywhere]"
        >
          <QuizQuestion {...card} onChoose={nothing} onChangeName={nothing} />
        </article>
      ))}
    </div>
  );
}
