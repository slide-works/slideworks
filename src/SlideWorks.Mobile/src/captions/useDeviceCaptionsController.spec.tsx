import type { SpeechModelView } from '@slideworks/core/liveSpeech/speechModels';
import { act } from '@testing-library/react-native';
import * as audio from 'expo-audio';
import { StrictMode, useState } from 'react';
import { Text } from 'react-native';
import { LiveSpeechProviders } from '../liveSpeech/LiveSpeechProviders';
import type { SpeakerSession } from '../speaker/types';
import { createDeviceSpeechEngine } from '../speech/createDeviceSpeechEngine';
import { aSpeechModels } from '../test-support/liveSpeech/builders';
import {
  fakeModelStore,
  fakeSpeakerHubLease,
  fakeSpeakerSession,
} from '../test-support/liveSpeech/fakes';
import { liveSpeechServices } from '../test-support/liveSpeech/services';
import { renderScreen } from '../test-support/renderScreen';
import type { CaptionsController } from './types';
import { useDeviceCaptionsController } from './useDeviceCaptionsController';

jest.mock('../speech/createDeviceSpeechEngine', () => ({
  createDeviceSpeechEngine: jest.fn(async () => ({
    start: async () => undefined,
    stop: async () => undefined,
  })),
}));

const view = (id: string, purpose: 'stt' | 'vad', languages: string[]): SpeechModelView => ({
  ...aSpeechModels().models[0],
  id,
  purpose,
  languages,
});
const ready = (m: SpeechModelView) => ({
  id: m.id,
  purpose: m.purpose,
  lang: m.languages[0] ?? null,
  state: 'ready' as const,
  bytes: 1,
  receivedBytes: 1,
  error: null,
});

const vad = view('silero', 'vad', []);
const english = view('en-model', 'stt', ['en']);
const store = fakeModelStore([vad, english], [ready(vad), ready(english)]);

let controller: CaptionsController | null = null;
let setSession: (session: SpeakerSession) => void = () => undefined;
// Holds the session in state, so a test changes it without remounting the screen's providers.
function Host({ initial }: { initial: SpeakerSession }) {
  const [session, set] = useState(initial);
  setSession = set;
  controller = useDeviceCaptionsController(session);
  return <Text>{controller.snapshot().state}</Text>;
}
const tree = (session: SpeakerSession) => (
  <LiveSpeechProviders services={liveSpeechServices({ modelStore: store })}>
    <Host initial={session} />
  </LiveSpeechProviders>
);
const current = (): CaptionsController => {
  if (controller === null) throw new Error('The probe did not render.');
  return controller;
};

