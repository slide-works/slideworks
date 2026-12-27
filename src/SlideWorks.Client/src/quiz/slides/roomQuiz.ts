import type { QuizControl, QuizPodium, QuizRow } from '../types';

// A podium row as the room may have it: `place` is null until all three blocks show, so nothing says "winner" before
// the last reveal. A block's number is the row's position in the list, not its place.
export type RoomRow = Omit<QuizRow, 'place'> & { place: number | null };

// The podium as the room may have it. A row keeps its position in the list, so its block is known (rows[0] the
// winner's, rows[2] the third's): null is a row not revealed yet, and a row past the end is a block nobody stands on.
// `tiedMore` is 0 until the third block shows, and `sharedFirst` is 0 until all three places are revealed.
export type RoomPodium = Omit<QuizPodium, 'rows'> & { rows: (RoomRow | null)[] };

// The presenter's quiz (PollControlView.quiz) with everything the room must not see yet taken out.
export type RoomQuiz = Omit<QuizControl, 'podium'> & { podium: RoomPodium | null };

const PLACES = 3;

// The third row shows with the first reveal, the second with the next and the winner's with the last. A podium already
// cut can be cut again to fewer.
export function podiumSoFar(podium: RoomPodium, revealed: number): RoomPodium {
  return {
    rows: podium.rows.map((row, position) => {
      if (row === null || revealed < PLACES - position) return null;
      return revealed >= PLACES ? row : { ...row, place: null };
    }),
    tiedMore: revealed >= 1 ? podium.tiedMore : 0,
    sharedFirst: revealed >= PLACES ? podium.sharedFirst : 0,
  };
}

// Whether the question on screen has its answer shown: the correct option and the counts may then be seen.
export const answerShown = (quiz: QuizControl) =>
  quiz.stage === 'question' && quiz.phase === 'shown';

// What the big screen may have of the presenter's quiz (C10): the correct option and how many got it only once shown,
// the wall of names on the start screen, a board on its step, and a podium row only once its place is revealed. The
// points between first and second are the presenter's alone.
export function roomQuizOf(quiz: QuizControl): RoomQuiz {
  const shown = answerShown(quiz);
  return {
    ...quiz,
    correct: shown ? quiz.correct : null,
    gotRight: shown ? quiz.gotRight : null,
    wall: quiz.stage === 'start' ? quiz.wall : [],
    board: quiz.stage === 'board' ? quiz.board : null,
    podium:
      quiz.stage === 'winners' && quiz.podium !== null
        ? podiumSoFar(quiz.podium, quiz.revealed)
        : null,
    lead: null,
  };
}

// What the phone remote may have: someone may see the phone, so the correct option and how many got it are there only
// once the room has them, and the podium only as far as it is revealed.
export function remoteQuizOf(quiz: QuizControl): RoomQuiz {
  const shown = answerShown(quiz);
  return {
    ...quiz,
    correct: shown ? quiz.correct : null,
    gotRight: shown ? quiz.gotRight : null,
    podium: quiz.podium === null ? null : podiumSoFar(quiz.podium, quiz.revealed),
  };
}
