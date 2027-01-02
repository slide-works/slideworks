// The session results page's words that hold a number or a type (SW-12 K9).
import type { RoundType, TalkQuestion, TalkRound } from './types';

const TYPE_WORDS: Record<RoundType, string> = {
  poll: 'Poll',
  scales: 'Scales',
  ranking: 'Ranking',
  points: '100 points',
  grid: '2×2 grid',
  guess: 'Guess the number',
  pin: 'Pin on image',
  wordCloud: 'Word cloud',
  openText: 'Open text',
  quiz: 'Quiz',
  qa: 'Q&A',
};

export const typeWord = (type: RoundType) => TYPE_WORDS[type];

// A card's title: the shown round's question, or a stand-in for an empty one.
export function cardTitle(question: string, slide: number | null): string {
  if (question !== '') return question;
  return slide === null ? 'A question' : `Question on slide ${slide}`;
}

// The line under a card's title, of the shown round. A deleted slide has no number.
export function cardSubline(
  question: Pick<TalkQuestion, 'quick' | 'slide'>,
  round: Pick<TalkRound, 'type' | 'answered'>,
  joined: number,
): string {
  const kind = question.quick ? 'Quick poll' : typeWord(round.type);
  const onSlide = question.quick ? 'asked on slide' : 'slide';
  const slide = question.slide === null ? [] : [`${onSlide} ${question.slide}`];
  return [kind, ...slide, answeredLine(round, joined)].join(' · ');
}

function answeredLine(round: Pick<TalkRound, 'type' | 'answered'>, joined: number): string {
  if (round.type === 'quiz') return `${round.answered} played`;
  if (round.type === 'qa') return `${round.answered} asked`;
  return `${round.answered} of ${joined} answered`;
}

export const roundLabel = (number: number) => `Round ${number}`;

// A share of those who answered as a whole percent, rounded as PollLayout rounds it.
export const percentOf = (count: number, answered: number) =>
  answered > 0 ? Math.round((count / answered) * 100) : 0;

// `what` is 'words' for a word cloud and 'questions' for Q&A.
export function hiddenLine(count: number, what: 'answers' | 'words' | 'questions'): string {
  const one = count === 1;
  return `${count} hidden ${one ? what.slice(0, -1) : what} left out`;
}

export const leftOutLine = (count: number) =>
  count === 1
    ? "1 talk with no answers isn't listed."
    : `${count} talks with no answers aren't listed.`;
