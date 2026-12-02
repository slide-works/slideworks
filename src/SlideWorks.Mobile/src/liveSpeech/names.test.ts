import { describe, expect, it } from 'vitest';
import { HUB_EVENTS, HUB_METHODS, HUB_REFUSALS } from '@slideworks/core/liveSpeech/hubNames';
import { SPEAKER_VIEW_MESSAGES } from '@slideworks/core/liveSpeech/speakerView';
import hubCaptionsJson from '../../../contracts/hub-captions.json';
import speakerViewMessagesJson from '../../../contracts/speaker-view-messages.json';

// A name typed differently here and in C# fails (L13): the samples are what a C# test reads too. The names cover the
// control calls too: TakeControl, presentationControl and not_in_control.
describe('names', () => {
  it('hub methods, events and refusals match hub-captions.json', () => {
    expect(Object.values(HUB_METHODS).sort()).toEqual([...hubCaptionsJson.methods].sort());
    expect(Object.values(HUB_EVENTS).sort()).toEqual([...hubCaptionsJson.events].sort());
    expect(HUB_REFUSALS).toEqual(hubCaptionsJson.refusals);
    expect(hubCaptionsJson.methods).toContain('TakeControl');
    expect(hubCaptionsJson.events).toContain('presentationControl');
    expect(hubCaptionsJson.refusals.notInControl).toBe('not_in_control');
  });

  it('speaker view messages match speaker-view-messages.json', () => {
    const types = (group: Record<string, { type: string }>) =>
      Object.values(group)
        .map((m) => m.type)
        .sort();
    expect(types(speakerViewMessagesJson.toPage)).toEqual([...SPEAKER_VIEW_MESSAGES.toPage].sort());
    expect(types(speakerViewMessagesJson.fromPage)).toEqual(
      [...SPEAKER_VIEW_MESSAGES.fromPage].sort(),
    );
  });
});
