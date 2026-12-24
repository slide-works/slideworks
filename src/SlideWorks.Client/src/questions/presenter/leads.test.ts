import { describe, expect, it } from 'vitest';
import { questionControlView } from '../../test-support/fixtures/questionStates';
import type { PollControlView } from '../../polls/types';
import { leadOf } from './leads';

const line = (view: PollControlView) =>
  leadOf(view)
    ?.map((part) => (typeof part === 'string' ? part : part.text))
    .join('') ?? null;

const scales = (averages: (number | null)[]) =>
  questionControlView('scales', {
    results: { type: 'scales', rows: averages.map((average) => ({ average, counts: [] })) },
  });

describe('leadOf', () => {
  it('leads_WhenEachSample_ShouldNameWhatLeads', () => {
    expect(line(questionControlView('scales'))).toBe('Lowest: We talk about what went wrong, 2.8');
    expect(line(questionControlView('ranking'))).toBe('First: Flaky deploys, then Unclear tickets');
    expect(line(questionControlView('rankingWinner'))).toBe('Winner so far: Unclear tickets');
    expect(line(questionControlView('points'))).toBe('Most points: Deploy in one step, 41');
  });

  it('leads_WhenARunoffRoundIsClosed_ShouldSayWinner', () => {
    expect(line(questionControlView('rankingWinner', { phase: 'closed' }))).toBe(
      'Winner: Unclear tickets',
    );
  });

  it('leads_WhenQuadratic_ShouldCountTheVotes', () => {
    const view = questionControlView('points', { ask: { type: 'points', voting: 'quadratic' } });
    expect(line(view)).toBe('Most votes: Deploy in one step, 1560');
  });

  it('leads_WhenScalesTie_ShouldNameTheFirstWritten', () => {
    expect(line(scales([4, 2, 2, 3]))).toBe('Lowest: We talk about what went wrong, 2.0');
  });

  it('leads_WhenNobodyAnswered_ShouldBeNull', () => {
    expect(leadOf(scales([null, null, null, null]))).toBeNull();
    const unranked = { rows: [{ average: null }], order: [], runoff: null };
    for (const sample of ['ranking', 'rankingWinner'] as const) {
      const view = questionControlView(sample, { results: { type: 'ranking', ...unranked } });
      expect(leadOf(view)).toBeNull();
    }
    const points = questionControlView('points', {
      results: { type: 'points', rows: [{ average: null, total: 0 }], order: [0] },
    });
    expect(leadOf(points)).toBeNull();
  });

  it('leads_WhenAPoll_ShouldBeNull', () => {
    expect(
      leadOf(questionControlView('scales', { ask: undefined, results: undefined })),
    ).toBeNull();
  });
});
