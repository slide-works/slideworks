import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SpeechModelView } from '@slideworks/core/liveSpeech/speechModels';
import { aSpeechModels } from '../test-support/liveSpeech/builders';
import { fakeModelStore } from '../test-support/liveSpeech/fakes';
import type { ModelStatus } from './models/types';

const parts = vi.hoisted(() => ({
  createSherpaDecoder: vi.fn(async (model: { id: string; languages: string[] }) => ({
    modelId: model.id,
    lang: model.languages[0],
    decode: async () => ({ text: '', confidence: 0, ms: 0 }),
    release: async () => undefined,
  })),
  createMicVadInput: vi.fn(() => ({ start: async () => undefined, stop: async () => undefined })),
  createSpeechEngine: vi.fn(() => ({ start: async () => undefined, stop: async () => undefined })),
}));
vi.mock('./createSherpaDecoder', () => ({ createSherpaDecoder: parts.createSherpaDecoder }));
vi.mock('./createMicVadInput', () => ({ createMicVadInput: parts.createMicVadInput }));
vi.mock('./createSpeechEngine', () => ({ createSpeechEngine: parts.createSpeechEngine }));

const { createDeviceSpeechEngine } = await import('./createDeviceSpeechEngine');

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

beforeEach(() => vi.clearAllMocks());

describe('createDeviceSpeechEngine', () => {
  it('uses English only when Thai isn’t ready', async () => {
    const store = fakeModelStore(
      [vad, english, thai],
      [status(vad, 'ready'), status(english, 'ready'), status(thai, 'missing')],
      paths,
    );
    await createDeviceSpeechEngine(store, ['en', 'th']);

    expect(parts.createSherpaDecoder).toHaveBeenCalledTimes(1);
    expect(parts.createSherpaDecoder).toHaveBeenCalledWith(english, paths['en-model']);
    expect(parts.createMicVadInput).toHaveBeenCalledWith(paths.silero);
    const [{ decoders }] = parts.createSpeechEngine.mock.calls[0] as unknown as [
      { decoders: { modelId: string }[] },
    ];
    expect(decoders.map((d) => d.modelId)).toEqual(['en-model']);
  });

  it('uses both when both are ready', async () => {
    const store = fakeModelStore(
      [vad, english, thai],
      [status(vad, 'ready'), status(english, 'ready'), status(thai, 'ready')],
      paths,
    );
    await createDeviceSpeechEngine(store, ['en', 'th']);
    expect(parts.createSherpaDecoder).toHaveBeenCalledTimes(2);
  });

  it('refuses when no model for the languages is ready', async () => {
    const store = fakeModelStore(
      [vad, english],
      [status(vad, 'ready'), status(english, 'missing')],
      paths,
    );
    await expect(createDeviceSpeechEngine(store, ['en'])).rejects.toThrow(/No speech model/);
  });

  it('throws when a ready model has no files on this phone', async () => {
    const store = fakeModelStore(
      [vad, english, thai],
      [status(vad, 'ready'), status(english, 'ready'), status(thai, 'ready')],
      { silero: paths.silero, 'en-model': paths['en-model'] },
    );
    await expect(createDeviceSpeechEngine(store, ['en', 'th'])).rejects.toThrow(/th-model/);
    expect(parts.createSpeechEngine).not.toHaveBeenCalled();
  });
});
