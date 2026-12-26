import { useT } from '../../i18n/useT';
import { QuestionFrame } from '../../questions/slides/QuestionFrame';
import { pinKicker } from '../../questions/slides/texts';
import type { LayoutProps } from '../slots';

// The pin slide: the question frame, under its kicker.
export function PinLayout({ slots }: LayoutProps<'pin'>) {
  const t = useT();
  return <QuestionFrame layout="pin" slots={slots} kicker={pinKicker(t)} />;
}
