import { QuestionFrameView } from '../../questions/slides/QuestionFrame';
import { useQuestionScreen } from '../../questions/slides/useQuestionScreen';
import type { LayoutProps } from '../slots';

// The grid slide: the question frame around the question, the two axes and the ideas.
export function GridLayout({ slots }: LayoutProps<'grid'>) {
  const screen = useQuestionScreen('grid', slots);
  return <QuestionFrameView layout="grid" slots={slots} screen={screen} />;
}
