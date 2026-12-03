import { HubConnectionState } from '@microsoft/signalr';
import type { AppToGuest, GuestToApp } from '@slideworks/core/liveSpeech/guestBridge';
import type { HubLink } from '@slideworks/core/realtime/hub';
import {
  GEN_FIRST,
  GEN_RELOADED,
  RELAY_CODE,
  RELAY_TRANSCRIPT,
} from '@slideworks/core/test-support/relayTranscript';
import { describe, expect, it, vi } from 'vitest';
import { createAudienceConnection } from './audienceConnection';
import { createRelayLink, type RelayWindow } from './relayLink';

// A window the app posts on: it records what the page posts, and delivers what the app sends.
export function fakeAppWindow() {
  const onWindow = new EventTarget();
  const onDocument = new EventTarget();
  const posts: GuestToApp[] = [];
  const win: RelayWindow = {
    ReactNativeWebView: { postMessage: (m) => posts.push(JSON.parse(m) as GuestToApp) },
    addEventListener: (type, listener) => onWindow.addEventListener(type, listener),
    removeEventListener: (type, listener) => onWindow.removeEventListener(type, listener),
    document: {
      addEventListener: (type, listener) => onDocument.addEventListener(type, listener),
      removeEventListener: (type, listener) => onDocument.removeEventListener(type, listener),
    },
  };
  const deliver = (m: AppToGuest, to: 'window' | 'document' = 'window') =>
    (to === 'window' ? onWindow : onDocument).dispatchEvent(
      new MessageEvent('message', { data: JSON.stringify(m) }),
    );
  return { win, posts, deliver };
}

const flush = async () => {
  for (let i = 0; i < 5; i++) await Promise.resolve();
};

function connected(gen = GEN_FIRST) {
  const app = fakeAppWindow();
  const link = createRelayLink({ win: app.win, newGen: () => gen });
  const started = link.start();
  app.deliver({ type: 'hub.started', gen, id: 1 });
  return { ...app, link, started };
}

