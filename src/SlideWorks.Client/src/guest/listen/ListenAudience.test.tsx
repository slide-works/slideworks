import { act, createElement, useEffect, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { configurePlatform, platform } from '@slideworks/core/platform';
import { captionLine, captionsState } from '../../test-support/fixtures/captions';
import { audienceState, guestView } from '../../test-support/fixtures/guestStates';
import { FakeScreenLock } from '../../test-support/listen/FakeScreenLock';
import { FakeSpeechEngine } from '../../test-support/listen/FakeSpeechEngine';
import { GuestLanguageContext } from '../language/GuestLanguageContext';
import { useAudience } from '../useAudience';
import { ListenProvider } from './ListenProvider';
import { useListen } from './useListen';
import type { ListenControl } from './types';

// The real pair: useAudience's SetListening on a hub connection the test drives, under the real controller.
const fake = vi.hoisted(() => {
  const handlers: Record<string, (...args: unknown[]) => void> = {};
  const connection = {
    start: vi.fn(async () => undefined),
    stop: vi.fn(async () => undefined),
    state: 'Connected' as string,
    invoke: vi.fn(),
    on: vi.fn((name: string, handler: (...args: unknown[]) => void) => (handlers[name] = handler)),
    onreconnecting: vi.fn((handler: () => void) => (handlers.reconnecting = handler)),
    onreconnected: vi.fn((handler: () => void) => (handlers.reconnected = handler)),
    onclose: vi.fn((handler: () => void) => (handlers.close = handler)),
  };
  return { connection, handlers, get: vi.fn() };
});
vi.mock('../../realtime/audienceConnection', () => ({
  createAudienceConnection: () => fake.connection,
}));
vi.mock('../../api/client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../api/client')>()),
  api: { get: fake.get },
}));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const CODE = '482913';
const initial = guestView('live');
let root: Root;
const seen = { current: null as unknown as ListenControl };
const listen = new Proxy({} as ListenControl, {
  get: (_t, key) => seen.current[key as keyof ListenControl],
});
const engine = { current: new FakeSpeechEngine() };
const lock = { current: new FakeScreenLock() };

function Probe(): ReactNode {
  const control = useListen();
  useEffect(() => {
    seen.current = control;
  });
  return null;
}
function Page({ showListen = true }: { showListen?: boolean }): ReactNode {
  const audience = useAudience(CODE, initial, () => 0, 'th');
  if (!showListen) return null;
  return (
    <GuestLanguageContext value="th">
      <ListenProvider
        captions={audience.captions}
        setListening={audience.setListening}
        audienceStatus={audience.status}
        speakerName="Sam"
        engine={engine.current}
        screenLock={lock.current}
      >
        <Probe />
      </ListenProvider>
    </GuestLanguageContext>
  );
}

const hubCalls = (method: string) =>
  fake.connection.invoke.mock.calls.filter(([name]) => name === method);
const listeningCalls = () => hubCalls('SetListening').map(([, , value]) => value as boolean);
const flush = () => act(async () => undefined);
const hear = (event: unknown) => act(async () => void fake.handlers.audienceEvent(event));

beforeEach(async () => {
  vi.clearAllMocks();
  fake.connection.state = 'Connected';
  fake.connection.invoke.mockResolvedValue(audienceState({ seq: 50 }));
  fake.get.mockResolvedValue(initial);
  engine.current = new FakeSpeechEngine();
  engine.current.voiceList = [{ id: 'th1', name: 'Kanya', lang: 'th-TH', local: true }];
  lock.current = new FakeScreenLock();
  root = createRoot(document.createElement('div'));
  await act(async () => root.render(createElement(Page)));
  await flush();
  await hear(captionsState('pausedLeftApp', { state: 'live', pausedBy: null, listening: ['en'] }));
});
afterEach(() => act(() => root.unmount()));

