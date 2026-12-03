import { useState } from 'react';
import { fireEvent, screen, waitFor } from '@testing-library/react-native';
import { Platform } from 'react-native';
import type { NativeVoice } from '../../modules/live-speech/src/LiveSpeech.types';
import { fakeAppListen, FakeAppListenProvider } from '../test-support/listen/fakeAppListen';
import { renderScreen } from '../test-support/renderScreen';
import { AppListenSheet } from './AppListenSheet';
import { listenSheetTestIds as ids } from './listenSheetTestIds';
import { listenTestIds } from './testIds';
import type { AppListen } from './types';

// T11b draws the chips; this sheet only has to mount them.
jest.mock('./PlaysOnChips', () => ({
  PlaysOnChips: () => {
    const { View } = jest.requireActual<typeof import('react-native')>('react-native');
    return <View testID="plays-on-chips" />;
  },
}));

const compact: NativeVoice = {
  id: 'th-compact',
  name: 'Kanya',
  locale: 'th-TH',
  quality: 'default',
  needsDownload: false,
  requiresNetwork: false,
};
const enhanced: NativeVoice = {
  id: 'th-enhanced',
  name: 'Kanya',
  locale: 'th-TH',
  quality: 'enhanced',
  needsDownload: true,
  requiresNetwork: false,
};

async function open(overrides: Partial<AppListen> = {}) {
  const listen = fakeAppListen({
    sheetOpen: true,
    voices: [compact],
    voice: compact,
    ...overrides,
  });
  await renderScreen(
    <FakeAppListenProvider value={listen}>
      <AppListenSheet />
    </FakeAppListenProvider>,
  );
  return listen;
}
const called = (listen: ReturnType<typeof fakeAppListen>, method: string) =>
  listen.calls.filter((c) => c.method === method);

