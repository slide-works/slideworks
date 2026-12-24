// SW-10's question shapes (C3, C5), mirroring src/contracts/screens/questions.json and the C# records in
// SlideWorks.Core/Polls/Questions. A question runs on a poll's rows, rounds and routes, so its messages are the poll's
// (polls/types.ts) with `ask`, `results`, `room` and `values` added. questionStates.test.ts round-trips each sample.

export type RankingFind = 'order' | 'winner';
export type PointsVoting = 'points' | 'quadratic';

// What a guest needs to know to answer, besides the texts, which travel in `options`. A poll has no `ask`.
export type ScalesAsk = {
  type: 'scales';
  min: number;
  max: number;
  minLabel: string | null;
  maxLabel: string | null;
};
export type RankingAsk = { type: 'ranking'; find: RankingFind };
export type PointsAsk = { type: 'points'; voting: PointsVoting };
export type QuestionAsk = ScalesAsk | RankingAsk | PointsAsk;

// What a round adds up to, for the presenter's screens only. Every list has one entry per text, in written order, unless
// it says otherwise. Averages have one decimal and are null when nobody answered.
export type ScalesResults = {
  type: 'scales';
  // counts has one entry per step, from the scale's min.
  rows: { average: number | null; counts: number[] }[];
};

export type RunoffStep = {
  // One entry per item, null once it is out.
  votes: (number | null)[];
  // The positions this count put out.
  out: number[];
};

export type RankingResults = {
  type: 'ranking';
  // The average place: 1 is best.
  rows: { average: number | null }[];
  // Positions, best first.
  order: number[];
  // Null unless the ranking looks for a winner.
  runoff: { counts: RunoffStep[]; winner: number | null; tie: boolean } | null;
};

export type PointsResults = {
  type: 'points';
  rows: { average: number | null; total: number }[];
  // Positions, most first.
  order: number[];
};

export type QuestionResults = ScalesResults | RankingResults | PointsResults;

// The one number per text that phones get: scales the average, ranking the place, points the average or the total.
export type QuestionRoom = (number | null)[];

// The body of PUT /api/join/{code}/poll/answer for a question; the values' order is the guest's.
export type QuestionAnswerRequest = { round: string; values: number[]; revision: number };
