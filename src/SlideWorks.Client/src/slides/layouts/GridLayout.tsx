import { useT } from '../../i18n/useT';
import { QuestionFrame } from '../../questions/slides/QuestionFrame';
import { gridKicker } from '../../questions/slides/texts';
import type { LayoutProps } from '../slots';

// The 2×2 grid slide: the question frame, under its kicker.
export function GridLayout({ slots }: LayoutProps<'grid'>) {
  const t = useT();
  return <QuestionFrame layout="grid" slots={slots} kicker={gridKicker(t)} />;
}
