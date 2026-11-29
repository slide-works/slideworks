import { act, render, waitFor } from '@testing-library/react-native';
import { getSpeakerView } from '@slideworks/core/liveSpeech/speakerView';
import { talkTestIds } from '../testIds';
import { NextPicture, SlideView } from './SlideView';

jest.mock('@slideworks/core/liveSpeech/speakerView', () => ({ getSpeakerView: jest.fn() }));
// eslint-disable-next-line @typescript-eslint/no-require-imports
const webview = require('react-native-webview').__test;
const mint = getSpeakerView as jest.Mock;
const token = (n: number) => ({
  url: `https://x/render/d/speaker#token=t${n}`,
  expiresInSeconds: 900,
});

const now = (slide: number, step: number, black = false) => (
  <SlideView deckId="d" slide={slide} step={step} black={black} />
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

  it('SlideView_WhenStateChanges_ShouldPostShowMessage', async () => {
    const view = await mounted(now(4, 1), talkTestIds.slideView);
    expect(messagesTo(talkTestIds.slideView)).toEqual([
      { type: 'show', slide: 4, step: 1, black: false },
    ]);
    await view.rerender(now(5, 0, true));
    expect(messagesTo(talkTestIds.slideView).at(-1)).toEqual({
      type: 'show',
      slide: 5,
      step: 0,
      black: true,
    });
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
});
