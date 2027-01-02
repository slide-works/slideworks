// The shapes of the session results page (SW-12 K2, K5), mirroring src/contracts/screens/talk-results.json, and the
// props the page's parts share (K9).
import type { PinRegion } from '../../questions/slides/texts';

export type TalkList = {
  title: string;
  // Newest first.
  talks: TalkSummary[];
  // The ended talks left out because nobody answered.
  withoutAnswers: number;
};

export type TalkSummary = { id: string; startedOn: string; joined: number; live: boolean };

export type TalkView = {
  id: string;
  startedOn: string;
  live: boolean;
  joined: number;
  minutes: number;
  // A whole percent, or null when there is none.
  averageAnswered: number | null;
  questions: TalkQuestion[];
};

export type TalkQuestion = {
  id: string;
  quick: boolean;
  slide: number | null;
  slideId: string | null;
  deleted: boolean;
  edited: boolean;
  // Oldest first, never empty.
  rounds: TalkRound[];
};

export const ROUND_TYPES = [
  'poll',
  'scales',
  'ranking',
  'points',
  'grid',
  'guess',
  'pin',
  'wordCloud',
  'openText',
  'quiz',
  'qa',
] as const;

export type RoundType = (typeof ROUND_TYPES)[number];

export type TalkRound = {
  id: string;
  number: number;
  type: RoundType;
  question: string;
  open: boolean;
  answered: number;
  answers: RoundAnswers;
};

export type TextCount = { text: string; count: number };
export type AverageRow = { text: string; average: number | null };

export type ChoicesAnswers = { kind: 'choices'; options: TextCount[] };
export type ScalesAnswers = { kind: 'scales'; min: number; max: number; rows: AverageRow[] };
export type RankingAnswers = { kind: 'ranking'; find: 'average' | 'winner'; rows: AverageRow[] };
export type PointsAnswers = {
  kind: 'points';
  voting: 'points' | 'quadratic';
  rows: (AverageRow & { total: number })[];
};
export type GuessAnswers = {
  kind: 'guess';
  lowest: number;
  highest: number;
  bins: { from: number; to: number; count: number }[];
  middle: number | null;
  // Left off unless it was kept.
  real?: number;
};
export type GridAnswers = {
  kind: 'grid';
  x: [low: string, high: string];
  y: [low: string, high: string];
  // 0 to 1000, x from the left and y from the bottom.
  items: { text: string; x: number | null; y: number | null }[];
};
export type PinAnswers = {
  kind: 'pin';
  image: string;
  alt: string;
  // x from the left and y from the top, 0 to 1000.
  dots: [x: number, y: number, count: number][];
  busiest: { region: PinRegion; count: number } | null;
};
export type WordsAnswers = { kind: 'words'; words: TextCount[]; total: number; hidden: number };
export type TextAnswer = { number: number; text: string };
export type TextsAnswers = { kind: 'texts'; answers: TextAnswer[]; total: number; hidden: number };
export type QuizAnswers = {
  kind: 'quiz';
  places: { place: number; name: string; points: number }[];
  questions: { number: number; question: string; options: TextCount[]; answered: number }[];
};
export type QuestionsAnswers = {
  kind: 'questions';
  items: { text: string; votes: number; answered: boolean }[];
  total: number;
  hidden: number;
};

export type RoundAnswers =
  | ChoicesAnswers
  | ScalesAnswers
  | RankingAnswers
  | PointsAnswers
  | GuessAnswers
  | GridAnswers
  | PinAnswers
  | WordsAnswers
  | TextsAnswers
  | QuizAnswers
  | QuestionsAnswers;

export type AnswerKind = RoundAnswers['kind'];

// GET rounds/{round}/answers?after=. `next` is the `after` of the next page, or null.
export type AnswerPage = { answers: TextAnswer[]; total: number; next: number | null };

// The other talk's round, while comparing. `label` is its startedOn.
export type Other<K extends AnswerKind = AnswerKind> = {
  answers: Extract<RoundAnswers, { kind: K }>;
  answered: number;
  label: string;
};

// What every component in kinds/ takes. `other` is only set while comparing, and only for the four kinds with bars.
export type KindProps<K extends AnswerKind> = {
  answers: Extract<RoundAnswers, { kind: K }>;
  round: TalkRound;
  deckId: string;
  readAt: number;
  other?: Other<K>;
};
