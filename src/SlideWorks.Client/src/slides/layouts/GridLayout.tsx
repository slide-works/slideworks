import { useT } from '../../i18n/useT';
import { QuestionFrame } from '../../questions/slides/QuestionFrame';
import { seenResults } from '../../questions/slides/seenResults';
import { gridKicker, gridNote } from '../../questions/slides/texts';
import { useQuestionScreen } from '../../questions/slides/useQuestionScreen';
import type { LayoutProps } from '../slots';

// The 2×2 grid slide: the question frame, saying what its two kinds of dot are once there are some.
export function GridLayout({ slots }: LayoutProps<'grid'>) {
  const t = useT();
  const results = seenResults(useQuestionScreen('grid', slots), 'grid');
  return (
    <QuestionFrame
      layout="grid"
      slots={slots}
      kicker={gridKicker(t)}
      note={results === null ? undefined : gridNote(t)}
    />
  );
}
