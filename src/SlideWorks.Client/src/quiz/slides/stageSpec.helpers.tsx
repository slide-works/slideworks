// Component-test stories for the start screen and a question of a quiz: the quiz slide as the big screen draws it,
// fed from a presenter's view, and the views themselves.
import type { PollControlView } from '../../polls/types';
import { JoinProvider } from '../../slides/JoinContext';
import { PollScreenFixture } from '../../slides/PollScreenFixture';
import { SlideRenderer, type RenderableSlide } from '../../slides/SlideRenderer';
import type { QuizSlots, SlideDeck } from '../../slides/slots';
import { lookViewOf } from '../../test-support/fixtures/lookViewOf';
import { deckPlayWithPoll } from '../../test-support/fixtures/screens';

export type QuizAtProps = {
  // null draws the slide without live data.
  control: PollControlView | null;
  slots: QuizSlots;
  step?: number;
  palette?: string;
};

// The quiz is the slide the view names, on the step its quiz is on.
export function QuizAt({ control, slots, step, palette = 'cobalt' }: QuizAtProps) {
  const deck: SlideDeck = {
    title: 'On-call basics',
    author: 'Sam Rivera',
    parts: [],
    look: lookViewOf('talk', palette),
    deepDives: [],
  };
  const slide = {
    number: control?.slide ?? 4,
    layout: 'quiz',
    part: null,
    deepDive: false,
    surface: 'dark',
    slots,
  } as RenderableSlide;
  const drawn = (
    <SlideRenderer slide={slide} deck={deck} total={5} step={step ?? control?.quiz?.step ?? 0} />
  );
  if (control === null) return drawn;
  const join = { ...deckPlayWithPoll().join, live: true };
  return (
    <JoinProvider deckId="" join={join} owner={false}>
      <PollScreenFixture control={control}>{drawn}</PollScreenFixture>
    </JoinProvider>
  );
}
