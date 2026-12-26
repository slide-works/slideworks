import { useT } from '../../i18n/useT';
import { QuestionFrame } from '../../questions/slides/QuestionFrame';
import { guessKicker } from '../../questions/slides/texts';
import type { LayoutProps } from '../slots';

// The guess slide: the question frame, under its kicker.
export function GuessLayout({ slots }: LayoutProps<'guess'>) {
  const t = useT();
  return <QuestionFrame layout="guess" slots={slots} kicker={guessKicker(t)} />;
}