describe('AppListenSheet', () => {
  afterEach(() => jest.restoreAllMocks());

  it('AppListenSheet_WhenStartTapped_ShouldStart', async () => {
    const listen = await open();
    await fireEvent.press(screen.getByTestId(ids.start));
    await waitFor(() => expect(called(listen, 'closeSheet')).toHaveLength(1));
    expect(called(listen, 'start')).toHaveLength(1);
    expect(screen.getByText('Listen in ไทย')).toBeOnTheScreen();
  });

  it('AppListenSheet_WhenStartFails_ShouldShowCouldntStart', async () => {
    const starts: string[] = [];
    const closes: string[] = [];
    function Harness() {
      const [error, setError] = useState<AppListen['error']>(null);
      const listen = fakeAppListen({
        sheetOpen: true,
        voices: [compact],
        voice: compact,
        error,
        start: () => {
          starts.push('start');
          setError('couldntStart');
          return Promise.reject(new Error('session_failed'));
        },
        closeSheet: () => closes.push('close') as unknown as void,
      });
      return (
        <FakeAppListenProvider value={listen}>
          <AppListenSheet />
        </FakeAppListenProvider>
      );
    }
    await renderScreen(<Harness />);
    expect(screen.queryByTestId(ids.couldntStart)).not.toBeOnTheScreen();
    await fireEvent.press(screen.getByTestId(ids.start));
    expect(starts).toEqual(['start']);
    expect(screen.getByTestId(ids.couldntStart)).toHaveTextContent(
      "Couldn't start listening. Try again.",
    );
    expect(closes).toEqual([]);
    expect(screen.getByText('Listen in ไทย')).toBeOnTheScreen();
    expect(screen.getByTestId(ids.start)).toBeEnabled();
  });

  it('AppListenSheet_WhenOnlyCmnCnInstalled_ShouldShowMandarinRow', async () => {
    const cmn: NativeVoice = { ...compact, id: 'cmn', name: 'Lili', locale: 'cmn-CN' };
    await open({ language: 'zh-Hant', voices: [cmn], voice: null, zhHant: 'zh-TW' });
    expect(screen.getByTestId(ids.voice('cmn'))).toBeOnTheScreen();
  });

  it('AppListenSheet_WhenOpened_ShouldMountPlaysOnChips', async () => {
    await open();
    expect(screen.getByTestId('plays-on-chips')).toBeOnTheScreen();
  });

  it('AppListenSheet_WhenTryTapped_ShouldPreviewVoice', async () => {
    const listen = await open();
    await fireEvent.press(screen.getByTestId(ids.try('th-compact')));
    expect(called(listen, 'previewVoice')[0]?.args).toEqual(['th-compact']);
  });

  it('AppListenSheet_WhenEnhancedVoiceNotDownloaded_ShouldOfferGet', async () => {
    await open({ voices: [compact, enhanced] });
    expect(screen.getByLabelText('Try Kanya')).toBeOnTheScreen();
    expect(screen.getByLabelText('Get Kanya Enhanced voice')).toBeOnTheScreen();
    expect(screen.getByText('Compact · on this phone')).toBeOnTheScreen();
    expect(screen.getByText('Kanya (Enhanced)')).toBeOnTheScreen();
    expect(screen.getByText('Sounds more natural · a free download')).toBeOnTheScreen();
    await fireEvent.press(screen.getByTestId(ids.get('th-enhanced')));
    expect(screen.getByText('Get the Enhanced ไทย voice')).toBeOnTheScreen();
    expect(screen.getByText('3. ไทย › Kanya (Enhanced) › Download')).toBeOnTheScreen();
    expect(screen.getByTestId(listenTestIds.betterVoiceSheet)).toBeOnTheScreen();
  });

  it('AppListenSheet_WhenZhHant_ShouldOfferCantoneseAndMandarin', async () => {
    const hk: NativeVoice = { ...compact, id: 'hk', name: 'Sinji', locale: 'zh-HK' };
    const tw: NativeVoice = { ...compact, id: 'tw', name: 'Meijia', locale: 'zh-TW' };
    const listen = await open({
      language: 'zh-Hant',
      voices: [hk, tw],
      voice: null,
      zhHant: null,
    });
    expect(screen.getByText('Listen in 繁體中文')).toBeOnTheScreen();
    expect(
      screen.getByText('Traditional Chinese can be read in two spoken languages.'),
    ).toBeOnTheScreen();
    expect(screen.getByText('粵語 Cantonese (Sinji · zh-HK)')).toBeOnTheScreen();
    expect(screen.getByText('國語 Mandarin (Meijia · zh-TW)')).toBeOnTheScreen();
    expect(screen.getByTestId(ids.start)).toBeDisabled();
    await fireEvent.press(screen.getByTestId(ids.zhHant('zh-TW')));
    expect(called(listen, 'choose')[0]?.args).toEqual([{ zhHant: 'zh-TW' }]);
  });

  it('AppListenSheet_WhenNoVoiceOnIos_ShouldShowAppNoVoiceTextAndOpenSettings', async () => {
    jest.replaceProperty(Platform, 'OS', 'ios');
    const listen = await open({ status: 'noVoice', voices: [], voice: null });
    expect(screen.getByText('This phone has no ไทย voice.')).toBeOnTheScreen();
    expect(screen.getByText('Listen needs one to read the ไทย lines aloud.')).toBeOnTheScreen();
    expect(
      screen.getByText(
        'Add one: Settings › Accessibility › Spoken Content › Voices › ไทย, then come back.',
      ),
    ).toBeOnTheScreen();
    await fireEvent.press(screen.getByText('Open Settings'));
    expect(called(listen, 'openVoiceInstaller')).toHaveLength(1);
    await fireEvent.press(screen.getByTestId(ids.keepSubtitles));
    expect(called(listen, 'closeSheet')).toHaveLength(1);
  });

  it('AppListenSheet_WhenNoVoiceOnAndroid_ShouldOfferInstallAVoice', async () => {
    jest.replaceProperty(Platform, 'OS', 'android');
    const listen = await open({ status: 'noVoice', voices: [], voice: null });
    expect(
      screen.getByText("Add one with the phone's voice installer, then come back."),
    ).toBeOnTheScreen();
    await fireEvent.press(screen.getByText('Install a voice'));
    expect(called(listen, 'openVoiceInstaller')).toHaveLength(1);
  });

  it('AppListenSheet_WhenNoVoice_ShouldDisableStart', async () => {
    await open({ status: 'noVoice', voices: [], voice: null });
    expect(screen.getByTestId(ids.start)).toBeDisabled();
  });
});
