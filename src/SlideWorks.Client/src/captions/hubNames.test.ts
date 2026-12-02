import hubJson from '@contracts/hub-captions.json' with { type: 'json' };
import { describe, expect, it } from 'vitest';
import { isAudienceEvent } from '../guest/audienceEvents';

// The SPA's half of L13: the event names the client reads are the ones the contract lists.
describe('hub-captions.json', () => {
  it('lists the audience events the client accepts, plus presentationControl', () => {
    expect(hubJson.events).toEqual(['caption', 'captionsState', 'presentationControl']);
    for (const type of ['caption', 'captionsState']) expect(isAudienceEvent({ type })).toBe(true);
    expect(isAudienceEvent({ type: 'presentationControl' })).toBe(false);
  });

  it('lists the hub methods and the not_in_control refusal', () => {
    expect(hubJson.methods).toEqual(['SendCaption', 'SetCaptions', 'TakeControl']);
    expect(hubJson.refusals.notInControl).toBe('not_in_control');
  });
});
