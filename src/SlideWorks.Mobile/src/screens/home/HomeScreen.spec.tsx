import { act, waitFor } from '@testing-library/react-native';
import { fireEvent, screen } from 'expo-router/testing-library';
import { aMe } from '../../test-support/builders';
import { aLivePresentation, liveSamples } from '../../test-support/liveSpeech/builders';
import { fakeApi } from '../../test-support/fakeApi';
import { renderApp } from '../../test-support/renderApp';
import { signedInApi } from '../../test-support/signedInApi';
import { accountTestIds } from '../account/testIds';
import { joinCardTestIds } from './joinTestIds';
import { presentingTestIds } from './presentingTestIds';
import { homeTestIds } from './testIds';

const signedIn = {
  origin: 'https://slideworks.app',
  email: 'sam@example.com',
  secret: 'swd_secret',
};

describe('Home', () => {
  it('HomeScreen_WhenSignedOut_ShouldShowSignInRowThatOpensSignIn', async () => {
    await renderApp({ api: fakeApi() });

    expect(screen.queryByTestId(homeTestIds.account)).toBeNull();
    expect(screen.queryByTestId(presentingTestIds.section)).toBeNull();
    await fireEvent.press(screen.getByTestId(homeTestIds.signIn));

    expect(screen).toHavePathname('/sign-in');
  });

  it('HomeScreen_WhenSignedIn_ShouldShowNameAndOpenAccountAndPullToRefresh', async () => {
    const api = signedInApi({
      'GET /api/me': aMe({ name: 'Sam Lee' }),
      'GET /api/presentations': { presentations: [] },
      'POST /api/decks/d9/speaker-view': liveSamples.speakerViewToken,
    });
    await renderApp({ api, signedIn });

    expect(screen.queryByTestId(homeTestIds.signIn)).toBeNull();
    expect(screen.getByTestId(joinCardTestIds.card)).toBeOnTheScreen();
    expect(await screen.findByTestId(presentingTestIds.empty)).toBeOnTheScreen();
    await waitFor(() =>
      expect(screen.getByTestId(homeTestIds.accountName)).toHaveTextContent('Sam Lee'),
    );

    api.set({ 'GET /api/presentations': { presentations: [aLivePresentation({ deckId: 'd9' })] } });
    // The scroll view's refresh control is what the pull gesture calls.
    await act(async () =>
      screen.getByTestId(homeTestIds.root).props.refreshControl.props.onRefresh(),
    );
    expect(await screen.findByTestId(presentingTestIds.row('d9'))).toBeOnTheScreen();

    await fireEvent.press(screen.getByTestId(homeTestIds.account));
    expect(await screen.findByTestId(accountTestIds.root)).toBeOnTheScreen();
  });

  it('HomeScreen_WhenMeFails_ShouldShowTheSessionEmail', async () => {
    const api = signedInApi({
      'GET /api/me': { status: 500, body: { error: 'boom' } },
      'GET /api/presentations': { presentations: [] },
    });
    await renderApp({ api, signedIn });

    await screen.findByTestId(presentingTestIds.empty);
    expect(screen.getByTestId(homeTestIds.accountName)).toHaveTextContent('sam@example.com');
  });
});
