import { act, fireEvent, screen } from '@testing-library/react-native';
import { aJoinSummary, anAudienceState } from '../../test-support/builders';
import { fakeApi } from '../../test-support/fakeApi';
import { fakeHub } from '../../test-support/fakeHub';
import { renderScreen } from '../../test-support/renderScreen';
import { HOSTED_SERVER } from '../../links';
import { createPageSink } from './GuestPageView';
import { GuestScreen } from './GuestScreen';
import { guestScreenTestIds } from './testIds';

const probe = { renders: 0 };

// Stands in for the native parts that read the layout (the mini player's real use is the guest app task's).
jest.mock('../../listen/MiniPlayer', () => {
  const { Text: Label } = jest.requireActual('react-native');
  const { useGuestPageLayout: read } = jest.requireActual('./GuestLayoutContext');
  return {
    MiniPlayer: () => {
      probe.renders += 1;
      return <Label testID="layout-probe">{read()}</Label>;
    },
  };
});

type PageHooks = {
  emitMessage(data: string, target: string, url?: string): void;
  propsOf(target: string): { onError(): void };
};
const webview = (jest.requireMock('react-native-webview') as { __test: PageHooks }).__test;

const code = '123456';
const pageUrl = `${HOSTED_SERVER}/${code}`;
const live = anAudienceState({ phase: 'live', seq: 3, current: { index: 3, count: 12 } });
const fromPage = (message: object) =>
  act(async () =>
    webview.emitMessage(JSON.stringify(message), guestScreenTestIds.pageHost, pageUrl),
  );
const shown = () => screen.getByTestId('layout-probe').props.children;

async function open() {
  fakeHub().respond('JoinAudience', live);
  fakeApi({ [`GET /api/join/${code}`]: aJoinSummary({ deckTitle: 'Ship smaller', state: live }) });
  await renderScreen(<GuestScreen code={code} liveSpeech={null} sink={createPageSink()} />);
  await screen.findByTestId(guestScreenTestIds.pageHost);
}

describe('GuestScreen layout from the page', () => {
  it('GuestScreen_WhenPageSendsGuestLayout_ShouldProvideIt', async () => {
    await open();
    expect(shown()).toBe('one');
    await fromPage({ type: 'guestLayout', layout: 'two' });
    expect(shown()).toBe('two');
    await fromPage({ type: 'guestLayout', layout: 'full' });
    expect(shown()).toBe('full');
    // An unknown value is dropped.
    await fromPage({ type: 'guestLayout', layout: 'both' });
    expect(shown()).toBe('full');
  });

  it('GuestScreen_WhenGuestLayoutComesBeforeGuestReady_ShouldKeepIt', async () => {
    await open();
    await fromPage({ type: 'guestLayout', layout: 'two' });
    await fromPage({ type: 'guestReady', code, language: null, showsListen: false });
    expect(shown()).toBe('two');
  });

  it('GuestScreen_WhenSameLayoutSentTwice_ShouldNotRenderAgain', async () => {
    await open();
    await fromPage({ type: 'guestLayout', layout: 'two' });
    const before = probe.renders;
    await fromPage({ type: 'guestLayout', layout: 'two' });
    expect(probe.renders).toBe(before);
  });

  it('GuestScreen_WhenPageReloads_ShouldResetLayoutToOne', async () => {
    await open();
    await fromPage({ type: 'guestLayout', layout: 'two' });
    expect(shown()).toBe('two');

    await act(async () => webview.propsOf(guestScreenTestIds.pageHost).onError());
    await fireEvent.press(screen.getByTestId(guestScreenTestIds.retry));
    await screen.findByTestId(guestScreenTestIds.pageHost);
    expect(shown()).toBe('one');
  });
});
