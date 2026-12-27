// Which row of C11's table a phone's quiz card is on, and whether a notice about the guest's name takes the whole card.
import type { QuizActivity, QuizGuest } from '../types';

// A tap on an answer: where it is on its way to the server. 'offline' waits and is sent again, 'failed' was refused or
// didn't arrive for good (the tap is undone), 'late' arrived after the time ran out.
export type QuizTapSend = 'sending' | 'offline' | 'sent' | 'failed' | 'late';

export type QuizTap = {
  // The round the tap is for.
  round: string;
  // 0-based.
  pick: number;
  send: QuizTapSend;
  // From the opening to its arrival, once the server holds it.
  elapsedMs: number | null;
  // A 'failed' tap the server may hold all the same (a 5xx): nothing says so until a read does.
  unsure?: boolean;
};

export type QuizQuestionRow =
  | 'waiting'
  | 'ready'
  | 'open'
  | 'sending'
  | 'sent'
  | 'offline'
  | 'failed'
  | 'closedAnswered'
  | 'closedNotAnswered'
  | 'late'
  // Closed, and the phone doesn't know yet whether an answer of this guest's counts.
  | 'unknown'
  | 'shown';

export type QuizPlaceRow = 'board' | 'revealing' | 'final';

// 'loading': on the start screen before the first read says whether the guest has a name.
export type QuizRowName = 'loading' | 'naming' | 'named' | QuizQuestionRow | QuizPlaceRow;

export type QuizNoticeState = { kind: 'renamed' | 'assigned'; whole: boolean };

export type QuizStateInput = {
  quiz: QuizActivity;
  // The guest's own part as last read, or null before the first read.
  guest: QuizGuest | null;
  // The tap on the round on screen, or null.
  tap: QuizTap | null;
  // False while the audience connection is away.
  online: boolean;
};

export type QuizState = { row: QuizRowName; notice: QuizNoticeState | null };

function questionRow({ quiz, guest, tap, online }: QuizStateInput): QuizQuestionRow {
  const { phase } = quiz;
  if (phase === null) throw new Error('C10: a quiz on a question always has a phase');
  if (phase === 'waiting' || phase === 'ready' || phase === 'shown') return phase;
  if (tap?.send === 'late') return 'late';
  if (tap?.send === 'sending' || tap?.send === 'sent' || tap?.send === 'offline') {
    if (phase === 'closed' && tap.send === 'sent') return 'closedAnswered';
    return tap.send;
  }
  if (phase === 'closed') return guest === null || tap?.unsure ? 'unknown' : 'closedNotAnswered';
  if (!online) return 'offline';
  return tap === null ? 'open' : 'failed';
}

function rowOf(input: QuizStateInput): QuizRowName {
  const { quiz, guest } = input;
  switch (quiz.stage) {
    case 'start':
      if (guest === null) return 'loading';
      return guest.name === null ? 'naming' : 'named';
    case 'question':
      return questionRow(input);
    case 'board':
      return 'board';
    case 'winners':
      return quiz.revealed < 3 ? 'revealing' : 'final';
  }
}

// A renamed guest is told that before anything about an assigned name. A rename's notice takes the whole card where there
// is no question to answer (start, waiting, board and winners). An assigned name's takes it on start and waiting only, so
// the guest sees their place. Everywhere else it is one line above what the card shows.
function noticeOf({ quiz, guest }: QuizStateInput): QuizNoticeState | null {
  if (guest === null || guest.name === null) return null;
  const kind = guest.renamed ? 'renamed' : guest.assigned ? 'assigned' : null;
  if (kind === null) return null;
  const early = quiz.stage === 'start' || quiz.phase === 'waiting';
  return { kind, whole: early || (kind === 'renamed' && quiz.stage !== 'question') };
}

export function quizStateOf(input: QuizStateInput): QuizState {
  return { row: rowOf(input), notice: noticeOf(input) };
}

// Level on no points at all, everyone is first (C9): a guest is then told no place and nobody that they won, as on the
// big screen. A guest's own points and place are enough to know it: once anyone has a point, first place has some.
export const nobodyHasAPoint = ({ place, points }: Pick<QuizGuest, 'place' | 'points'>) =>
  place === 1 && points === 0;
