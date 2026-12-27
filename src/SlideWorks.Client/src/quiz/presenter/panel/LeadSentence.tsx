import type { QuizBoard } from '../../types';
import { NOBODY_SCORED, wholeNumber } from './standingsWords';

// Who leads after a question, and by how much. With no points at all nobody does, as the big screen has it.
export function LeadSentence({
  board,
  lead,
  played,
}: {
  board: QuizBoard;
  lead: number | null;
  // The players in the run.
  played: number;
}) {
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
  // The board holds three rows, so with all three level only a run of three says who else is.
  const third = board.rows[2];
  if (lead === 0 && third !== undefined && third.points === first.points)
    return played <= board.rows.length
      ? `${wholeNumber(board.rows.length)} people are level on points.`
      : 'Several people are level on points.';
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
