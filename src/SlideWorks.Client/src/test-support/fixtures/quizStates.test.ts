import resultsJson from '@contracts/screens/quiz-results.json' with { type: 'json' };
import quizJson from '@contracts/screens/quiz.json' with { type: 'json' };
import { parseRelayedEvent } from '@slideworks/core/realtime/relayedEvent';
import { describe, expect, it } from 'vitest';
import {
  QUIZ_SAMPLES,
  quizActivity,
  quizAnswer,
  quizAudienceState,
  quizControlView,
  quizGuestView,
  quizResults,
  quizResultsList,
} from './quizStates';

const keys = (value: object) => Object.keys(value).sort();
const ACTIVITY_QUIZ = [
  'kind',
  'limit',
  'now',
  'of',
  'opensInMs',
  'phase',
  'question',
  'revealed',
  'run',
  'scoring',
  'stage',
];
const CONTROL_QUIZ = [
  ...ACTIVITY_QUIZ,
  'board',
  'correct',
  'gotRight',
  'joined',
  'lead',
  'playing',
  'podium',
  'presenter',
  'ready',
  'step',
  'wall',
].sort();
const GUEST_QUIZ = [
  'answer',
  'assigned',
  'fromQuestion',
  'gained',
  'moved',
  'name',
  'of',
  'place',
  'points',
  'renamed',
  'right',
  'timeMs',
];
const ROW = ['moved', 'name', 'place', 'player', 'points', 'right', 'timeMs'];

describe('quiz.json', () => {
  it('quizStates_WhenEachSample_ShouldRoundTrip', () => {
    expect(QUIZ_SAMPLES.length).toBeGreaterThan(30);
    for (const sample of QUIZ_SAMPLES) {
      expect(
        {
          audienceState: quizAudienceState(sample),
          guestView: quizGuestView(sample),
          pollControl: { type: 'pollControl', control: quizControlView(sample) },
        },
        sample,
      ).toEqual(quizJson.states[sample]);
      expect(quizActivity(sample), sample).toEqual(quizGuestView(sample).activity);
    }
    expect(quizAnswer()).toEqual(quizJson.answer);
    expect(quizResultsList()).toEqual(resultsJson.list);
    expect(quizResults()).toEqual(resultsJson.run);
  });

  it('quizStates_WhenEachSample_ShouldHaveTheKeysOfTheTypes', () => {
    let rows = 0;
    for (const sample of QUIZ_SAMPLES) {
      const control = quizControlView(sample).quiz!;
      expect(keys(quizActivity(sample).quiz!), sample).toEqual(ACTIVITY_QUIZ);
      expect(keys(control), sample).toEqual(CONTROL_QUIZ);
      expect(keys(quizGuestView(sample).quiz!), sample).toEqual(GUEST_QUIZ);
      for (const row of [...(control.board?.rows ?? []), ...(control.podium?.rows ?? [])]) {
        expect(keys(row), sample).toEqual(ROW);
        rows += 1;
      }
    }
    expect(rows).toBeGreaterThan(20);
  });

  // The apps in the stores run today's poll checks, so every message of a quiz has to pass them as they are.
  it('parseRelayedEvent_WhenEachQuizSample_ShouldAcceptIt', () => {
    const events = QUIZ_SAMPLES.flatMap((sample) => [
      { sample, event: quizJson.states[sample].audienceState as object },
      { sample, event: quizJson.states[sample].pollControl as object },
      {
        sample,
        event: {
          ...quizJson.states[sample].audienceState,
          activity: quizJson.states[sample].guestView.activity,
        },
      },
    ]);
    expect(events).toHaveLength(QUIZ_SAMPLES.length * 3);
    for (const { sample, event } of events) {
      const wire: unknown = JSON.parse(JSON.stringify(event));
      expect(parseRelayedEvent(wire), sample).toEqual(event);
    }
  });
});
