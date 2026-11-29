import { act, render, waitFor } from '@testing-library/react-native';
import { getSpeakerView } from '@slideworks/core/liveSpeech/speakerView';
import { talkTestIds } from '../testIds';
import { ApiError } from '@slideworks/core/client';
import { lightColors } from '../../../theme';
import { MINT_RETRY_DELAYS_MS, NextPicture, SlideView } from './SlideView';

jest.mock('@slideworks/core/liveSpeech/speakerView', () => ({ getSpeakerView: jest.fn() }));
// eslint-disable-next-line @typescript-eslint/no-require-imports
const webview = require('react-native-webview').__test;
const mint = getSpeakerView as jest.Mock;
const token = (n: number) => ({
  url: `https://x/render/d/speaker#token=t${n}`,
  expiresInSeconds: 900,
});

const deferred = <T,>() => {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
};

const now = (
  slide: number,
  step: number,
  black = false,
  title: string | null = null,
  reloadKey = 0,
) => (
  <SlideView
    deckId="d"
    slide={slide}
    step={step}
    black={black}
    title={title}
    reloadKey={reloadKey}
  />
);
const messagesTo = (target: string) =>
  webview.callsFor(target).map((c: { payload: string }) => JSON.parse(c.payload));

async function mounted(ui: React.ReactElement, id: string) {
  const view = await render(ui);
  await waitFor(() => webview.callsFor(id));
  await act(async () => webview.emitMessage(JSON.stringify({ type: 'ready', slides: 12 }), id));
  return view;
}

