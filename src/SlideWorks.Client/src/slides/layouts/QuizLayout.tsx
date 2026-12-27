import { SlideHeading } from '../blocks/SlideHeading';
import type { LayoutProps } from '../slots';

// The quiz slide. It draws what it can of any slots: a slide made on a template's own `quiz` layout
// may have no title.
// TODO: draw each step of the quiz (quizSteps); until then every step shows the title.
export function QuizLayout({ slots }: LayoutProps<'quiz'>) {
  return (
    <div data-testid="layout-quiz" className="sw-layout">
      {typeof slots.title === 'string' ? (
        <SlideHeading layout="quiz" headline={slots.title} />
      ) : null}
    </div>
  );
}
