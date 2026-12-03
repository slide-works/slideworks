import { act, createElement, useEffect } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import type { AppToGuest, GuestToApp } from '@slideworks/core/liveSpeech/guestBridge';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { audienceState, guestView } from '../test-support/fixtures/guestStates';
import { useAudience, type Audience } from './useAudience';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

type BridgeWindow = Window & {
  slideWorksApp?: unknown;
  ReactNativeWebView?: unknown;
};
const appWindow = window as BridgeWindow;

const posts: GuestToApp[] = [];
const fromApp = (message: AppToGuest) =>
  act(async () => {
    window.dispatchEvent(new MessageEvent('message', { data: JSON.stringify(message) }));
  });
const gen = () => (posts[0] as { gen: number }).gen;
const last = () => posts.at(-1) as Extract<GuestToApp, { type: 'hub.invoke' }>;

let root: Root;
const seen = { current: null as unknown as Audience };
const latest = new Proxy({} as Audience, { get: (_t, key) => seen.current[key as keyof Audience] });

const initial = guestView('live');
const noJitter = () => 0;

function Probe() {
  const audience = useAudience('482913', initial, noJitter, null);
  useEffect(() => {
    seen.current = audience;
  });
  return null;
}

beforeEach(async () => {
  posts.length = 0;
  vi.stubGlobal('crypto', { getRandomValues: (a: Uint32Array) => ((a[0] = 4242), a) });
  appWindow.slideWorksApp = { bridge: 1 };
  appWindow.ReactNativeWebView = {
    postMessage: (m: string) => posts.push(JSON.parse(m) as GuestToApp),
  };
  root = createRoot(document.createElement('div'));
  await act(async () => root.render(createElement(Probe)));
});

afterEach(async () => {
  await act(async () => root.unmount());
  delete appWindow.slideWorksApp;
  delete appWindow.ReactNativeWebView;
  vi.unstubAllGlobals();
});

describe('useAudience over the relay', () => {
  it('useAudience_WhenRelayed_ShouldJoinAndFollowSlides', async () => {
    // The page opens no hub connection: its first message is hub.start on the bridge.
    expect(posts).toEqual([{ type: 'hub.start', gen: 4242, id: 1 }]);
    expect(latest.status).toBe('connecting');

    await fromApp({ type: 'hub.started', gen: gen(), id: 1 });
    expect(last()).toMatchObject({
      type: 'hub.invoke',
      id: 2,
      method: 'JoinAudience',
      args: ['482913'],
    });
    await fromApp({
      type: 'hub.result',
      gen: gen(),
      id: 2,
      ok: true,
      value: audienceState({ seq: 50 }),
    });
    expect(latest.status).toBe('live');
    expect(latest.state.seq).toBe(50);

    // A slide change arrives as a relayed audienceEvent.
    await fromApp({
      type: 'hub.event',
      gen: gen(),
      method: 'audienceEvent',
      args: [audienceState({ seq: 51 }) as never],
    });
    expect(latest.state.seq).toBe(51);

    // A native reconnect: reconnecting, then the page rejoins through the relay and lands on the current state.
    await fromApp({ type: 'hub.reconnecting', gen: gen() });
    expect(latest.status).toBe('reconnecting');
    await fromApp({ type: 'hub.reconnected', gen: gen() });
    expect(last()).toMatchObject({ type: 'hub.invoke', id: 3, method: 'JoinAudience' });
    await fromApp({
      type: 'hub.result',
      gen: gen(),
      id: 3,
      ok: true,
      value: audienceState({ seq: 90 }),
    });
    expect(latest.status).toBe('live');
    expect(latest.state.seq).toBe(90);
  });

  it('useAudience_WhenRelayClosed_ShouldReportOffline', async () => {
    await fromApp({ type: 'hub.started', gen: gen(), id: 1 });
    await fromApp({ type: 'hub.closed', gen: gen(), message: 'Connection closed.' });
    expect(latest.status).toBe('offline');
  });

  it('useAudience_WhenRelayStartFails_ShouldReportOffline', async () => {
    await fromApp({ type: 'hub.startFailed', gen: gen(), id: 1, message: 'relay_gone' });
    expect(latest.status).toBe('offline');
  });
});
