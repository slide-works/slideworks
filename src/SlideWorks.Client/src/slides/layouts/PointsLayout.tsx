import { useT } from '../../i18n/useT';
import { QuestionFrame } from '../../questions/slides/QuestionFrame';
import { seenResults } from '../../questions/slides/seenResults';
import {
  averagePointsNote,
  pointsKicker,
  quadraticKicker,
  totalVotesNote,
} from '../../questions/slides/texts';
import { useQuestionScreen } from '../../questions/slides/useQuestionScreen';
import type { LayoutProps } from '../slots';

// The 100 points slide: the question frame, saying what its numbers are once there are some.
export function PointsLayout({ slots }: LayoutProps<'points'>) {
  const t = useT();
  const results = seenResults(useQuestionScreen('points', slots), 'points');
  const quadratic = slots.voting === 'quadratic';
  const numbers = quadratic ? totalVotesNote(t) : averagePointsNote(t);
  return (
    <QuestionFrame
      layout="points"
      slots={slots}
      kicker={quadratic ? quadraticKicker(t) : pointsKicker(t)}
      note={results === null ? undefined : numbers}
    />
  );
}
