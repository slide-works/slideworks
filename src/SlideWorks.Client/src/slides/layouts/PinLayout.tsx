import { QuestionFrameView } from '../../questions/slides/QuestionFrame';
import { usePollScreen } from '../PollContext';
import type { LayoutProps } from '../slots';

// The pin slide: the question frame around the question and the picture.
export function PinLayout({ slots }: LayoutProps<'pin'>) {
  const screen = usePollScreen();
  return <QuestionFrameView layout="pin" slots={slots} screen={screen} />;
}
