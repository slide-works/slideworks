import { screen } from '@testing-library/react-native';
import { links } from '../../links';
import { renderApp } from '../../test-support/renderApp';
import { signedInApi } from '../../test-support/signedInApi';
import { pairTestIds } from './testIds';

describe('Pair', () => {
  it('shows the scan screen at its route', async () => {
    await renderApp({ url: links.pair(), api: signedInApi() });
    expect(await screen.findByTestId(pairTestIds.root)).toBeTruthy();
  });
});
