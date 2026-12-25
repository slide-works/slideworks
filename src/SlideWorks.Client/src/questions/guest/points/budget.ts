// What a points draft spends (C2): the points themselves, or in quadratic voting each option's votes squared. A tap
// moves 5 points or one vote, so the draft only ever holds what the server takes.
import type { PointsVoting } from '../../types';
import type { QuestionDraft } from '../questionAnswerSession';

export const BUDGET = 100;

const cost = (voting: PointsVoting, value: number) =>
  voting === 'quadratic' ? value * value : value;

export const spent = (voting: PointsVoting, draft: QuestionDraft) =>
  draft.reduce<number>((sum, v) => sum + cost(voting, v ?? 0), 0);

export const step = (voting: PointsVoting) => (voting === 'quadratic' ? 1 : 5);

// Whether one more step on this value is within what is left.
export const affords = (voting: PointsVoting, value: number, left: number) =>
  cost(voting, value + step(voting)) - cost(voting, value) <= left;
