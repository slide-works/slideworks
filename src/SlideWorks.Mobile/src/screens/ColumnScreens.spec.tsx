import { StyleSheet } from 'react-native';
import { screen } from 'expo-router/testing-library';
import { COLUMN_MAX_WIDTH } from '@slideworks/core/layout/foldLayout';
import { links } from '../links';
import { aMe } from '../test-support/builders';
import { fakeApi } from '../test-support/fakeApi';
import { aSpeechModels } from '../test-support/liveSpeech/builders';
import { fakeModelStore } from '../test-support/liveSpeech/fakes';
import { renderApp } from '../test-support/renderApp';
import { renderScreen } from '../test-support/renderScreen';
import { signedInApi } from '../test-support/signedInApi';
import { accountTestIds } from './account/testIds';
import { pairTestIds } from './pair/testIds';
import { scanTestIds } from './scan/testIds';
import { signInTestIds } from './signIn/testIds';
import { SpeechModelsScreen } from './speechModels/SpeechModelsScreen';
import { speechModelsTestIds } from './speechModels/testIds';

const signedIn = {
  origin: 'https://slideworks.app',
  email: 'sam@example.com',
  secret: 'swd_secret',
};

type Device = 'phone' | 'duoOpen';

type Case = {
  name: string;
  root: string;
  open: (device: Device) => Promise<unknown>;
};

const cases: Case[] = [
  {
    name: 'ScanJoinScreen',
    root: scanTestIds.root,
    open: (device) => renderApp({ url: links.scanJoin(), api: fakeApi({}), device }),
  },
  {
    name: 'SignInScreen',
    root: signInTestIds.root,
    open: (device) =>
      renderApp({
        url: links.signIn(),
        api: signedInApi({ 'GET /health': { status: 200, body: { status: 'ok' } } }),
        device,
      }),
  },
  {
    name: 'SpeechModelsScreen',
    root: speechModelsTestIds.root,
    open: async (device) => {
      const store = fakeModelStore(aSpeechModels().models);
      await renderScreen(<SpeechModelsScreen />, { liveSpeech: { modelStore: store }, device });
    },
  },
  {
    name: 'PairScreen',
    root: pairTestIds.root,
    open: (device) => renderApp({ url: links.pair(), api: signedInApi({}), device }),
  },
  {
    name: 'AccountScreen',
    root: accountTestIds.root,
    open: (device) =>
      renderApp({
        url: links.account(),
        api: signedInApi({ 'GET /api/me': aMe() }),
        signedIn,
        device,
      }),
  },
];

describe.each(cases)('$name', ({ name, root, open }) => {
  it(`${name}_WhenUnfolded_ShouldUseTheCentredColumn`, async () => {
    await open('duoOpen');
    await screen.findByTestId(root);
    const column = screen.getByTestId(`${root}-column`);
    expect(StyleSheet.flatten(column.props.style).maxWidth).toBe(COLUMN_MAX_WIDTH);
  });

  it(`${name}_WhenPhone_ShouldHaveNoColumn`, async () => {
    await open('phone');
    await screen.findByTestId(root);
    expect(screen.queryByTestId(`${root}-column`)).toBeNull();
  });
});
