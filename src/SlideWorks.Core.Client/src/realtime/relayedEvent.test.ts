import { describe, expect, it } from 'vitest';
import samples from '../../../contracts/screens/audience-events.json';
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
});
