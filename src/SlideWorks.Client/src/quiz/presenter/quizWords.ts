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

export function quizSettingsWords({
  scoring,
  limit,
  of,
}: Pick<QuizControl, 'scoring' | 'limit' | 'of'>): string {
  const name = scoring === 'speed' ? 'Speed' : 'Accuracy';
  return `${name} · ${limit} s · ${of} ${of === 1 ? 'question' : 'questions'}`;
}

export const QUIZ_IDLE = 'The quiz starts once the deck is live and this slide is on screen.';
