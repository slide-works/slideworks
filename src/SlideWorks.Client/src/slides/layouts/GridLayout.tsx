import { QuestionFrameView } from '../../questions/slides/QuestionFrame';
import { usePollScreen } from '../PollContext';
import type { LayoutProps } from '../slots';

// The grid slide: the question frame around the question, the two axes and the ideas.
export function GridLayout({ slots }: LayoutProps<'grid'>) {
  const screen = usePollScreen();
  return <QuestionFrameView layout="grid" slots={slots} screen={screen} />;
}
