import { describe, expect, it } from 'vitest';
import samples from '../../../contracts/screens/audience-events.json';
import questions from '../../../contracts/screens/questions.json';
import quiz from '../../../contracts/screens/quiz.json';
import clocks from '../../../contracts/screens/round-clock.json';
import wheels from '../../../contracts/screens/wheel.json';
import { parseRelayedEvent, RELAYED_EVENT_TYPES } from './relayedEvent';

describe('parseRelayedEvent', () => {
  it('parseRelayedEvent_WhenEachSampleVariant_ShouldRoundTrip', () => {
    expect(Object.keys(samples).sort()).toEqual([...RELAYED_EVENT_TYPES].sort());
    for (const [name, sample] of Object.entries(samples)) {
      const wire: unknown = JSON.parse(JSON.stringify(sample));
      const parsed = parseRelayedEvent(wire);
      expect(parsed, name).not.toBeNull();
      expect(parsed?.type, name).toBe(name);
      expect(JSON.parse(JSON.stringify(parsed)), name).toEqual(sample);
    }
  });

  it('parseRelayedEvent_WhenAStateHasAWheel_ShouldPassItOn', () => {
    const event = { ...samples.audienceState, wheel: wheels.guest };
    const wire: unknown = JSON.parse(JSON.stringify(event));

    const parsed = parseRelayedEvent(wire);

    expect(parsed?.type === 'audienceState' ? parsed.wheel : undefined).toEqual(wheels.guest);
  });

  // Apps already in the stores run the poll's checks, so every message of a question has to pass them as they are.
  it('parseRelayedEvent_WhenEachQuestionSample_ShouldAcceptIt', () => {
    const events: { name: string; event: { type: string } }[] = Object.entries(questions).flatMap(
      ([name, sample]) =>
        [
          { ...samples.audienceState, activity: sample.activity },
          { ...samples.audienceState, activity: sample.guestView.activity },
          { type: 'pollControl', control: sample.control },
          sample.tally,
          sample.guestView.tally,
        ].map((event) => ({ name, event })),
    );
    events.push({ name: 'scales', event: questions.scales.hiddenTally });
    expect(events).toHaveLength(41);
    expect(questions.scales.hiddenTally.room).toBeNull();
    for (const { name, event } of events) {
      const wire: unknown = JSON.parse(JSON.stringify(event));
      expect(parseRelayedEvent(wire), `${name} ${event.type}`).toEqual(event);
    }
  });

  // A round with a time limit adds `clock` to four messages, and the same checks take them.
  it('parseRelayedEvent_WhenEachClockSample_ShouldAcceptIt', () => {
    expect(Object.keys(clocks.events)).toEqual([
      'audienceState',
      'pollControl',
      'wordCloud',
      'openText',
    ]);
    for (const [name, event] of Object.entries(clocks.events)) {
      const wire: unknown = JSON.parse(JSON.stringify(event));
      expect(parseRelayedEvent(wire), name).toEqual(event);
    }
  });

  // A quiz adds `quiz` to the activity and the presenter's view, and the apps in the stores take it with the same checks.
  it('parseRelayedEvent_WhenEachQuizSample_ShouldAcceptIt', () => {
    const states = Object.entries(quiz.states);
    expect(states.length).toBeGreaterThan(30);
    for (const [name, state] of states) {
      for (const event of [state.audienceState, state.pollControl]) {
        const wire: unknown = JSON.parse(JSON.stringify(event));
        expect(parseRelayedEvent(wire), `${name} ${event.type}`).toEqual(event);
      }
    }
  });

  it('parseRelayedEvent_WhenTypeUnknown_ShouldReturnNull', () => {
    expect(parseRelayedEvent({ type: 'somethingNew' })).toBeNull();
    expect(parseRelayedEvent({})).toBeNull();
    expect(parseRelayedEvent(null)).toBeNull();
    expect(parseRelayedEvent('caption')).toBeNull();
    expect(parseRelayedEvent([])).toBeNull();
  });

  it('parseRelayedEvent_WhenTypedFieldsWrong_ShouldReturnNull', () => {
    expect(parseRelayedEvent({ ...samples.caption, kind: 'draft' })).toBeNull();
    expect(parseRelayedEvent({ ...samples.caption, text: 7 })).toBeNull();
    expect(parseRelayedEvent({ ...samples.captionsState, listening: 'en' })).toBeNull();
    expect(parseRelayedEvent({ ...samples.captionsState, state: 'on' })).toBeNull();
    expect(parseRelayedEvent({ ...samples.audienceState, phase: 'paused' })).toBeNull();
    expect(
      parseRelayedEvent({ ...samples.readingIn, counts: [{ code: 'en', count: 1 }] }),
    ).toBeNull();
  });

  it('parseRelayedEvent_WhenCaptionHasRevision_ShouldKeepIt', () => {
    expect(parseRelayedEvent({ ...samples.caption, revision: 2 })).toMatchObject({ revision: 2 });
  });

  const bad = (name: keyof typeof samples, change: Record<string, unknown>) => ({
    ...samples[name],
    ...change,
  });
  const without = (name: keyof typeof samples, key: string) => {
    const copy: Record<string, unknown> = { ...samples[name] };
    delete copy[key];
    return copy;
  };
  const control = (name: 'pollControl' | 'questionControl', change: Record<string, unknown>) => ({
    type: name,
    control: { ...samples[name].control, ...change },
  });

  it('parseRelayedEvent_WhenAudienceStateMalformed_ShouldReturnNull', () => {
    const state = samples.audienceState;
    expect(parseRelayedEvent({ type: 'audienceState' })).toBeNull();
    expect(parseRelayedEvent(bad('audienceState', { current: {} }))).toBeNull();
    expect(
      parseRelayedEvent(bad('audienceState', { current: { ...state.current, slots: null } })),
    ).toBeNull();
    expect(
      parseRelayedEvent(bad('audienceState', { current: { ...state.current, step: 9 } })),
    ).toBeNull();
    expect(parseRelayedEvent(bad('audienceState', { room: {} }))).toBeNull();
    expect(parseRelayedEvent(bad('audienceState', { activity: {} }))).toBeNull();
    expect(parseRelayedEvent(bad('audienceState', { language: { code: 'th' } }))).toBeNull();
    expect(parseRelayedEvent(without('audienceState', 'activity'))).toBeNull();
    expect(parseRelayedEvent(bad('audienceState', { phase: 'lobby' }))).toBeNull();
  });

  it('parseRelayedEvent_WhenAudienceEndedOrJoinedCountMalformed_ShouldReturnNull', () => {
    expect(parseRelayedEvent(bad('audienceEnded', { seq: 'x' }))).toBeNull();
    expect(parseRelayedEvent({ type: 'joinedCount' })).toBeNull();
    expect(parseRelayedEvent(bad('joinedCount', { count: -1 }))).toBeNull();
    expect(parseRelayedEvent(bad('joinedCount', { revision: 'x' }))).toBeNull();
  });

  it('parseRelayedEvent_WhenReadingInMalformed_ShouldReturnNull', () => {
    expect(parseRelayedEvent({ type: 'readingIn' })).toBeNull();
    expect(parseRelayedEvent(bad('readingIn', { counts: {} }))).toBeNull();
    expect(
      parseRelayedEvent(bad('readingIn', { counts: [{ code: 'en', count: 1, listeners: -1 }] })),
    ).toBeNull();
  });

  it('parseRelayedEvent_WhenPollTallyMalformed_ShouldReturnNull', () => {
    expect(parseRelayedEvent({ type: 'pollTally' })).toBeNull();
    expect(parseRelayedEvent(bad('pollTally', { counts: [1, 'x'] }))).toBeNull();
    expect(parseRelayedEvent(bad('pollTally', { answered: null }))).toBeNull();
    expect(parseRelayedEvent(without('pollTally', 'round'))).toBeNull();
  });

  it('parseRelayedEvent_WhenPollControlMalformed_ShouldReturnNull', () => {
    expect(parseRelayedEvent({ type: 'pollControl' })).toBeNull();
    expect(parseRelayedEvent({ type: 'pollControl', control: {} })).toBeNull();
    expect(parseRelayedEvent(control('pollControl', { phase: 'paused' }))).toBeNull();
    expect(parseRelayedEvent(control('pollControl', { options: [1] }))).toBeNull();
    expect(parseRelayedEvent(control('pollControl', { settings: { pick: 'one' } }))).toBeNull();
    expect(parseRelayedEvent(control('pollControl', { rounds: [{ number: 1 }] }))).toBeNull();
  });

  it('parseRelayedEvent_WhenQuestionTallyMalformed_ShouldReturnNull', () => {
    expect(parseRelayedEvent({ type: 'questionTally' })).toBeNull();
    expect(parseRelayedEvent(bad('questionTally', { votes: [{ number: 1 }] }))).toBeNull();
    expect(parseRelayedEvent(without('questionTally', 'listRevision'))).toBeNull();
  });

  it('parseRelayedEvent_WhenQuestionControlMalformed_ShouldReturnNull', () => {
    expect(parseRelayedEvent({ type: 'questionControl' })).toBeNull();
    expect(parseRelayedEvent({ type: 'questionControl', control: {} })).toBeNull();
    expect(
      parseRelayedEvent(control('questionControl', { questions: [{ number: 1 }] })),
    ).toBeNull();
    expect(parseRelayedEvent(control('questionControl', { counts: { open: 1 } }))).toBeNull();
    expect(parseRelayedEvent(control('questionControl', { reactions: { heart: 1 } }))).toBeNull();
    expect(parseRelayedEvent(control('questionControl', { here: {} }))).toBeNull();
  });

  it('parseRelayedEvent_WhenReactionsMalformed_ShouldReturnNull', () => {
    expect(parseRelayedEvent({ type: 'reactions' })).toBeNull();
    expect(parseRelayedEvent(bad('reactions', { counts: { heart: 1 } }))).toBeNull();
    expect(parseRelayedEvent(without('reactions', 'slide'))).toBeNull();
  });

  it('parseRelayedEvent_WhenWordCloudMalformed_ShouldReturnNull', () => {
    expect(parseRelayedEvent({ type: 'wordCloud' })).toBeNull();
    expect(parseRelayedEvent(bad('wordCloud', { words: [{ text: 'a' }] }))).toBeNull();
    expect(parseRelayedEvent(bad('wordCloud', { phase: 'draft' }))).toBeNull();
    expect(parseRelayedEvent(without('wordCloud', 'round'))).toBeNull();
    expect(parseRelayedEvent(without('wordCloud', 'guests'))).toBeNull();
  });

  it('parseRelayedEvent_WhenOpenTextMalformed_ShouldReturnNull', () => {
    expect(parseRelayedEvent({ type: 'openText' })).toBeNull();
    expect(parseRelayedEvent(bad('openText', { answers: [{ number: 1, text: 'a' }] }))).toBeNull();
    expect(parseRelayedEvent(bad('openText', { revealed: 'yes' }))).toBeNull();
    expect(parseRelayedEvent(without('openText', 'answers'))).toBeNull();
  });

  it('parseRelayedEvent_WhenCaptionOrCaptionsStateIncomplete_ShouldReturnNull', () => {
    expect(parseRelayedEvent({ type: 'caption' })).toBeNull();
    expect(parseRelayedEvent({ type: 'captionsState' })).toBeNull();
    expect(parseRelayedEvent(without('caption', 'slide'))).toBeNull();
    expect(parseRelayedEvent(without('captionsState', 'speakerName'))).toBeNull();
  });
});