describe('SlideView', () => {
  beforeEach(() => {
    mint.mockReset();
    mint.mockResolvedValueOnce(token(1)).mockResolvedValue(token(2));
  });

  const shows = () => messagesTo(talkTestIds.slideView);

  it('SlideView_WhenReady_ShouldPostShowMessage', async () => {
    await mounted(now(4, 1), talkTestIds.slideView);
    expect(shows()).toEqual([{ type: 'show', slide: 4, step: 1, black: false }]);
  });

  it.each([
    ['slide', now(5, 1), { type: 'show', slide: 5, step: 1, black: false }],
    ['step', now(4, 2), { type: 'show', slide: 4, step: 2, black: false }],
    ['black', now(4, 1, true), { type: 'show', slide: 4, step: 1, black: true }],
  ])('SlideView_WhenOnly%sChanges_ShouldPostShowMessage', async (_field, changed, expected) => {
    const view = await mounted(now(4, 1), talkTestIds.slideView);
    await view.rerender(changed);
    expect(shows()).toHaveLength(2);
    expect(shows().at(-1)).toEqual(expected);
  });

  it('SlideView_WhenReloadedAndReadyAgain_ShouldShowTitleThenPostShowAgain', async () => {
    const view = await mounted(now(4, 1, false, 'Why now'), talkTestIds.slideView);
    expect(view.queryByTestId(talkTestIds.slideViewTitle)).toBeNull();

    await view.rerender(now(4, 1, false, 'Why now', 1));
    expect(shows().map((m: { type: string }) => m.type)).toEqual(['show', 'reload']);
    expect(view.getByTestId(talkTestIds.slideViewTitle)).toHaveTextContent('Why now');

    await act(async () =>
      webview.emitMessage(JSON.stringify({ type: 'ready', slides: 12 }), talkTestIds.slideView),
    );
    expect(view.queryByTestId(talkTestIds.slideViewTitle)).toBeNull();
    expect(shows().map((m: { type: string }) => m.type)).toEqual(['show', 'reload', 'show']);
  });

  it('SlideView_WhenTitleShown_ShouldUseThemeTextColour', async () => {
    const view = await render(now(4, 1, false, 'Why now'));
    expect(view.getByTestId(talkTestIds.slideViewTitle)).toHaveStyle({ color: lightColors.text });
  });

  it('SlideView_WhenMintsResolveOutOfOrder_ShouldUseTheNewerUrl', async () => {
    const first = deferred<ReturnType<typeof token>>();
    const second = deferred<ReturnType<typeof token>>();
    mint.mockReset().mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
    const view = await render(
      <SlideView deckId="a" slide={1} step={0} black={false} title={null} reloadKey={0} />,
    );
    await view.rerender(
      <SlideView deckId="b" slide={1} step={0} black={false} title={null} reloadKey={0} />,
    );

    const pageOf = (deck: string) => `https://x/render/${deck}/speaker`;
    await act(async () =>
      second.resolve({ url: `${pageOf('b')}#token=t2`, expiresInSeconds: 900 }),
    );
    await act(async () => first.resolve({ url: `${pageOf('a')}#token=t1`, expiresInSeconds: 900 }));

    expect(webview.requestNavigation(pageOf('b'), talkTestIds.slideView)).toBe(true);
    expect(webview.requestNavigation(pageOf('a'), talkTestIds.slideView)).toBe(false);
  });

  describe('when a mint fails', () => {
    beforeEach(() => jest.useFakeTimers());
    afterEach(() => jest.useRealTimers());

    it('SlideView_WhenMintFailsThenRetryTimerFires_ShouldMintAgain', async () => {
      mint.mockReset().mockRejectedValueOnce(new Error('down')).mockResolvedValue(token(2));
      const view = await render(now(1, 0, false, 'Why now'));
      expect(mint).toHaveBeenCalledTimes(1);
      expect(() => webview.callsFor(talkTestIds.slideView)).toThrow();
      expect(view.getByTestId(talkTestIds.slideViewTitle)).toBeTruthy();

      await act(async () => jest.advanceTimersByTime(MINT_RETRY_DELAYS_MS[0]));

      expect(mint).toHaveBeenCalledTimes(2);
      expect(webview.requestNavigation(token(2).url, talkTestIds.slideView)).toBe(true);
    });

    it('SlideView_WhenMintFailsThenReloadKeyChanges_ShouldMintAgainWithoutWaiting', async () => {
      mint.mockReset().mockRejectedValueOnce(new Error('down')).mockResolvedValue(token(2));
      const view = await render(now(1, 0));
      await view.rerender(now(1, 0, false, null, 1));
      expect(mint).toHaveBeenCalledTimes(2);
      expect(webview.requestNavigation(token(2).url, talkTestIds.slideView)).toBe(true);
    });

    const advance = (ms: number) => act(async () => jest.advanceTimersByTime(ms));
    const [first, second, third] = MINT_RETRY_DELAYS_MS;

    it('SlideView_WhenMintFailsTransiently_ShouldBackOffAndStopAfterThreeRetries', async () => {
      mint.mockReset().mockRejectedValue(new Error('network'));
      await render(now(1, 0));
      expect(mint).toHaveBeenCalledTimes(1);
      await advance(first - 1);
      expect(mint).toHaveBeenCalledTimes(1);
      await advance(1);
      expect(mint).toHaveBeenCalledTimes(2);
      await advance(second - 1);
      expect(mint).toHaveBeenCalledTimes(2);
      await advance(1);
      expect(mint).toHaveBeenCalledTimes(3);
      await advance(third - 1);
      expect(mint).toHaveBeenCalledTimes(3);
      await advance(1);
      expect(mint).toHaveBeenCalledTimes(4);
      await advance(third * 10);
      expect(mint).toHaveBeenCalledTimes(4);
    });

    it('SlideView_WhenMintFailsWith5xx_ShouldRetry', async () => {
      mint.mockReset().mockRejectedValueOnce(new ApiError('boom', 503)).mockResolvedValue(token(2));
      await render(now(1, 0));
      await advance(first);
      expect(mint).toHaveBeenCalledTimes(2);
    });

    it.each([401, 403, 404])('SlideView_WhenMintFailsWith%i_ShouldNotRetry', async (status) => {
      mint.mockReset().mockRejectedValue(new ApiError('nope', status));
      await render(now(1, 0));
      await advance(third * 10);
      expect(mint).toHaveBeenCalledTimes(1);
    });

    it.each([408, 429])('SlideView_WhenMintFailsWith%i_ShouldRetry', async (status) => {
      mint
        .mockReset()
        .mockRejectedValueOnce(new ApiError('later', status))
        .mockResolvedValue(token(2));
      await render(now(1, 0));
      await advance(first);
      expect(mint).toHaveBeenCalledTimes(2);
    });

    it('SlideView_WhenGivenUpThenReloadKeyChanges_ShouldMintAgain', async () => {
      mint.mockReset().mockRejectedValueOnce(new ApiError('gone', 404)).mockResolvedValue(token(2));
      const view = await render(now(1, 0));
      await advance(third * 10);
      expect(mint).toHaveBeenCalledTimes(1);
      await view.rerender(now(1, 0, false, null, 1));
      expect(mint).toHaveBeenCalledTimes(2);
      expect(webview.requestNavigation(token(2).url, talkTestIds.slideView)).toBe(true);
    });

    it('SlideView_WhenMintFailsAfterUnmount_ShouldNotScheduleARetry', async () => {
      const pending = deferred<ReturnType<typeof token>>();
      mint.mockReset().mockReturnValueOnce(pending.promise).mockResolvedValue(token(2));
      const view = await render(now(1, 0));
      await view.unmount();
      await act(async () => pending.reject(new Error('network')));
      await advance(third * 10);
      expect(mint).toHaveBeenCalledTimes(1);
    });

    it('SlideView_WhenDeckChangesWhileRetryIsPending_ShouldCancelTheOldRetry', async () => {
      mint.mockReset().mockRejectedValueOnce(new Error('network')).mockResolvedValue(token(2));
      const view = await render(now(1, 0));
      await view.rerender(
        <SlideView deckId="e" slide={1} step={0} black={false} title={null} reloadKey={0} />,
      );
      expect(mint).toHaveBeenCalledTimes(2);
      await advance(third * 10);
      expect(mint).toHaveBeenCalledTimes(2);
    });

    it('SlideView_WhenOldDeckMintFailsAfterDeckChange_ShouldNotScheduleARetry', async () => {
      const old = deferred<ReturnType<typeof token>>();
      mint.mockReset().mockReturnValueOnce(old.promise).mockResolvedValue(token(2));
      const view = await render(now(1, 0));
      await view.rerender(
        <SlideView deckId="e" slide={1} step={0} black={false} title={null} reloadKey={0} />,
      );
      await act(async () => old.reject(new Error('network')));
      await advance(third * 10);
      expect(mint).toHaveBeenCalledTimes(2);
      expect(webview.requestNavigation(token(2).url, talkTestIds.slideView)).toBe(true);
    });
  });

  it('SlideView_WhenNavigatingAwayFromTheSpeakerPage_ShouldBlockIt', async () => {
    await mounted(now(4, 1), talkTestIds.slideView);
    const check = (url: string) => webview.requestNavigation(url, talkTestIds.slideView);
    expect(check(token(1).url)).toBe(true);
    expect(check('https://x/render/d/speaker')).toBe(true);
    expect(check('https://evil.example/render/d/speaker')).toBe(false);
    expect(check('https://x/other')).toBe(false);
    expect(check('https://x.evil.example/render/d/speaker')).toBe(false);
  });

  it('SlideView_WhenMessageComesFromAnotherOrigin_ShouldIgnoreIt', async () => {
    await mounted(now(4, 1), talkTestIds.slideView);
    const send = (type: string, url?: string) =>
      act(async () =>
        webview.emitMessage(JSON.stringify({ type, slides: 3 }), talkTestIds.slideView, url),
      );
    await send('expired', 'https://evil.example/page');
    await send('ready', 'https://x.evil.example/page');
    expect(mint).toHaveBeenCalledTimes(1);
    expect(shows()).toHaveLength(1);
    await send('ready', 'https://x/render/d/speaker');
    expect(shows()).toHaveLength(2);
  });

  it('SlideView_WhenPageReportsExpired_ShouldMintNewUrl', async () => {
    await mounted(now(4, 1), talkTestIds.slideView);
    expect(mint).toHaveBeenCalledTimes(1);
    await act(async () =>
      webview.emitMessage(JSON.stringify({ type: 'expired' }), talkTestIds.slideView),
    );
    await waitFor(() => expect(mint).toHaveBeenCalledTimes(2));
  });

  it('NextPicture_WhenStateChanges_ShouldShowNextSlideStepZero', async () => {
    const next = (slide: number) => <NextPicture deckId="d" slide={slide} />;
    const view = await mounted(next(5), talkTestIds.nextPicture);
    await view.rerender(next(6));
    expect(messagesTo(talkTestIds.nextPicture)).toEqual([
      { type: 'show', slide: 5, step: 0, black: false },
      { type: 'show', slide: 6, step: 0, black: false },
    ]);
  });

  it('SlideView_WhenDeckChanged_ShouldPostReload', async () => {
    const next = <NextPicture deckId="d" slide={5} />;
    const both = (key: number) => (
      <>
        {now(4, 1, false, 'Why now', key)}
        {next}
      </>
    );
    const view = await render(both(0));
    await waitFor(() => webview.callsFor(talkTestIds.nextPicture));
    for (const id of [talkTestIds.slideView, talkTestIds.nextPicture])
      await act(async () => webview.emitMessage(JSON.stringify({ type: 'ready', slides: 12 }), id));
    const reloads = (id: string) =>
      messagesTo(id).filter((message: { type: string }) => message.type === 'reload');
    expect(reloads(talkTestIds.slideView)).toEqual([]);

    await view.rerender(both(1));

    expect(reloads(talkTestIds.slideView)).toEqual([{ type: 'reload' }]);
    expect(reloads(talkTestIds.nextPicture)).toEqual([{ type: 'reload' }]);
  });

  it('SlideView_WhenNotReady_ShouldShowTheTitleUntilReady', async () => {
    const view = await render(now(4, 1, false, 'Why now'));
    expect(view.getByTestId(talkTestIds.slideViewTitle)).toHaveTextContent('Why now');
    await waitFor(() => webview.callsFor(talkTestIds.slideView));
    await act(async () =>
      webview.emitMessage(JSON.stringify({ type: 'ready', slides: 12 }), talkTestIds.slideView),
    );
    expect(view.queryByTestId(talkTestIds.slideViewTitle)).toBeNull();
  });
});
