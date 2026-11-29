import { fireEvent, screen } from '@testing-library/react-native';
import { renderScreen } from '../../test-support/renderScreen';
import { aSpeechModels } from '../../test-support/liveSpeech/builders';
import { fakeModelStore } from '../../test-support/liveSpeech/fakes';
import type { ModelStatus } from '../../speech/models/types';
import { SpeechModelsScreen, stateText } from './SpeechModelsScreen';
import { speechModelsTestIds } from './testIds';

const manifest = aSpeechModels().models;
const stt = manifest[0];

const status = (overrides: Partial<ModelStatus> = {}): ModelStatus => ({
  id: stt.id,
  purpose: 'stt',
  lang: 'en',
  state: 'missing',
  bytes: stt.bytes,
  receivedBytes: 0,
  error: null,
  ...overrides,
});

describe('SpeechModelsScreen', () => {
  it('SpeechModelsScreen_WhenGetTapped_ShouldStartDownload', async () => {
    const store = fakeModelStore(manifest, [status()]);
    await renderScreen(<SpeechModelsScreen />, { liveSpeech: { modelStore: store } });
    fireEvent.press(await screen.findByTestId(speechModelsTestIds.download(stt.id)));
    expect(store.calls).toContainEqual({
      method: 'download',
      args: [[stt.id], { allowMobileData: false }],
    });
  });

  it('SpeechModelsScreen_WhenWaitingForWifi_ShouldAllowMobileDataOnConfirm', async () => {
    const store = fakeModelStore(manifest, [status({ state: 'waitingForWifi' })]);
    await renderScreen(<SpeechModelsScreen />, { liveSpeech: { modelStore: store } });
    fireEvent.press(await screen.findByTestId(speechModelsTestIds.mobileDataConfirm(stt.id)));
    expect(store.calls).toContainEqual({
      method: 'download',
      args: [[stt.id], { allowMobileData: true }],
    });
  });

  it('SpeechModelsScreen_WhenDownloading_ShouldOfferCancel', async () => {
    const store = fakeModelStore(manifest, [status({ state: 'downloading', receivedBytes: 1 })]);
    await renderScreen(<SpeechModelsScreen />, { liveSpeech: { modelStore: store } });
    fireEvent.press(await screen.findByTestId(speechModelsTestIds.cancel(stt.id)));
    expect(store.calls).toContainEqual({ method: 'cancel', args: [stt.id] });
  });

  it('SpeechModelsScreen_WhenModelIsReady_ShouldOfferNoButton', async () => {
    const store = fakeModelStore(manifest, [status({ state: 'ready' })]);
    await renderScreen(<SpeechModelsScreen />, { liveSpeech: { modelStore: store } });
    await screen.findByTestId(speechModelsTestIds.row(stt.id));
    expect(screen.queryByTestId(speechModelsTestIds.download(stt.id))).toBeNull();
  });
});

describe('stateText', () => {
  it('StateText_WhenEachState_ShouldUseTheExactText', () => {
    expect(stateText(status({ bytes: 670_576_784 }))).toBe('Not on this phone · 671 MB');
    expect(stateText(status({ state: 'waitingForWifi' }))).toBe('Waiting for Wi-Fi');
    expect(stateText(status({ state: 'downloading', bytes: 200, receivedBytes: 50 }))).toBe(
      'Downloading… 25%',
    );
    expect(stateText(status({ state: 'downloading', bytes: 200, receivedBytes: 500 }))).toBe(
      'Downloading… 100%',
    );
    expect(stateText(status({ state: 'downloading', bytes: 200, receivedBytes: -20 }))).toBe(
      'Downloading… 0%',
    );
    expect(stateText(status({ state: 'ready' }))).toBe('On this phone');
    expect(stateText(status({ state: 'failed' }))).toBe('Download failed. Try again.');
  });
});
