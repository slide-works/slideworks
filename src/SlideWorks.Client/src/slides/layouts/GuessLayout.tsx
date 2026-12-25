import { QuestionFrameView } from '../../questions/slides/QuestionFrame';
import { useQuestionScreen } from '../../questions/slides/useQuestionScreen';
import type { LayoutProps } from '../slots';

// The guess slide: the question frame around the question.
export function GuessLayout({ slots }: LayoutProps<'guess'>) {
  const screen = useQuestionScreen('guess', slots);
  return <QuestionFrameView layout="guess" slots={slots} screen={screen} />;
}
