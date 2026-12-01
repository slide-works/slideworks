import { fireEvent, screen } from 'expo-router/testing-library';
import { fakeApi } from '../../test-support/fakeApi';
import { renderApp } from '../../test-support/renderApp';
import { signedInApi } from '../../test-support/signedInApi';
import { talksTestIds } from '../talks/testIds';
import { homeTestIds } from './testIds';

const signedIn = {
  origin: 'https://slideworks.app',
  email: 'sam@example.com',
  secret: 'swd_secret',
};

describe('Home', () => {
  it('shows Sign in when signed out', async () => {
    await renderApp({ api: fakeApi() });

    expect(screen.getByTestId(homeTestIds.signIn)).toBeOnTheScreen();
    expect(screen.queryByTestId(homeTestIds.talks)).toBeNull();
  });

  it('shows Talks when signed in', async () => {
    await renderApp({ api: signedInApi(), signedIn });

    expect(screen.queryByTestId(homeTestIds.signIn)).toBeNull();
    await fireEvent.press(screen.getByTestId(homeTestIds.talks));

    expect(await screen.findByTestId(talksTestIds.root)).toBeOnTheScreen();
  });
});
