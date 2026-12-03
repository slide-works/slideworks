import type { AppToGuest } from '@slideworks/core/liveSpeech/guestBridge';
import { fakeGuestConnection } from '../test-support/listen/FakeGuestConnection';
import { createHubRelay } from './hubRelay';

// Pins only the stub: the page's start fails. The task that makes the relay real replaces this spec.
describe('hubRelay', () => {
  it('answers hub.start with hub.startFailed until the relay is real', () => {
    const posted: AppToGuest[] = [];
    const relay = createHubRelay(fakeGuestConnection(), (message) => posted.push(message));
    relay.handle({ type: 'hub.start', gen: 5, id: 1 });
    expect(posted).toEqual([expect.objectContaining({ type: 'hub.startFailed', gen: 5, id: 1 })]);
    relay.dispose();
  });
});
