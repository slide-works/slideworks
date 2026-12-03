import { useState } from 'react';
import { act, screen } from '@testing-library/react-native';
import { aJoinSummary, anAudienceState } from '../../test-support/builders';
import { fakeApi } from '../../test-support/fakeApi';
import { fakeHub } from '../../test-support/fakeHub';
import { renderScreen } from '../../test-support/renderScreen';
import { joinTestIds } from '../join/testIds';
import * as connectionContext from '../../guest/GuestConnectionContext';
import * as listenProviderModule from '../../listen/AppListenProvider';
import { listenTestIds } from '../../listen/testIds';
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

jest.mock('../../guest/GuestConnectionContext', () => {
  const actual = jest.requireActual('../../guest/GuestConnectionContext');
  return { ...actual, useGuestConnectionHandle: jest.fn(actual.useGuestConnectionHandle) };
});
jest.mock('../../listen/AppListenProvider', () => {
  const actual = jest.requireActual('../../listen/AppListenProvider');
  return { ...actual, AppListenProvider: jest.fn(actual.AppListenProvider) };
});

describe('GuestScreen', () => {
  it('GuestConnectionProvider_WhenLobbyRelayAndListenRead_ShouldGetTheSameConnection', async () => {
    const hub = fakeHub();
    hub.respond('JoinAudience', live);
    fakeApi({ [joinRoute]: aJoinSummary({ deckTitle: 'Ship smaller', state: live }) });
    const relayCalls = (hubRelayModule.createHubRelay as jest.Mock).mock.calls;
    const lobbyReads = (connectionContext.useGuestConnectionHandle as jest.Mock).mock.results;
    const listenCalls = (listenProviderModule.AppListenProvider as jest.Mock).mock.calls;
    relayCalls.length = 0;
    lobbyReads.length = 0;
    listenCalls.length = 0;
    await renderScreen(screenFor());
    await screen.findByTestId(guestScreenTestIds.pageHost);

    const seen = new Set<unknown>([
      ...lobbyReads.map((read) => read.value),
      ...relayCalls.map((call) => call[0]),
      ...listenCalls.map((call) => call[0].connection),
    ]);
    expect(relayCalls.length).toBeGreaterThan(0);
    expect(lobbyReads.length).toBeGreaterThan(0);
    expect(listenCalls.length).toBeGreaterThan(0);
    expect(seen.size).toBe(1);
  });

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
    // The sheets are in the tree (each throws without the AppListenProvider above it). The mini player and the
    // headphones toast draw nothing until listening starts (T12), so their own specs cover them.
    for (const id of [listenTestIds.sheet, listenTestIds.betterVoiceSheet])
      expect(screen.getByTestId(id)).toBeOnTheScreen();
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
