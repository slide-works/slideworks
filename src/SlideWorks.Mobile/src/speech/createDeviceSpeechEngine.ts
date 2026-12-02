import type { SpeechModelView } from '@slideworks/core/liveSpeech/speechModels';
import { createMicVadInput } from './createMicVadInput';
import { createSherpaDecoder } from './createSherpaDecoder';
import { createSpeechEngine } from './createSpeechEngine';
import type { ModelStore } from './models/types';
import type { Decoder, SpeechEngine } from './types';

// The device's engine: the active VAD, and a decoder for each listened language whose model is on this phone. A language
// whose model isn't ready is left out (the speaker is told in the setup sheet, not here). `micId` is the mic to listen
// through (listMics); null lets the phone pick.
export async function createDeviceSpeechEngine(
  models: ModelStore,
  listening: string[],
  micId: string | null,
): Promise<SpeechEngine> {
  const manifest = models.manifest();
  const ready = (model: SpeechModelView) =>
    models.statuses().some((s) => s.id === model.id && s.state === 'ready');

  const vad = manifest.find((m) => m.purpose === 'vad' && ready(m));
  const vadPaths = vad === undefined ? null : models.pathsFor(vad.id);
  if (vadPaths === null) throw new Error('The voice detection model is not on this phone.');

  const chosen: SpeechModelView[] = [];
  for (const lang of listening) {
    const model = manifest.find(
      (m) => m.purpose === 'stt' && m.languages.includes(lang) && ready(m),
    );
    if (model !== undefined && !chosen.includes(model)) chosen.push(model);
  }
  if (chosen.length === 0) throw new Error('No speech model for the languages is on this phone.');

  const decoders: Decoder[] = [];
  for (const model of chosen) {
    const paths = models.pathsFor(model.id);
    if (paths === null)
      throw new Error(`The ${model.id} model is ready but has no files on this phone.`);
    decoders.push(await createSherpaDecoder(model, paths));
  }
  return createSpeechEngine({ input: createMicVadInput(vadPaths, micId), decoders, now: Date.now });
}
