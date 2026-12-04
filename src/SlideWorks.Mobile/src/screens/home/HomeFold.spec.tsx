import { act, waitFor, within } from '@testing-library/react-native';
import { fireEvent, screen } from 'expo-router/testing-library';
import { COLUMN_MAX_WIDTH, KEYPAD_KEY_COMPACT } from '@slideworks/core/layout/foldLayout';
import { aDeckRow, aDecksLibrary } from '../../test-support/builders';
import { aLivePresentation } from '../../test-support/liveSpeech/builders';
import { fakeApi } from '../../test-support/fakeApi';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { DEVICE_SIZES, type DeviceName } from '../../test-support/deviceSizes';
import { renderApp } from '../../test-support/renderApp';
import { setWindowTo } from '../../test-support/renderScreen';
import { signedInApi } from '../../test-support/signedInApi';
import { decksTestIds } from './decksTestIds';
import { joinCardTestIds } from './joinTestIds';
import { presentingTestIds } from './presentingTestIds';
import { homeTestIds } from './testIds';

const signedIn = {
  origin: 'https://slideworks.app',
  email: 'sam@example.com',
  secret: 'swd_secret',
};

const signedInHome = () =>
  signedInApi({
    'GET /api/presentations': { presentations: [] },
    'GET /api/decks': aDecksLibrary({
      decks: [aDeckRow({ id: 'k1' })],
      sharedWithMe: [aDeckRow({ id: 's1' })],
    }),
  });

// Folds or turns the device under the mounted app the way renderScreen's rerenderAt does: the window and the safe-area
// insets both move, and nothing remounts. (renderApp has no rerenderAt: the router owns the tree.)
async function moveTo(device: DeviceName) {
  jest.mocked(useSafeAreaInsets).mockImplementation(() => DEVICE_SIZES[device].insets);
  await act(async () => {
    setWindowTo(device);
  });
}