describe('ListenProvider with useAudience', () => {
  it('listenAudience_WhenStarted_ShouldInvokeSetListeningOnTheHub', async () => {
    expect(listen.shown).toBe(true);
    await act(async () => listen.start({ voiceId: 'th1', rate: 1, zhHant: null }));
    expect(fake.connection.invoke).toHaveBeenCalledWith('SetListening', CODE, true);
    await hear(captionLine('finalTranslated', { seq: 7, lang: 'th', from: 'en' }));
    expect(engine.current.spoken.at(-1)?.utterance).toMatchObject({
      lang: 'th-TH',
      voiceId: 'th1',
    });
    expect(listen.status).toBe('listening');
  });

  it('listenAudience_WhenStopped_ShouldInvokeSetListeningFalse', async () => {
    await act(async () => listen.start({ voiceId: 'th1', rate: 1, zhHant: null }));
    await act(async () => listen.stop());
    expect(listeningCalls()).toEqual([true, false]);
  });

  it('listenAudience_WhenHubRefusesSetListening_ShouldKeepSpeakingAndSendAgainAfterRejoin', async () => {
    fake.connection.invoke.mockImplementation(async (name: string) => {
      if (name === 'SetListening') throw new Error('Failed. HubException: not_joined');
      return audienceState({ seq: 50 });
    });
    await act(async () => listen.start({ voiceId: 'th1', rate: 1, zhHant: null }));
    await hear(captionLine('finalTranslated', { seq: 7, lang: 'th', from: 'en' }));
    expect(listen.status).toBe('listening');
    expect(engine.current.spoken).toHaveLength(1);
    fake.connection.invoke.mockResolvedValue(audienceState({ seq: 51 }));
    await act(async () => fake.handlers.reconnecting());
    await act(async () => fake.handlers.reconnected());
    await flush();
    expect(listeningCalls()).toEqual([true, true]);
    // The rejoin came first, then SetListening.
    const names = fake.connection.invoke.mock.calls.map(([name]) => name as string);
    expect(names.at(-1)).toBe('SetListening');
    expect(names.lastIndexOf('JoinAudience')).toBeLessThan(names.lastIndexOf('SetListening'));
  });

  it('listenAudience_WhenReconnectedWhileListening_ShouldSendSetListeningAfterTheRejoin', async () => {
    await act(async () => listen.start({ voiceId: 'th1', rate: 1, zhHant: null }));
    await act(async () => fake.handlers.reconnecting());
    await act(async () => fake.handlers.reconnected());
    await flush();
    expect(listeningCalls()).toEqual([true, true]);
  });

  it('listenAudience_WhenSpeakerSpeaksTheGuestsLanguage_ShouldStopAndSendFalse', async () => {
    await act(async () => listen.start({ voiceId: 'th1', rate: 1, zhHant: null }));
    await hear(
      captionsState('pausedLeftApp', { state: 'live', pausedBy: null, listening: ['th'] }),
    );
    expect(listen.shown).toBe(false);
    expect(listen.status).toBe('off');
    expect(listeningCalls()).toEqual([true, false]);
  });

  it('listenAudience_WhenProviderHasSpeakerName_ShouldExposeItThroughUseListen', () => {
    expect(listen.speakerName).toBe('Sam');
  });

  it('listenAudience_WhenPersistentStoreThrows_ShouldStillStartListening', async () => {
    const original = platform();
    const boom = () => {
      throw new Error('blocked');
    };
    configurePlatform({ ...original, persistentStore: boom });
    try {
      await act(async () => root.unmount());
      root = createRoot(document.createElement('div'));
      await act(async () => root.render(createElement(Page)));
      await flush();
      await hear(
        captionsState('pausedLeftApp', { state: 'live', pausedBy: null, listening: ['en'] }),
      );
      await act(async () => listen.start({ voiceId: 'th1', rate: 1, zhHant: null }));
      expect(listen.status).toBe('listening');
    } finally {
      configurePlatform(original);
    }
  });

  it('listenAudience_WhenUnmountedWhileListening_ShouldInvokeSetListeningFalse', async () => {
    await act(async () => listen.start({ voiceId: 'th1', rate: 1, zhHant: null }));
    // GuestFollowing unmounts when the talk ends; useAudience stays connected.
    await act(async () => root.render(createElement(Page, { showListen: false })));
    expect(listeningCalls()).toEqual([true, false]);
  });
});
