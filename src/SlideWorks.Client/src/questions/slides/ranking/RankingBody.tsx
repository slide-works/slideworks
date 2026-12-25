import type { QuestionBodyProps } from '../bodies';
import { AverageBody } from './average/AverageBody';
import { RunoffBody } from './runoff/RunoffBody';

// The ranking slide's body: the order by average place, or the run-off that finds one winner.
export function RankingBody(props: QuestionBodyProps<'ranking'>) {
  return props.slots.find === 'winner' ? <RunoffBody {...props} /> : <AverageBody {...props} />;
}
