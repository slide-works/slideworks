import type { QuizControl } from '../types';

// The presenter window is English only.
export function quizStateWord({ stage, phase }: Pick<QuizControl, 'stage' | 'phase'>): string {
  if (stage === 'start') return 'Quiz';
  if (stage === 'board') return 'Leaderboard';
  if (stage === 'winners') return 'Winners';
  switch (phase) {
    case 'waiting':
      return 'Waiting';
    case 'ready':
      return 'Get ready';
    case 'open':
      return 'Open';
    case 'closed':
      return 'Closed';
    case 'shown':
      return 'Answer shown';
    case null:
      return 'Quiz';
  }
}

// The remote's folded line: how the quiz stands and how many are ready or have answered. null before there is a run.
export function quizLine(
  quiz: Pick<QuizControl, 'stage' | 'phase' | 'ready' | 'playing'> | null,
  answered: number,
): { state: string; count: string } {
  if (quiz === null) return { state: 'Quiz', count: 'not started' };
  const word = quizStateWord(quiz);
  const state = word === 'Quiz' ? word : `Quiz ${word.toLowerCase()}`;
  if (quiz.stage === 'board' || quiz.stage === 'winners')
    return { state, count: `${quiz.playing} playing` };
  const asked = quiz.phase === 'open' || quiz.phase === 'closed' || quiz.phase === 'shown';
  return { state, count: asked ? `${answered} answered` : `${quiz.ready} ready` };
}

export function quizSettingsWords({
  scoring,
  limit,
  of,
}: Pick<QuizControl, 'scoring' | 'limit' | 'of'>): string {
  const name = scoring === 'speed' ? 'Speed' : 'Accuracy';
  return `${name} · ${limit} s · ${of} ${of === 1 ? 'question' : 'questions'}`;
}

export const QUIZ_IDLE = 'The quiz starts once the deck is live and this slide is on screen.';
