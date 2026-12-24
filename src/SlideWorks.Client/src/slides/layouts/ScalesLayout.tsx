import { useT } from '../../i18n/useT';
import { QuestionFrame } from '../../questions/slides/QuestionFrame';
import { scalesKicker } from '../../questions/slides/texts';
import type { LayoutProps } from '../slots';

// The scales slide: the question frame, its kicker naming the ends of the scale.
export function ScalesLayout({ slots }: LayoutProps<'scales'>) {
  const t = useT();
  const kicker = scalesKicker(t, slots.min ?? 1, slots.max ?? 5);
  return <QuestionFrame layout="scales" slots={slots} kicker={kicker} />;
}
