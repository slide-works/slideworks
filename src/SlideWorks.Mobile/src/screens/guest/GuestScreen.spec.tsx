import { useState } from 'react';
import { act, screen } from '@testing-library/react-native';
import { aJoinSummary, anAudienceState } from '../../test-support/builders';
import { fakeApi } from '../../test-support/fakeApi';
import { fakeHub } from '../../test-support/fakeHub';
import { renderScreen } from '../../test-support/renderScreen';
import { joinTestIds } from '../join/testIds';
import * as hubRelayModule from '../../guest/hubRelay';
import { GuestScreen } from './GuestScreen';
import { guestScreenTestIds } from './testIds';

const code = '123456';
const joinRoute = `GET /api/join/${code}`;
const live = anAudienceState({ phase: 'live', seq: 3, current: { index: 3, count: 12 } });

const screenFor = () => <GuestScreen code={code} liveSpeech={null} postToPage={() => undefined} />;

jest.mock('../../guest/hubRelay', () => {
  const actual = jest.requireActual('../../guest/hubRelay');
  return { ...actual, createHubRelay: jest.fn(actual.createHubRelay) };
});

describe('GuestScreen', () => {
  it('GuestScreen_WhenReplacedOrUnmounted_ShouldDisposeItsRelay', async () => {
    const disposed: jest.Mock[] = [];
    const actual = jest.requireActual('../../guest/hubRelay');
    (hubRelayModule.createHubRelay as jest.Mock).mockImplementation((...args) => {
      const relay = actual.createHubRelay(...args);
      const dispose = jest.fn(relay.dispose);
      disposed.push(dispose);
      return { ...relay, dispose };
    });
    const hub = fakeHub();
    hub.respond('JoinAudience', live);
    fakeApi({ [joinRoute]: aJoinSummary({ deckTitle: 'Ship smaller', state: live }) });
    let replaceSink: () => void = () => undefined;
    function Harness() {
      const [sink, setSink] = useState(() => () => undefined);
      replaceSink = () => setSink(() => () => undefined);
      return <GuestScreen code={code} liveSpeech={null} postToPage={sink} />;
    }
    const view = await renderScreen(<Harness />);
    expect(disposed).toHaveLength(1);
    expect(disposed[0]).not.toHaveBeenCalled();

    // A new sink replaces the relay: the old one is disposed, the new one is not.
    await act(async () => replaceSink());
    expect(disposed).toHaveLength(2);
    expect(disposed[0]).toHaveBeenCalledTimes(1);
    expect(disposed[1]).not.toHaveBeenCalled();

    await act(async () => view.unmount());
    expect(disposed[1]).toHaveBeenCalledTimes(1);
  });

  it('GuestScreen_WhenJoined_ShouldMountListenProviderAndPlayer', async () => {
    const hub = fakeHub();
    hub.respond('JoinAudience', live);
    fakeApi({ [joinRoute]: aJoinSummary({ deckTitle: 'Ship smaller', state: live }) });
    // The sheets, the mini player and the toast read the listen controller: they throw without its provider.
    await renderScreen(screenFor());

    expect(await screen.findByTestId(guestScreenTestIds.pageHost)).toBeOnTheScreen();
    expect(screen.getByTestId(joinTestIds.title)).toHaveTextContent('Ship smaller');
    // One hub connection for the whole screen.
    expect(hub.builds).toBe(1);
  });

  it('GuestScreen_WhenRefused_ShouldShowJoinScreensRefusal', async () => {
    const hub = fakeHub();
    fakeApi({ [joinRoute]: { status: 404, body: { error: 'no_session' } } });
    await renderScreen(screenFor());

    expect(await screen.findByTestId(joinTestIds.noSession)).toHaveTextContent(/123 456/);
    expect(screen.queryByTestId(guestScreenTestIds.pageHost)).toBeNull();
    expect(hub.builds).toBe(0);
  });
});
