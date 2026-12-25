import questionsJson from '@contracts/screens/questions.json' with { type: 'json' };
import { describe, expect, it } from 'vitest';
import {
  questionActivity,
  questionAnswer,
  questionControlView,
  questionGuestView,
  questionHiddenTally,
  questionPrint,
  type QuestionSample,
  questionTally,
} from './questionStates';

const keys = (value: object) => Object.keys(value).sort();
const SAMPLES: QuestionSample[] = ['scales', 'ranking', 'rankingWinner', 'points'];
const ASK_KEYS = {
  scales: ['max', 'maxLabel', 'min', 'minLabel', 'type'],
  ranking: ['find', 'type'],
  points: ['type', 'voting'],
};
const RESULT_KEYS = {
  scales: ['rows', 'type'],
  ranking: ['order', 'rows', 'runoff', 'type'],
  points: ['order', 'rows', 'type'],
};
const ROW_KEYS = {
  scales: ['average', 'counts'],
  ranking: ['average'],
  points: ['average', 'total'],
};

describe('questions.json', () => {
  it('holds a sample of each type and no other', () => {
    expect(Object.keys(questionsJson).sort()).toEqual([...SAMPLES].sort());
  });

  it.each(SAMPLES)('the %s sample round-trips', (sample) => {
    expect({
      activity: questionActivity(sample),
      control: questionControlView(sample),
      tally: questionTally(sample),
      answer: questionAnswer(sample),
      guestView: questionGuestView(sample),
      print: questionPrint(sample),
      ...(sample === 'scales' && { hiddenTally: questionHiddenTally() }),
    }).toEqual(questionsJson[sample]);
  });

  it.each(SAMPLES)('the %s sample keeps the shape a poll check needs', (sample) => {
    const activity = questionActivity(sample);
    const view = questionControlView(sample);
    expect(activity).toMatchObject({ type: 'poll', pick: 'one', max: null, correct: null });
    expect(view.settings).toMatchObject({ pick: 'one', max: null, correct: null });
    expect(view.counts).toEqual([]);
    expect(questionTally(sample).counts).toBeNull();
    expect(questionAnswer(sample).accepted.picks).toEqual([]);
    expect(questionAnswer(sample).accepted.values).toEqual(questionAnswer(sample).request.values);
    expect(keys(questionAnswer(sample).request)).toEqual(['revision', 'round', 'values']);
  });

  it.each(SAMPLES)('the %s sample has one row and one room number per text', (sample) => {
    const view = questionControlView(sample);
    const type = view.ask!.type;
    expect(keys(view.ask!)).toEqual(ASK_KEYS[type]);
    expect(view.results!.type).toBe(type);
    expect(keys(view.results!)).toEqual(RESULT_KEYS[type]);
    expect(view.results!.rows).toHaveLength(view.options.length);
    for (const row of view.results!.rows) expect(keys(row)).toEqual(ROW_KEYS[type]);
    expect(questionTally(sample).room).toHaveLength(view.options.length);
  });

  it.each(SAMPLES)('the %s sample prints what the presenter was shown', (sample) => {
    const { ask, results, slide, answered } = questionControlView(sample);
    expect(questionPrint(sample)).toMatchObject({ ask, results, slide, answered, counts: [] });
  });

  it('says room is null, and not left off, while the results are hidden', () => {
    expect(questionHiddenTally()).toEqual({ ...questionTally('scales'), room: null });
    expect(keys(questionHiddenTally())).toContain('room');
  });

  it('counts every answer on each scale and shares every hundred points', () => {
    const scales = questionControlView('scales').results;
    const points = questionControlView('points').results;
    expect(scales?.type === 'scales' && scales.rows.map((r) => r.counts.length)).toEqual([
      5, 5, 5, 5,
    ]);
    expect(
      scales?.type === 'scales' && scales.rows.map((r) => r.counts.reduce((a, b) => a + b)),
    ).toEqual([38, 38, 38, 38]);
    expect(points?.type === 'points' && points.rows.reduce((a, r) => a + r.total, 0)).toBe(3800);
  });

  it('has a run-off only when the ranking looks for a winner', () => {
    const order = questionControlView('ranking').results;
    const winner = questionControlView('rankingWinner').results;
    expect(order?.type === 'ranking' && order.runoff).toBeNull();
    expect(winner?.type === 'ranking' && winner.runoff?.winner).toBe(2);
  });

  it('never says who answered what', () => {
    for (const sample of SAMPLES)
      expect(JSON.stringify(questionControlView(sample))).not.toMatch(/guest|"values"|"picks"/);
  });

  it('hands out copies a test may change', () => {
    questionActivity().options.push('changed');
    expect(questionActivity().options).toHaveLength(4);
  });
});
