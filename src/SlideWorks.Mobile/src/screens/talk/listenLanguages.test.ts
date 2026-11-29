import { describe, expect, it } from 'vitest';
import { aSpeechModels } from '../../test-support/liveSpeech/builders';
import { listenLanguages } from './listenLanguages';

describe('listenLanguages', () => {
  it('lists each stt language with its model state, missing when the store has no status', () => {
    const [model] = aSpeechModels().models;
    const stt = { ...model, id: 'en-model', purpose: 'stt' as const, languages: ['en', 'th'] };
    const vad = { ...model, id: 'silero', purpose: 'vad' as const, languages: [] };
    const status = (id: string, state: 'ready' | 'missing') => ({
      id,
      purpose: 'stt' as const,
      lang: null,
      state,
      bytes: 1,
      receivedBytes: 0,
      error: null,
    });
    expect(listenLanguages([stt, vad], [status('en-model', 'ready')])).toEqual([
      { lang: 'en', modelId: 'en-model', state: 'ready' },
      { lang: 'th', modelId: 'en-model', state: 'ready' },
    ]);
    expect(listenLanguages([stt], [])).toEqual([
      { lang: 'en', modelId: 'en-model', state: 'missing' },
      { lang: 'th', modelId: 'en-model', state: 'missing' },
    ]);
  });
});
