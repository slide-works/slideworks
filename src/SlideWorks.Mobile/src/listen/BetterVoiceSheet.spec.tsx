import { fireEvent, screen } from '@testing-library/react-native';
import { fakeAppListen, FakeAppListenProvider } from '../test-support/listen/fakeAppListen';
import { renderScreen } from '../test-support/renderScreen';
import { BetterVoiceSheet } from './BetterVoiceSheet';
import { listenSheetTestIds as ids } from './listenSheetTestIds';

describe('BetterVoiceSheet', () => {
  it('BetterVoiceSheet_WhenZhHant_ShouldNameTraditionalChinese', async () => {
    await renderScreen(
      <FakeAppListenProvider value={fakeAppListen({ language: 'zh-Hant' })}>
        <BetterVoiceSheet open />
      </FakeAppListenProvider>,
    );
    expect(screen.getByText('Get the Enhanced 繁體中文 voice')).toBeOnTheScreen();
  });

  it('BetterVoiceSheet_WhenOpenSettingsTapped_ShouldOpenInstaller', async () => {
    const listen = fakeAppListen();
    const onClose = jest.fn();
    await renderScreen(
      <FakeAppListenProvider value={listen}>
        <BetterVoiceSheet open onClose={onClose} />
      </FakeAppListenProvider>,
    );
    await fireEvent.press(screen.getByTestId(ids.betterOpenSettings));
    expect(listen.calls.filter((c) => c.method === 'openVoiceInstaller')).toHaveLength(1);
    expect(onClose).toHaveBeenCalled();
  });

  it('BetterVoiceSheet_WhenNotNowTapped_ShouldClose', async () => {
    const listen = fakeAppListen();
    const onClose = jest.fn();
    await renderScreen(
      <FakeAppListenProvider value={listen}>
        <BetterVoiceSheet open onClose={onClose} />
      </FakeAppListenProvider>,
    );
    await fireEvent.press(screen.getByTestId(ids.betterNotNow));
    expect(onClose).toHaveBeenCalled();
    expect(listen.calls.filter((c) => c.method === 'openVoiceInstaller')).toHaveLength(0);
  });
});
