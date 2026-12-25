// SW-10's question shapes (C3, C5), mirroring src/contracts/screens/questions.json and the C# records in
// SlideWorks.Core/Polls/Questions. A question runs on a poll's rows, rounds and routes, so its messages are the poll's
// (polls/types.ts) with `ask`, `results`, `room` and `values` added. questionStates.test.ts round-trips each sample.

import type { PinRegion } from './slides/texts';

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
// The labels of each axis, the low end first.
export type GridAsk = {
  type: 'grid';
  x: [low: string, high: string];
  y: [low: string, high: string];
};
export type GuessAsk = { type: 'guess'; lowest: number; highest: number };
export type PinAsk = { type: 'pin'; image: { image: string; alt: string } };
export type QuestionAsk = ScalesAsk | RankingAsk | PointsAsk | GridAsk | GuessAsk | PinAsk;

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

export type GridResults = {
  type: 'grid';
  // Each idea's average place, x from the left and y from the bottom, 0 to 1000. Null when nobody placed it.
  rows: ({ x: number; y: number } | null)[];
  // The single answers, grouped. Empty while the room can't see results.
  dots: [item: number, x: number, y: number, count: number][];
};

export type GuessResults = {
  type: 'guess';
  bins: { from: number; to: number; count: number }[];
  // The median guess, null when nobody answered.
  middle: number | null;
};

export type PinResults = {
  type: 'pin';
  // x from the left and y from the top of the picture, 0 to 1000. Empty while the room can't see results.
  dots: [x: number, y: number, count: number][];
  busiest: { region: PinRegion; count: number } | null;
};

export type QuestionResults =
  | ScalesResults
  | RankingResults
  | PointsResults
  | GridResults
  | GuessResults
  | PinResults;

// The one number per text that phones get: scales the average, ranking the place, points the average or the total.
export type QuestionRoom = (number | null)[];
