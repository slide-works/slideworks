import type { QuizBoard } from '../../types';
import { NOBODY_SCORED, wholeNumber } from './standingsWords';

// Who leads after a question, and by how much. With no points at all nobody does, as the big screen has it.
export function LeadSentence({ board, lead }: { board: QuizBoard; lead: number | null }) {
  const [first, second] = board.rows;
  if (first === undefined || board.rows.every((row) => row.points === 0))
    return `${NOBODY_SCORED}.`;
  const name = <bdi>{first.name}</bdi>;
  if (second === undefined || lead === null)
    return (
      <>
        {name} leads with {wholeNumber(first.points)} points.
      </>
    );
  if (lead === 0)
    return (
      <>
        {name} and <bdi>{second.name}</bdi> are level on points.
      </>
    );
  return (
    <>
      {name} leads by {wholeNumber(lead)} {lead === 1 ? 'point' : 'points'}.
    </>
  );
}