describe('useDeviceCaptionsController', () => {
  it('builds a controller over the session’s hub lease and the model store', async () => {
    const hub = fakeSpeakerHubLease(4);
    hub.respond('SetCaptions', {});
    const session = fakeSpeakerSession({ hub });
    await renderScreen(tree(session));

    await act(() => current().start());

    expect(createDeviceSpeechEngine).toHaveBeenCalledWith(store, ['en'], null);
    expect(hub.invokes).toHaveLength(1);
    expect(hub.invokes[0].method).toBe('SetCaptions');
    expect(hub.invokes[0].args[0]).toBe(session.state?.deckId);
    expect(current().snapshot().state).toBe('live');
  });

  it('passes the session’s control and connection status through', async () => {
    const hub = fakeSpeakerHubLease();
    hub.respond('SetCaptions', {});
    const session = fakeSpeakerSession({ hub });
    await renderScreen(tree(session));
    await act(() => current().start());

    await act(async () => setSession({ ...session, status: 'reconnecting' }));
    expect(current().snapshot().state).toBe('offline');

    await act(async () =>
      setSession({ ...session, control: { mine: false, name: 'Sam Lee', handedCaptions: false } }),
    );
    expect(current().snapshot()).toMatchObject({ state: 'paused', pausedBy: 'handedOver' });
    expect(hub.invokes).toHaveLength(1);
  });

  it('hears the lease’s rejoin after mounting, and sends Live then', async () => {
    const hub = fakeSpeakerHubLease();
    hub.respond('SetCaptions', {});
    const session = fakeSpeakerSession({ hub, status: 'reconnecting' });
    await renderScreen(tree(session));
    await act(() => current().start());
    expect(current().snapshot().state).toBe('offline');
    expect(hub.invokes).toHaveLength(0);

    await act(async () => hub.fireRejoined());

    expect(hub.invokes.map((i) => i.method)).toEqual(['SetCaptions']);
    expect(hub.invokes[0].args[1]).toMatchObject({ state: 'live' });
    expect(current().snapshot().state).toBe('live');
  });

  it('starts for real inside StrictMode, after the effect replay', async () => {
    jest.mocked(createDeviceSpeechEngine).mockClear();
    const hub = fakeSpeakerHubLease();
    hub.respond('SetCaptions', {});
    const session = fakeSpeakerSession({ hub });
    const check = jest.spyOn(audio, 'getRecordingPermissionsAsync');
    await renderScreen(<StrictMode>{tree(session)}</StrictMode>);

    await act(() => current().start());

    expect(check).toHaveBeenCalled();
    expect(createDeviceSpeechEngine).toHaveBeenCalledTimes(1);
    expect(hub.invokes.map((i) => i.method)).toEqual(['SetCaptions']);
    expect(hub.invokes[0].args[1]).toMatchObject({ state: 'live' });
    expect(current().snapshot().state).toBe('live');
  });

  it('keeps a listener subscribed across the StrictMode swap, and unsubscribes it for good', async () => {
    const hub = fakeSpeakerHubLease();
    hub.respond('SetCaptions', {});
    const session = fakeSpeakerSession({ hub });
    const listener = jest.fn();
    let unsubscribe: (() => void) | null = null;
    // Subscribed while the screen first renders, before any effect has run, so the swap happens under it.
    function Subscribing({ initial }: { initial: SpeakerSession }) {
      const front = useDeviceCaptionsController(initial);
      controller = front;
      if (unsubscribe === null) unsubscribe = front.subscribe(listener);
      return <Text>{front.snapshot().state}</Text>;
    }
    await renderScreen(
      <StrictMode>
        <LiveSpeechProviders services={liveSpeechServices({ modelStore: store })}>
          <Subscribing initial={session} />
        </LiveSpeechProviders>
      </StrictMode>,
    );
    const front = current();

    await act(() => front.start());
    expect(listener).toHaveBeenCalled();
    expect(front.snapshot().state).toBe('live');

    unsubscribe!();
    listener.mockClear();
    await act(() => front.pause());
    expect(front.snapshot().state).toBe('paused');
    expect(listener).not.toHaveBeenCalled();
  });

  it('copies the session’s connection status into the controller the swap creates', async () => {
    const hub = fakeSpeakerHubLease();
    hub.respond('SetCaptions', {});
    const session = fakeSpeakerSession({ hub, status: 'reconnecting' });
    await renderScreen(<StrictMode>{tree(session)}</StrictMode>);

    await act(() => current().start());
    expect(current().snapshot().state).toBe('offline');
    expect(hub.invokes).toHaveLength(0);

    // The live controller hears the lease's rejoin and sends Live.
    await act(async () => hub.fireRejoined());
    expect(hub.invokes.map((i) => i.method)).toEqual(['SetCaptions']);
  });

  it('copies the session’s control into the controller the swap creates', async () => {
    jest.mocked(createDeviceSpeechEngine).mockClear();
    const hub = fakeSpeakerHubLease();
    hub.respond('SetCaptions', {});
    const session = fakeSpeakerSession({
      hub,
      control: { mine: false, name: 'Sam Lee', handedCaptions: false },
    });
    await renderScreen(<StrictMode>{tree(session)}</StrictMode>);

    await act(() => current().start());
    expect(createDeviceSpeechEngine).not.toHaveBeenCalled();
    expect(hub.invokes).toHaveLength(0);

    await act(async () =>
      setSession({ ...session, control: { mine: true, name: null, handedCaptions: true } }),
    );
    expect(hub.invokes.map((i) => i.method)).toEqual(['SetCaptions']);
    expect(current().snapshot().state).toBe('live');
  });
});
