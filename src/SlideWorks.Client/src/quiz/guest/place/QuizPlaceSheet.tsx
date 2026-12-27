import type { QuizPlaceProps } from './QuizPlace';
import { QuizPlace } from './QuizPlace';

export type QuizPlaceSheetCard = Omit<QuizPlaceProps, 'onChangeName'>;

const nothing = () => {};

// For component tests only: the place's states side by side, each in a card as wide as a phone's and framed as QuizCard
// frames it, so one screenshot shows them all.
export function QuizPlaceSheet({ cards, width }: { cards: QuizPlaceSheetCard[]; width: number }) {
  return (
    <div
      data-testid="quiz-place-sheet"
      className="grid w-max grid-cols-3 items-stretch gap-3 bg-(--sw-night) p-3"
    >
      {cards.map((card, i) => (
        <article
          key={i}
          style={{ width }}
          className="flex min-h-[24rem] flex-col gap-[0.5625rem] rounded-[14px] bg-white p-[0.8125rem] text-[#0f172a] [overflow-wrap:anywhere]"
        >
          <QuizPlace {...card} onChangeName={nothing} />
        </article>
      ))}
    </div>
  );
}
