import { fireEvent, screen } from '@testing-library/react-native';
import type { SpeechModelView } from '@slideworks/core/liveSpeech/speechModels';
import { renderScreen } from '../../../test-support/renderScreen';
import type { ModelState, ModelStatus } from '../../../speech/models/types';
import { talkTestIds } from '../testIds';
import type { SetupSheetProps } from './props';
import {
  SetupSheet,
  setupGetTestId,
  setupMobileDataYesTestId,
  setupStartTestId,
  setupUseMobileDataTestId,
} from './SetupSheet';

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
    keepTranscript: false,
    error: null,
    disabled: false,
    onDownload: jest.fn(),
    onCancel: jest.fn(),
    onSetListening: jest.fn(),
    onSetKeepTranscript: jest.fn(),
    onStart: jest.fn(),
    onClose: jest.fn(),
    ...overrides,
  };
}

describe('SetupSheet', () => {
  it('SetupSheet_WhenThaiMissingOnCellular_ShouldOfferGetOnWifi', async () => {
    const p = props();
    await renderScreen(<SetupSheet {...p} />);
    expect(screen.getByTestId(talkTestIds.setupModelRow('m-th'))).toBeOnTheScreen();
    await fireEvent.press(screen.getByTestId(setupGetTestId('m-th')));
    expect(p.onDownload).toHaveBeenCalledWith(['m-th'], { allowMobileData: false });
    expect(screen.queryByTestId(setupGetTestId('m-en'))).toBeNull();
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
    await fireEvent.press(screen.getByTestId(setupUseMobileDataTestId('m-th')));
    expect(p.onDownload).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByTestId(setupMobileDataYesTestId));
    expect(p.onDownload).toHaveBeenCalledWith(['m-th'], { allowMobileData: true });
  });

  it('SetupSheet_WhenModelsNotReady_ShouldNotStart', async () => {
    const p = props();
    await renderScreen(<SetupSheet {...p} />);
    await fireEvent.press(screen.getByTestId(setupStartTestId));
    expect(p.onStart).not.toHaveBeenCalled();
  });

  it('SetupSheet_WhenAllReady_ShouldStart', async () => {
    const p = props({
      statuses: [status('m-en', 'ready'), status('m-th', 'ready'), status('m-vad', 'ready')],
    });
    await renderScreen(<SetupSheet {...p} />);
    await fireEvent.press(screen.getByTestId(setupStartTestId));
    expect(p.onStart).toHaveBeenCalledTimes(1);
  });

  it('SetupSheet_WhenVadMissing_ShouldOfferItAndNotStart', async () => {
    const p = props({
      statuses: [status('m-en', 'ready'), status('m-th', 'ready'), status('m-vad', 'missing')],
    });
    await renderScreen(<SetupSheet {...p} />);
    expect(screen.getByTestId(talkTestIds.setupModelRow('m-vad'))).toBeOnTheScreen();
    await fireEvent.press(screen.getByTestId(setupStartTestId));
    expect(p.onStart).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByTestId(setupGetTestId('m-vad')));
    expect(p.onDownload).toHaveBeenCalledWith(['m-vad'], { allowMobileData: false });
  });

  it('SetupSheet_ShouldExplainTheSurerModel', async () => {
    await renderScreen(<SetupSheet {...props()} />);
    expect(screen.getByText('Each line goes to the surer model')).toBeOnTheScreen();
  });

  it('SetupSheet_WhenDisabled_ShouldNotStart', async () => {
    const p = props({
      statuses: [status('m-en', 'ready'), status('m-th', 'ready'), status('m-vad', 'ready')],
      disabled: true,
    });
    await renderScreen(<SetupSheet {...p} />);
    await fireEvent.press(screen.getByTestId(setupStartTestId));
    expect(p.onStart).not.toHaveBeenCalled();
  });

  it('SetupSheet_WhenMicDenied_ShouldShowReasonAndNotStart', async () => {
    const p = props({
      statuses: [status('m-en', 'ready'), status('m-th', 'ready'), status('m-vad', 'ready')],
      mic: 'denied',
    });
    await renderScreen(<SetupSheet {...p} />);
    expect(screen.getByTestId(talkTestIds.setupMicDenied)).toBeOnTheScreen();
    await fireEvent.press(screen.getByTestId(setupStartTestId));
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
