import { useT } from '../../i18n/useT';
import { QuestionFrame } from '../../questions/slides/QuestionFrame';
import { seenResults } from '../../questions/slides/seenResults';
import { findWinnerKicker, rankingKicker, tieNote } from '../../questions/slides/texts';
import { useQuestionScreen } from '../../questions/slides/useQuestionScreen';
import type { LayoutProps } from '../slots';

// The ranking slide: the question frame, noting a tie the run-off settled.
export function RankingLayout({ slots }: LayoutProps<'ranking'>) {
  const t = useT();
  const results = seenResults(useQuestionScreen('ranking', slots), 'ranking');
  return (
    <QuestionFrame
      layout="ranking"
      slots={slots}
      kicker={slots.find === 'winner' ? findWinnerKicker(t) : rankingKicker(t)}
      note={results?.runoff?.tie ? tieNote(t) : undefined}
    />
  );
}