describe('Home on foldables', () => {
  it('Home_WhenSignedOutOnDuoOpen_ShouldPutTheKeypadBesideTheJoinCard', async () => {
    await renderApp({ api: fakeApi(), device: 'duoOpen' });

    expect(screen.getByTestId(homeTestIds.join)).toHaveStyle({ flexDirection: 'row' });
    expect(screen.getByTestId(joinCardTestIds.key(5))).toBeOnTheScreen();
    expect(screen.getByTestId(homeTestIds.signIn)).toBeOnTheScreen();
    expect(screen.queryByTestId(`${homeTestIds.root}-column`)).toBeNull();
  });

  it('Home_WhenSignedOutOnFoldUpright_ShouldStackInACentredColumn', async () => {
    await renderApp({ api: fakeApi(), device: 'foldUpright' });

    expect(screen.getByTestId(homeTestIds.join)).not.toHaveStyle({ flexDirection: 'row' });
    expect(screen.getByTestId(`${homeTestIds.root}-column`)).toHaveStyle({
      maxWidth: COLUMN_MAX_WIDTH,
      alignSelf: 'center',
    });
    expect(screen.getByTestId(joinCardTestIds.key(5))).toBeOnTheScreen();
  });

  it.each<DeviceName>(['duoOpen', 'foldUpright'])(
    'Home_WhenSignedInUnfolded_ShouldShowTwoColumns (%s)',
    async (device) => {
      await renderApp({ api: signedInHome(), signedIn, device });

      const left = await screen.findByTestId(homeTestIds.leftColumn);
      const right = screen.getByTestId(homeTestIds.rightColumn);
      expect(screen.getByTestId(homeTestIds.columns)).toHaveStyle({ flexDirection: 'row' });
      expect(await within(left).findByTestId(presentingTestIds.empty)).toBeOnTheScreen();
      expect(within(left).getByTestId(presentingTestIds.speechModelsRow)).toBeOnTheScreen();
      expect(await within(right).findByTestId(decksTestIds.section('mine'))).toBeOnTheScreen();
      expect(within(right).getByTestId(decksTestIds.section('shared'))).toBeOnTheScreen();
    },
  );

  it.each<DeviceName>(['foldCover', 'duoCover', 'iPhoneSE'])(
    'Home_WhenShortPhoneOrCover_ShouldUse44PointKeys (%s)',
    async (device) => {
      await renderApp({ api: fakeApi(), device });

      expect(screen.getByTestId(joinCardTestIds.key(5))).toHaveStyle({
        height: KEYPAD_KEY_COMPACT,
      });
      expect(screen.getByTestId(joinCardTestIds.delete)).toHaveStyle({
        height: KEYPAD_KEY_COMPACT,
      });
    },
  );

  // Jest has no layout pass, so this pins what the fit depends on: compact keys on the cover and the row mounted
  // in the same single column with no beside layout. The device check measures the real fit.
  it('Home_WhenFoldCover_ShouldShowPresentingWithoutScrolling', async () => {
    await renderApp({ api: fakeApi(), device: 'foldCover' });

    expect(screen.getByTestId(homeTestIds.signIn)).toBeOnTheScreen();
    expect(screen.getByTestId(joinCardTestIds.key(1))).toHaveStyle({ height: KEYPAD_KEY_COMPACT });
    expect(screen.getByTestId(homeTestIds.join)).not.toHaveStyle({ flexDirection: 'row' });
  });

  it('Home_WhenTallPhone_ShouldRenderAsBuilt', async () => {
    await renderApp({ api: fakeApi(), device: 'phone' });

    expect(screen.getByTestId(joinCardTestIds.key(5))).toHaveStyle({ height: 52 });
    expect(screen.getByTestId(homeTestIds.join)).not.toHaveStyle({ flexDirection: 'row' });
    expect(screen.queryByTestId(`${homeTestIds.root}-column`)).toBeNull();
  });

  it('Home_WhenFoldedWhileTyping_ShouldKeepTheCode', async () => {
    await renderApp({ api: fakeApi(), device: 'duoOpen' });
    for (const digit of [4, 8, 2]) {
      await fireEvent.press(screen.getByTestId(joinCardTestIds.key(digit)));
    }

    await moveTo('duoCover');

    expect(screen.getByTestId(joinCardTestIds.code).props.accessibilityLabel).toBe(
      'Join code, 4 8 2, 3 of 6 digits',
    );
    expect(screen.getByTestId(joinCardTestIds.key(5))).toHaveStyle({ height: KEYPAD_KEY_COMPACT });
  });

  // D17: Duo open to upright flips Home's column prop; the join card must not remount and lose the digits.
  it('Home_WhenDuoTurnsUprightWhileTyping_ShouldKeepTheCode', async () => {
    await renderApp({ api: fakeApi(), device: 'duoOpen' });
    for (const digit of [4, 8]) {
      await fireEvent.press(screen.getByTestId(joinCardTestIds.key(digit)));
    }
    expect(screen.queryByTestId(`${homeTestIds.root}-column`)).toBeNull();

    await moveTo('duoUpright');

    expect(screen.getByTestId(`${homeTestIds.root}-column`)).toBeOnTheScreen();
    expect(screen.getByTestId(joinCardTestIds.code).props.accessibilityLabel).toBe(
      'Join code, 4 8, 2 of 6 digits',
    );
  });

  it('Home_WhenSignedInUnfolded_ShouldPullToRefreshInTwoColumns', async () => {
    const api = signedInHome();
    await renderApp({ api, signedIn, device: 'duoOpen' });
    await screen.findByTestId(decksTestIds.row('k1'));

    api.set({
      'GET /api/presentations': { presentations: [aLivePresentation({ deckId: 'd9' })] },
      'GET /api/decks': aDecksLibrary({
        decks: [aDeckRow({ id: 'k1' }), aDeckRow({ id: 'k2' })],
        sharedWithMe: [],
      }),
    });
    await act(async () =>
      screen.getByTestId(homeTestIds.root).props.refreshControl.props.onRefresh(),
    );

    const left = screen.getByTestId(homeTestIds.leftColumn);
    expect(await within(left).findByTestId(presentingTestIds.row('d9'))).toBeOnTheScreen();
    const right = screen.getByTestId(homeTestIds.rightColumn);
    await waitFor(() =>
      expect(within(right).getByTestId(decksTestIds.row('k2'))).toBeOnTheScreen(),
    );
  });

  it('Home_WhenTalksFailInTwoColumns_ShouldShowCouldntLoadInTheRightColumn', async () => {
    // A 4xx is not retried (queryClient), so the failed state shows at once.
    const api = signedInApi({
      'GET /api/presentations': { presentations: [] },
      'GET /api/decks': { status: 403, body: { error: 'nope' } },
    });
    await renderApp({ api, signedIn, device: 'foldUpright' });

    const right = await screen.findByTestId(homeTestIds.rightColumn);
    expect(await within(right).findByText("Couldn't load your talks.")).toBeOnTheScreen();
    expect(within(right).getByTestId(decksTestIds.failed)).toBeOnTheScreen();
  });
});
