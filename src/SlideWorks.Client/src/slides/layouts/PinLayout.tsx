import { QuestionFrameView } from '../../questions/slides/QuestionFrame';
import { useQuestionScreen } from '../../questions/slides/useQuestionScreen';
import type { LayoutProps } from '../slots';

// The pin slide: the question frame around the question and the picture.
export function PinLayout({ slots }: LayoutProps<'pin'>) {
  const screen = useQuestionScreen('pin', slots);
  return <QuestionFrameView layout="pin" slots={slots} screen={screen} />;
}
