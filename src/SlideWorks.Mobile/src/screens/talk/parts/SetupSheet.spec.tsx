import { fireEvent, screen } from '@testing-library/react-native';
import type { SpeechModelView } from '@slideworks/core/liveSpeech/speechModels';
import { mockStorage } from '../../../test-support/nativeMocks';
import { renderScreen } from '../../../test-support/renderScreen';
import type { ModelState, ModelStatus } from '../../../speech/models/types';
import { languageName } from '../../../speech/languageName';
import { talkTestIds } from '../testIds';
import type { SetupSheetProps } from './props';
import { MIC_TIP_SEEN_KEY } from './MicTip';
import { SetupSheet } from './SetupSheet';

const model = (id: string, lang: string): SpeechModelView => ({
  id,
  purpose: 'stt',
  engine: 'sherpa',
  modelType: 'transducer',
  languages: [lang],
  files: [],
  bytes: 120_000_000,
  licence: null,
});
const vadModel = (): SpeechModelView => ({
  ...model('m-vad', 'en'),
  purpose: 'vad',
  languages: [],
});
const status = (id: string, state: ModelState): ModelStatus => ({
  id,
  purpose: 'stt',
  lang: null,
  state,
  bytes: 120_000_000,
  receivedBytes: 0,
  error: null,
});

function props(overrides: Partial<SetupSheetProps> = {}): SetupSheetProps {
  return {
    visible: true,
    models: [model('m-en', 'en'), model('m-th', 'th'), vadModel()],
    statuses: [status('m-en', 'ready'), status('m-th', 'missing'), status('m-vad', 'ready')],
    listening: ['en', 'th'],
    available: [
      { lang: 'en', modelId: 'm-en', state: 'ready' },
      { lang: 'th', modelId: 'm-th', state: 'missing' },
    ],
    mic: 'granted',
    microphone: null,
    microphones: [{ id: 'b1', name: 'This phone', kind: 'phone' }],
    keepTranscript: false,
    error: null,
    disabled: false,
    onDownload: jest.fn(),
    onCancel: jest.fn(),
    onSetListening: jest.fn(),
    onSetKeepTranscript: jest.fn(),
    onSetMicrophone: jest.fn(),
    onStart: jest.fn(),
    onClose: jest.fn(),
    ...overrides,
  };
}

