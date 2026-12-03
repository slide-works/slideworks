import { screen } from '@testing-library/react-native';
import { Text } from 'react-native';
import type { GuestConnection } from '../../guest/guestConnection.types';
import { GuestConnectionProvider, useGuestConnection } from '../../guest/GuestConnectionContext';
import { aJoinSummary, anAudienceState } from '../../test-support/builders';
import { fakeApi } from '../../test-support/fakeApi';
import { fakeHub } from '../../test-support/fakeHub';
import { renderScreen } from '../../test-support/renderScreen';
import { JoinScreen } from './JoinScreen';
import { joinTestIds } from './testIds';

const code = '123456';

let read: GuestConnection | null = null;
function ConnectionReader() {
  read = useGuestConnection();
  return <Text>reader</Text>;
}

describe('useGuestTalk', () => {
  it('useGuestTalk_WhenUnderProvider_ShouldNotOpenItsOwnConnection', async () => {
    const hub = fakeHub();
    const live = anAudienceState({ phase: 'live', seq: 3, current: { index: 3, count: 12 } });
    hub.respond('JoinAudience', live);
    fakeApi({
      [`GET /api/join/${code}`]: aJoinSummary({ deckTitle: 'Ship smaller', state: live }),
    });
    await renderScreen(
      <GuestConnectionProvider origin="https://talk.example" code={code}>
        <JoinScreen code={code} server="https://talk.example" />
        <ConnectionReader />
      </GuestConnectionProvider>,
    );

    expect(await screen.findByTestId(joinTestIds.slide)).toBeOnTheScreen();
    // The provider's connection is the only hub, and the join view is on it for the other readers.
    expect(hub.builds).toBe(1);
    expect(hub.invokes).toEqual([{ method: 'JoinAudience', args: [code] }]);
    expect(read?.view?.deckTitle).toBe('Ship smaller');
  });
});
