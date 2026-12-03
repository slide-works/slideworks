import { screen } from '@testing-library/react-native';
import { aJoinSummary, anAudienceState } from '../../test-support/builders';
import { fakeApi } from '../../test-support/fakeApi';
import { fakeHub } from '../../test-support/fakeHub';
import { renderScreen } from '../../test-support/renderScreen';
import { joinTestIds } from '../join/testIds';
import { GuestScreen } from './GuestScreen';
import { guestScreenTestIds } from './testIds';

const code = '123456';
const joinRoute = `GET /api/join/${code}`;
const live = anAudienceState({ phase: 'live', seq: 3, current: { index: 3, count: 12 } });

const screenFor = () => <GuestScreen code={code} liveSpeech={null} postToPage={() => undefined} />;

describe('GuestScreen', () => {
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