describe('SetupSheet', () => {
  beforeEach(() => {
    mockStorage.kv.set(MIC_TIP_SEEN_KEY, '1');
  });

  it('SetupSheet_WhenFirstTimeOnThisPhone_ShouldShowMicTipFirst', async () => {
    mockStorage.kv.clear();
    await renderScreen(<SetupSheet {...props()} />);
    expect(screen.getByTestId(talkTestIds.micTip)).toBeOnTheScreen();
    expect(screen.queryByTestId(talkTestIds.setupStart)).toBeNull();
    expect(screen.queryByTestId(`${talkTestIds.setupSheet}-title`)).toBeNull();
    await fireEvent.press(screen.getByTestId(talkTestIds.micTipGotIt));
    expect(screen.getByTestId(`${talkTestIds.setupSheet}-title`)).toBeOnTheScreen();
    expect(mockStorage.kv.get(MIC_TIP_SEEN_KEY)).toBe('1');
    expect(screen.queryByTestId(talkTestIds.micTip)).toBeNull();
    expect(screen.getByTestId(talkTestIds.setupStart)).toBeOnTheScreen();
  });

  it('SetupSheet_WhenTipSeen_ShouldOpenOnSetup', async () => {
    await renderScreen(<SetupSheet {...props()} />);
    expect(screen.queryByTestId(talkTestIds.micTip)).toBeNull();
    expect(screen.getByTestId(talkTestIds.setupStart)).toBeOnTheScreen();
    await fireEvent.press(screen.getByTestId(talkTestIds.micLineTips));
    expect(screen.getByTestId(talkTestIds.micTip)).toBeOnTheScreen();
  });

  it('SetupSheet_WhenThaiMissingOnCellular_ShouldOfferGetOnWifi', async () => {
    const p = props();
    await renderScreen(<SetupSheet {...p} />);
    expect(screen.getByTestId(talkTestIds.setupModelRow('m-th'))).toBeOnTheScreen();
    await fireEvent.press(screen.getByTestId(talkTestIds.setupGet('m-th')));
    expect(p.onDownload).toHaveBeenCalledWith(['m-th'], { allowMobileData: false });
    expect(screen.queryByTestId(talkTestIds.setupGet('m-en'))).toBeNull();
  });

  it('SetupSheet_WhenMobileDataConfirmed_ShouldDownloadWithMobileData', async () => {
    const p = props({
      statuses: [
        status('m-en', 'ready'),
        status('m-th', 'waitingForWifi'),
        status('m-vad', 'ready'),
      ],
    });
    await renderScreen(<SetupSheet {...p} />);
    expect(screen.queryByTestId(talkTestIds.setupMobileDataConfirm)).toBeNull();
    await fireEvent.press(screen.getByTestId(talkTestIds.setupUseMobileData('m-th')));
    expect(p.onDownload).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByTestId(talkTestIds.setupMobileDataYes));
    expect(p.onDownload).toHaveBeenCalledWith(['m-th'], { allowMobileData: true });
  });

  it('SetupSheet_WhenModelsNotReady_ShouldNotStart', async () => {
    const p = props();
    await renderScreen(<SetupSheet {...p} />);
    await fireEvent.press(screen.getByTestId(talkTestIds.setupStart));
    expect(p.onStart).not.toHaveBeenCalled();
  });

  it('SetupSheet_WhenAllReady_ShouldStart', async () => {
    const p = props({
      statuses: [status('m-en', 'ready'), status('m-th', 'ready'), status('m-vad', 'ready')],
    });
    await renderScreen(<SetupSheet {...p} />);
    await fireEvent.press(screen.getByTestId(talkTestIds.setupStart));
    expect(p.onStart).toHaveBeenCalledTimes(1);
  });

  it('SetupSheet_WhenVadMissing_ShouldOfferItAndNotStart', async () => {
    const p = props({
      statuses: [status('m-en', 'ready'), status('m-th', 'ready'), status('m-vad', 'missing')],
    });
    await renderScreen(<SetupSheet {...p} />);
    expect(screen.getByTestId(talkTestIds.setupModelRow('m-vad'))).toBeOnTheScreen();
    await fireEvent.press(screen.getByTestId(talkTestIds.setupStart));
    expect(p.onStart).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByTestId(talkTestIds.setupGet('m-vad')));
    expect(p.onDownload).toHaveBeenCalledWith(['m-vad'], { allowMobileData: false });
  });

  it('SetupSheet_WhenTwoLanguagesOn_ShouldExplainTheSurerModel', async () => {
    await renderScreen(<SetupSheet {...props()} />);
    expect(screen.getByTestId(talkTestIds.setupSurerModel)).toBeOnTheScreen();
  });

  it('SetupSheet_WhenEnglishReadyAndThaiMissing_ShouldShowChipsAndRows', async () => {
    await renderScreen(<SetupSheet {...props()} />);
    expect(screen.getByTestId(talkTestIds.setupListening('en'))).toHaveTextContent(
      new RegExp(languageName('en')),
    );
    expect(screen.getByTestId(talkTestIds.setupListening('th'))).toHaveTextContent(
      new RegExp(languageName('th')),
    );
    expect(screen.getByTestId(talkTestIds.setupModelStatus('m-en'))).toHaveTextContent(
      /on this phone/,
    );
    expect(screen.getByTestId(talkTestIds.setupGet('m-th'))).toHaveTextContent(/Get on Wi-Fi/);
  });

  it('SetupSheet_WhenModelDownloading_ShouldShowPercentAndDisableStart', async () => {
    const downloading: ModelStatus = {
      ...status('m-th', 'downloading'),
      receivedBytes: 60_000_000,
    };
    const p = props({ statuses: [status('m-en', 'ready'), downloading, status('m-vad', 'ready')] });
    await renderScreen(<SetupSheet {...p} />);
    expect(screen.getByTestId(talkTestIds.setupModelStatus('m-th'))).toHaveTextContent(/50%/);
    expect(screen.getByTestId(talkTestIds.setupStart)).toBeDisabled();
    await fireEvent.press(screen.getByTestId(talkTestIds.setupStart));
    expect(p.onStart).not.toHaveBeenCalled();
  });

  it('SetupSheet_WhenClosed_ShouldRenderRootOnly', async () => {
    await renderScreen(<SetupSheet {...props({ visible: false })} />);
    expect(screen.getByTestId(talkTestIds.setupSheet)).toBeOnTheScreen();
    expect(screen.queryByTestId(talkTestIds.setupStart)).toBeNull();
  });

  it('SetupSheet_WhenDisabled_ShouldNotStart', async () => {
    const p = props({
      statuses: [status('m-en', 'ready'), status('m-th', 'ready'), status('m-vad', 'ready')],
      disabled: true,
    });
    await renderScreen(<SetupSheet {...p} />);
    await fireEvent.press(screen.getByTestId(talkTestIds.setupStart));
    expect(p.onStart).not.toHaveBeenCalled();
  });

  it('SetupSheet_WhenMicDenied_ShouldShowReasonAndNotStart', async () => {
    const p = props({
      statuses: [status('m-en', 'ready'), status('m-th', 'ready'), status('m-vad', 'ready')],
      mic: 'denied',
    });
    await renderScreen(<SetupSheet {...p} />);
    expect(screen.getByTestId(talkTestIds.setupMicDenied)).toBeOnTheScreen();
    await fireEvent.press(screen.getByTestId(talkTestIds.setupStart));
    expect(p.onStart).not.toHaveBeenCalled();
  });

  it('SetupSheet_WhenListeningOnlyEnglish_ShouldShowOnlyEnglishRow', async () => {
    await renderScreen(<SetupSheet {...props({ listening: ['en'] })} />);
    expect(screen.getByTestId(talkTestIds.setupModelRow('m-en'))).toBeOnTheScreen();
    expect(screen.queryByTestId(talkTestIds.setupModelRow('m-th'))).toBeNull();
  });

  it('SetupSheet_WhenKeepTranscriptToggled_ShouldCallOnSetKeepTranscript', async () => {
    const p = props();
    await renderScreen(<SetupSheet {...p} />);
    await fireEvent(screen.getByTestId(talkTestIds.subtitlesKeepTranscript), 'valueChange', true);
    expect(p.onSetKeepTranscript).toHaveBeenCalledWith(true);
  });
});
