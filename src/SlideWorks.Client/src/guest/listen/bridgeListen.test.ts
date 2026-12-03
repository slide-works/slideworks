import { describe, expect, it, vi } from 'vitest';
import { createBridgeListen, viewOf } from './bridgeListen';

function appWindow(withBridge = true) {
  const posted: unknown[] = [];
  const win = new EventTarget() as unknown as Window & {
    slideWorksApp?: { bridge: number };
    ReactNativeWebView?: { postMessage(m: string): void };
  };
  (win as unknown as { document: EventTarget }).document = new EventTarget();
  if (withBridge) {
    win.slideWorksApp = { bridge: 1 };
    win.ReactNativeWebView = { postMessage: (m) => posted.push(JSON.parse(m)) };
  }
  return { win, posted };
}

const listenState = {
  type: 'listenState',
  status: 'paused',
  readingSeq: 4,
  nextSeq: 5,
  skipped: 2,
  skippedAt: 1000,
};

describe('bridgeListen', () => {
  it('bridgeListen_WhenAppSendsListenState_ShouldUpdateView', () => {
    const { win } = appWindow();
    const bridge = createBridgeListen(win)!;
    const views: unknown[] = [];
    bridge.onListenState((s) => views.push(viewOf(s)));
    win.dispatchEvent(new MessageEvent('message', { data: JSON.stringify(listenState) }));
    (win.document as unknown as EventTarget).dispatchEvent(
      new MessageEvent('message', {
        data: JSON.stringify({ ...listenState, status: 'listening' }),
      }),
    );
    win.dispatchEvent(new MessageEvent('message', { data: 'not json' }));
    expect(views).toEqual([
      { status: 'paused', readingSeq: 4, nextSeq: 5, skipped: 2, skippedAt: 1000 },
      { status: 'listening', readingSeq: 4, nextSeq: 5, skipped: 2, skippedAt: 1000 },
    ]);
  });

  it('bridgeListen_WhenNoBridge_ShouldBeNull', () => {
    expect(createBridgeListen(appWindow(false).win)).toBeNull();
  });

  it('bridgeListen_WhenGuestJoined_ShouldPostGuestReady', () => {
    const { win, posted } = appWindow();
    createBridgeListen(win)!.guestReady('482913', 'th', true);
    expect(posted).toEqual([
      { type: 'guestReady', code: '482913', language: 'th', showsListen: true },
    ]);
  });

  it('bridgeListen_WhenListenTapped_ShouldPostListenTapped', () => {
    const { win, posted } = appWindow();
    createBridgeListen(win)!.listenTapped();
    expect(posted).toEqual([{ type: 'listenTapped' }]);
  });

  it('bridgeListen_WhenStopTapped_ShouldPostStopTapped', () => {
    const { win, posted } = appWindow();
    createBridgeListen(win)!.stopTapped();
    expect(posted).toEqual([{ type: 'stopTapped' }]);
  });

  it('bridgeListen_WhenLanguageChanges_ShouldPostLanguage', () => {
    const { win, posted } = appWindow();
    createBridgeListen(win)!.language(null, false);
    expect(posted).toEqual([{ type: 'language', language: null, showsListen: false }]);
  });

  it('bridgeListen_WhenUnsubscribed_ShouldStopListening', () => {
    const { win } = appWindow();
    const cb = vi.fn();
    createBridgeListen(win)!.onListenState(cb)();
    win.dispatchEvent(new MessageEvent('message', { data: JSON.stringify(listenState) }));
    expect(cb).not.toHaveBeenCalled();
  });
});
