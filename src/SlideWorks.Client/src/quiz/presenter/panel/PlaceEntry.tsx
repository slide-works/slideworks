import type { QuizScoring } from '../../types';
import type { RoomRow } from '../../slides/roomQuiz';
import { wholeNumber } from './standingsWords';

// "1. Noor, 2,550", with the time in accuracy scoring. A row has no place until the room may know it, and then people who
// are level share one.
export function PlaceEntry({ row, scoring }: { row: RoomRow; scoring: QuizScoring }) {
  return (
    <>
      {row.place !== null && `${row.place}. `}
      <bdi>{row.name}</bdi>, {wholeNumber(row.points)}
      {scoring === 'accuracy' && ` in ${(row.timeMs / 1000).toFixed(1)} s`}
    </>
  );
}