describe('relayLink', () => {
  it('relayLink_WhenTranscriptReplayed_ShouldMatchEveryStep', async () => {
    let app = fakeAppWindow();
    let gen = GEN_FIRST;
    let link: HubLink = createRelayLink({ win: app.win, newGen: () => gen });
    const events: unknown[] = [];
    const lifecycle: string[] = [];
    const pending = new Map<number, Promise<unknown>>();
    const outcomes = new Map<number, { ok: boolean; value: unknown }>();
    let started: Promise<void> | undefined;
    const wire = (l: HubLink) => {
      l.on('audienceEvent', (event) => events.push(event));
      l.onreconnecting(() => lifecycle.push('reconnecting'));
      l.onreconnected(() => lifecycle.push('reconnected'));
      l.onclose((error) => lifecycle.push(`close:${error?.message ?? 'null'}`));
    };
    wire(link);
    let expectedEvents = 0;
    for (const step of RELAY_TRANSCRIPT) {
      if (step.from === 'page') {
        const m = step.message;
        if (m.type === 'hub.start') {
          if (m.gen !== gen) {
            // A reload: a new page load, a new link with a new gen.
            app = fakeAppWindow();
            gen = m.gen;
            link = createRelayLink({ win: app.win, newGen: () => gen });
            wire(link);
          }
          started = link.start();
        } else if (m.type === 'hub.invoke') {
          const call = link.invoke(m.method, ...m.args);
          pending.set(m.id, call);
          call.then(
            (value) => outcomes.set(m.id, { ok: true, value }),
            (error: Error) => outcomes.set(m.id, { ok: false, value: error.message }),
          );
        } else if (m.type === 'hub.send') await link.send(m.method, ...m.args);
        else if (m.type === 'hub.stop') await link.stop();
        expect(app.posts.at(-1), step.note).toEqual(m);
      } else if (step.from === 'app') {
        const m = step.message;
        app.deliver(m);
        await flush();
        if (m.type === 'hub.started') {
          await started;
          expect(link.state, step.note).toBe(HubConnectionState.Connected);
        } else if (m.type === 'hub.result') {
          expect(outcomes.get(m.id), step.note).toEqual(
            m.ok ? { ok: true, value: m.value } : { ok: false, value: m.message },
          );
        } else if (m.type === 'hub.event') {
          expectedEvents++;
          expect(events.length, step.note).toBe(expectedEvents);
          expect(events.at(-1), step.note).toEqual(m.args[0]);
        } else if (m.type === 'hub.reconnecting') {
          expect(link.state, step.note).toBe(HubConnectionState.Reconnecting);
          expect(lifecycle.at(-1)).toBe('reconnecting');
        } else if (m.type === 'hub.reconnected') {
          expect(link.state, step.note).toBe(HubConnectionState.Connected);
          expect(lifecycle.at(-1)).toBe('reconnected');
        } else if (m.type === 'hub.closed') {
          expect(link.state, step.note).toBe(HubConnectionState.Disconnected);
        }
      } else if (step.from === 'local') {
        const { method, id, code } = step.rejects;
        if (id === undefined) {
          await expect(link.invoke(method), step.note).rejects.toThrow(code);
          expect(app.posts.every((p) => !('method' in p) || p.method !== method)).toBe(true);
        } else {
          await expect(pending.get(id), step.note).rejects.toThrow(code);
        }
      }
      // 'hub' steps are native's own calls and 'dropped' steps never reach the page: nothing to do on this side.
    }
    // The first gen's late result never reached the new link, and onclose fired once for the whole conversation.
    expect(lifecycle.filter((entry) => entry.startsWith('close'))).toEqual([
      'close:Connection closed.',
    ]);
    expect(RELAY_CODE).toBe('482913');
    expect(GEN_RELOADED).not.toBe(GEN_FIRST);
  });

  it('relayLink_WhenInvokeRefused_ShouldRejectWithHubExceptionText', async () => {
    const { link, deliver, started } = connected();
    await started;
    const text =
      "An unexpected error occurred invoking 'JoinAudience' on the server. HubException: no_session";
    const call = link.invoke('JoinAudience', RELAY_CODE);
    deliver({ type: 'hub.result', gen: GEN_FIRST, id: 2, ok: false, message: text });
    await expect(call).rejects.toThrow(text);
  });

  it('relayLink_WhenAppSendsReconnecting_ShouldCallOnReconnecting', async () => {
    const { link, deliver, started } = connected();
    await started;
    const reconnecting = vi.fn();
    const reconnected = vi.fn();
    link.onreconnecting(reconnecting);
    link.onreconnected(reconnected);
    deliver({ type: 'hub.reconnecting', gen: GEN_FIRST });
    expect(reconnecting).toHaveBeenCalledOnce();
    expect(link.state).toBe(HubConnectionState.Reconnecting);
    deliver({ type: 'hub.reconnected', gen: GEN_FIRST }, 'document');
    expect(reconnected).toHaveBeenCalledOnce();
    expect(link.state).toBe(HubConnectionState.Connected);
  });

  it('relayLink_WhenPageReloads_ShouldStartAgain', async () => {
    const first = connected(GEN_FIRST);
    await first.started;
    const app = fakeAppWindow();
    const reloaded = createRelayLink({ win: app.win, newGen: () => GEN_RELOADED });
    const started = reloaded.start();
    expect(app.posts).toEqual([{ type: 'hub.start', gen: GEN_RELOADED, id: 1 }]);
    expect(reloaded.state).toBe(HubConnectionState.Connecting);
    app.deliver({ type: 'hub.started', gen: GEN_RELOADED, id: 1 });
    await started;
    expect(reloaded.state).toBe(HubConnectionState.Connected);
  });

  it('relayLink_WhenMethodNotRelayed_ShouldRejectRelayRefused', async () => {
    const { link, posts, started } = connected();
    await started;
    await expect(link.invoke('SetListening', RELAY_CODE, true)).rejects.toThrow('relay_refused');
    await expect(link.send('SendCaption', 'x')).rejects.toThrow('relay_refused');
    expect(posts).toHaveLength(1);
  });

  it('relayLink_WhenSendCalled_ShouldPostHubSend', async () => {
    const { link, posts, started } = connected();
    await started;
    await link.send('WatchPoll', RELAY_CODE);
    expect(posts.at(-1)).toEqual({
      type: 'hub.send',
      gen: GEN_FIRST,
      method: 'WatchPoll',
      args: [RELAY_CODE],
    });
  });

  it('relayLink_WhenClosedWithPendingInvoke_ShouldRejectRelayGone', async () => {
    const { link, deliver, started } = connected();
    await started;
    const onclose = vi.fn();
    link.onclose(onclose);
    const call = link.invoke('WatchPoll', RELAY_CODE);
    deliver({ type: 'hub.closed', gen: GEN_FIRST, message: null });
    await expect(call).rejects.toThrow('relay_gone');
    expect(onclose).toHaveBeenCalledExactlyOnceWith(undefined);
    expect(link.state).toBe(HubConnectionState.Disconnected);
  });

  it('relayLink_WhenResultCarriesOldGen_ShouldDropIt', async () => {
    const { link, deliver, started } = connected();
    await started;
    const handler = vi.fn();
    link.on('audienceEvent', handler);
    const call = link.invoke('JoinAudience', RELAY_CODE);
    let settled = false;
    call.then(
      () => (settled = true),
      () => (settled = true),
    );
    deliver({ type: 'hub.result', gen: GEN_RELOADED, id: 2, ok: true, value: {} });
    deliver({ type: 'hub.closed', gen: GEN_RELOADED, message: 'x' });
    await flush();
    expect(settled).toBe(false);
    expect(link.state).toBe(HubConnectionState.Connected);
    expect(handler).not.toHaveBeenCalled();
  });

  it('relayLink_WhenStopped_ShouldBeDisconnectedAndPostHubStop', async () => {
    const { link, posts, deliver, started } = connected();
    await started;
    const onclose = vi.fn();
    link.onclose(onclose);
    await link.stop();
    expect(posts.at(-1)).toEqual({ type: 'hub.stop', gen: GEN_FIRST });
    expect(link.state).toBe(HubConnectionState.Disconnected);
    deliver({ type: 'hub.closed', gen: GEN_FIRST, message: null });
    expect(onclose).not.toHaveBeenCalled();
  });

  it('relayLink_WhenStartFails_ShouldRejectAndBeDisconnected', async () => {
    const { win, posts, deliver } = fakeAppWindow();
    const link = createRelayLink({ win, newGen: () => GEN_FIRST });
    const started = link.start();
    expect(posts).toEqual([{ type: 'hub.start', gen: GEN_FIRST, id: 1 }]);
    deliver({ type: 'hub.startFailed', gen: GEN_FIRST, id: 1, message: 'relay_gone' });
    await expect(started).rejects.toThrow('relay_gone');
    expect(link.state).toBe(HubConnectionState.Disconnected);
  });

  it('relayLink_WhenResultsArriveOutOfOrder_ShouldRouteEachById', async () => {
    const { link, deliver, started } = connected();
    await started;
    const a = link.invoke('JoinAudience', RELAY_CODE);
    const b = link.invoke('SetLanguage', RELAY_CODE, 'th');
    deliver({ type: 'hub.result', gen: GEN_FIRST, id: 3, ok: true, value: 'second' });
    deliver({ type: 'hub.result', gen: GEN_FIRST, id: 2, ok: true, value: 'first' });
    await expect(a).resolves.toBe('first');
    await expect(b).resolves.toBe('second');
  });

  it('createAudienceConnection_WhenBridgeDetected_ShouldReturnTheRelayLink', () => {
    const { win, posts } = fakeAppWindow();
    const link = createAudienceConnection({ ...win, slideWorksApp: { bridge: 1 } });
    void link.start();
    expect(posts).toMatchObject([{ type: 'hub.start', id: 1 }]);
  });
});
