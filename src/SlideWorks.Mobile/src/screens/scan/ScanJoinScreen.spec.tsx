import { screen } from 'expo-router/testing-library';
import { links } from '../../links';
import { fakeApi } from '../../test-support/fakeApi';
import { renderApp } from '../../test-support/renderApp';
import { scanTestIds } from './testIds';

describe('Scan the code', () => {
  it('ScanJoinScreen_WhenOpenedAtItsLink_ShouldMount', async () => {
    await renderApp({ url: links.scanJoin(), api: fakeApi() });

    expect(await screen.findByTestId(scanTestIds.root)).toBeOnTheScreen();
  });
});
