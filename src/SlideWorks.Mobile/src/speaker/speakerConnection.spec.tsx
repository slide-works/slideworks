import { fakeHub } from '../test-support/fakeHub';
import {
  aControlTaken,
  aPresentationControl,
  aSpeakerState,
} from '../test-support/liveSpeech/builders';
import { connectSpeaker, type SpeakerConnection } from './speakerConnection';
import type { SpeakerControl } from './types';

const deckId = '7Kq2abcdEFGH';
const target = { deckId, clientId: 'me', label: 'My phone', timeZone: 'UTC' };

// A promise the test settles by hand, so the order of the take's answer and a control event is exact.
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => (resolve = done));
  return { promise, resolve };
}
const flush = () => new Promise((done) => setTimeout(done, 0));

function setUp() {
  const hub = fakeHub();
  const take = deferred<ReturnType<typeof aControlTaken>>();
  hub.respond('JoinPresentation', { state: aSpeakerState(), clockMinutes: 0 });
  hub.respond('JoinDeck', {});
  hub.respond('WatchAudience', {});
  hub.respond('TakeControl', () => take.promise);
  const controls: SpeakerControl[] = [];
  const connection: SpeakerConnection = connectSpeaker(target, () => 'secret', {
    status: () => undefined,
    state: () => undefined,
    control: (control) => void controls.push(control),
    reading: () => undefined,
    deckChanged: () => undefined,
  });
  return { hub, take, controls, connection };
}

const takenBy = (clientId: string, name: string, captionsState: 'off' | 'paused') =>
  aControlTaken({
    control: aPresentationControl({ clientId, name }),
    captions: { ...aControlTaken().captions, state: captionsState },
  });

describe('connectSpeaker take control', () => {
  it('speakerConnection_WhenANewerControlEventBeatsThePendingTake_ShouldIgnoreTheTakesControl', async () => {
    const { hub, take, controls, connection } = setUp();
    await flush();
    expect(hub.invokes.filter((c) => c.method === 'TakeControl')).toHaveLength(1);

    hub.emit('presentationControl', aPresentationControl({ clientId: 'other', name: 'Sam Lee' }));
    take.resolve(takenBy('me', 'Me', 'paused'));
    await flush();

    const last = controls[controls.length - 1];
    expect(last.mine).toBe(false);
    expect(last.name).toBe('Sam Lee');
    expect(controls.some((control) => control.mine)).toBe(false);
    connection.stop();
  });

  it('speakerConnection_WhenNoControlEventArrivesFirst_ShouldApplyTheTake', async () => {
    const { take, controls, connection } = setUp();
    await flush();

    take.resolve(takenBy('me', 'Me', 'paused'));
    await flush();

    expect(controls[controls.length - 1]).toEqual({ mine: true, name: 'Me', handedCaptions: true });
    connection.stop();
  });

  it('speakerConnection_WhenTheTakesOwnEventArrivesFirst_ShouldStillApplyHandedCaptions', async () => {
    const { hub, take, controls, connection } = setUp();
    await flush();

    hub.emit('presentationControl', aPresentationControl({ clientId: 'me', name: 'Me' }));
    take.resolve(takenBy('me', 'Me', 'paused'));
    await flush();

    expect(controls[controls.length - 1]).toEqual({ mine: true, name: 'Me', handedCaptions: true });
    connection.stop();
  });
});
