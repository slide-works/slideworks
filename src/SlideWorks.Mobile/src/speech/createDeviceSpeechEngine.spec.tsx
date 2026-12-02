import type { SpeechModelView } from '@slideworks/core/liveSpeech/speechModels';
import { Text } from 'react-native';
import { LiveSpeechProviders } from '../liveSpeech/LiveSpeechProviders';
import { liveSpeechServices } from '../test-support/liveSpeech/services';
import { aSpeechModels } from '../test-support/liveSpeech/builders';
import { fakeModelStore } from '../test-support/liveSpeech/fakes';
import { renderScreen } from '../test-support/renderScreen';
import { createDeviceSpeechEngine } from './createDeviceSpeechEngine';
import { createMicVadInput } from './createMicVadInput';
import { createSherpaDecoder } from './createSherpaDecoder';
import { createSpeechEngine } from './createSpeechEngine';
import type { ModelStatus, ModelStore } from './models/types';
import { useModelStore } from './models/useModelStore';

jest.mock('./createSherpaDecoder', () => ({
  createSherpaDecoder: jest.fn(async (model: { id: string; languages: string[] }) => ({
    modelId: model.id,
    lang: model.languages[0],
    decode: async () => ({ text: '', confidence: 0, ms: 0 }),
    release: async () => undefined,
  })),
}));
jest.mock('./createMicVadInput', () => ({
  createMicVadInput: jest.fn(() => ({ start: async () => undefined, stop: async () => undefined })),
}));
jest.mock('./createSpeechEngine', () => ({
  createSpeechEngine: jest.fn(() => ({
    start: async () => undefined,
    stop: async () => undefined,
  })),
}));

const view = (id: string, purpose: 'stt' | 'vad', languages: string[]): SpeechModelView => ({
  ...aSpeechModels().models[0],
  id,
  purpose,
  languages,
});
const status = (m: SpeechModelView, state: ModelStatus['state']): ModelStatus => ({
  id: m.id,
  purpose: m.purpose,
  lang: m.languages[0] ?? null,
  state,
  bytes: m.bytes,
  receivedBytes: state === 'ready' ? m.bytes : 0,
  error: null,
});

const vad = view('silero', 'vad', []);
const english = view('en-model', 'stt', ['en']);
const thai = view('th-model', 'stt', ['th']);
const paths = {
  silero: { vad: '/m/vad' },
  'en-model': { encoder: '/m/en' },
  'th-model': { encoder: '/m/th' },
};

// The store as the screen gets it: through useModelStore() under LiveSpeechProviders, so broken provider wiring fails.
async function storeThroughProvider(store: ModelStore): Promise<ModelStore> {
  let seen: ModelStore | null = null;
  function Probe() {
    seen = useModelStore();
    return <Text>probe</Text>;
  }
  await renderScreen(
    <LiveSpeechProviders services={liveSpeechServices({ modelStore: store })}>
      <Probe />
    </LiveSpeechProviders>,
  );
  if (seen === null) throw new Error('The probe did not render.');
  return seen;
}

beforeEach(() => jest.clearAllMocks());

describe('createDeviceSpeechEngine', () => {
  it('uses English only when Thai isn’t ready', async () => {
    const store = await storeThroughProvider(
      fakeModelStore(
        [vad, english, thai],
        [status(vad, 'ready'), status(english, 'ready'), status(thai, 'missing')],
        paths,
      ),
    );
    await createDeviceSpeechEngine(store, ['en', 'th'], 'bt-7');

    expect(createSherpaDecoder).toHaveBeenCalledTimes(1);
    expect(createSherpaDecoder).toHaveBeenCalledWith(english, paths['en-model']);
    expect(createMicVadInput).toHaveBeenCalledWith(paths.silero, 'bt-7');
    const [{ decoders }] = (createSpeechEngine as jest.Mock).mock.calls[0] as [
      { decoders: { modelId: string }[] },
    ];
    expect(decoders.map((d) => d.modelId)).toEqual(['en-model']);
  });

  it('uses both when both are ready', async () => {
    const store = await storeThroughProvider(
      fakeModelStore(
        [vad, english, thai],
        [status(vad, 'ready'), status(english, 'ready'), status(thai, 'ready')],
        paths,
      ),
    );
    await createDeviceSpeechEngine(store, ['en', 'th'], null);
    expect(createSherpaDecoder).toHaveBeenCalledTimes(2);
  });

  it('refuses when no model for the languages is ready', async () => {
    const store = await storeThroughProvider(
      fakeModelStore([vad, english], [status(vad, 'ready'), status(english, 'missing')], paths),
    );
    await expect(createDeviceSpeechEngine(store, ['en'], null)).rejects.toThrow(/No speech model/);
  });

  it('throws when a ready model has no files on this phone', async () => {
    const store = await storeThroughProvider(
      fakeModelStore(
        [vad, english, thai],
        [status(vad, 'ready'), status(english, 'ready'), status(thai, 'ready')],
        { silero: paths.silero, 'en-model': paths['en-model'] },
      ),
    );
    await expect(createDeviceSpeechEngine(store, ['en', 'th'], null)).rejects.toThrow(/th-model/);
    expect(createSpeechEngine).not.toHaveBeenCalled();
  });
});
