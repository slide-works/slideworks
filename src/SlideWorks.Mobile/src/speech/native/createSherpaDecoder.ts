import type { SpeechModelView } from '@slideworks/core/liveSpeech/speechModels';
import { createSTT } from 'react-native-sherpa-onnx/stt';
import type { ModelPaths } from '../models/types';
import type { Decoded, Decoder } from '../types';
import { scriptConfidence } from './scriptShare';

const ROLES = ['encoder', 'decoder', 'joiner', 'tokens'];

function directoryOf(path: string): string {
  return path.slice(0, path.lastIndexOf('/'));
}

// A sherpa-onnx offline nemo_transducer recogniser over one model. The binding loads a model from a directory, so the
// model's four files must sit in one (the model store downloads them side by side).
export async function createSherpaDecoder(
  model: SpeechModelView,
  paths: ModelPaths,
): Promise<Decoder> {
  const lang = model.languages[0];
  if (lang === undefined) throw new Error(`The ${model.id} model lists no language.`);
  if (model.modelType !== 'nemo_transducer')
    throw new Error(`The ${model.id} model is a ${model.modelType}, not a nemo_transducer.`);
  const files = ROLES.map((role) => {
    const path = paths[role];
    if (path === undefined) throw new Error(`The ${model.id} model has no ${role} file.`);
    return path;
  });
  const directory = directoryOf(files[0]!);
  if (files.some((file) => directoryOf(file) !== directory))
    throw new Error(`The ${model.id} model files are not in one folder.`);

  const stt = await createSTT({
    modelPath: { type: 'file', path: directory },
    modelType: 'nemo_transducer',
  });
  // Release intent is kept apart from the destroy promise: a failed destroy can be retried, but the recogniser may be
  // half torn down, so the decoder never decodes again once release was asked for.
  let released = false;
  let destroying: Promise<void> | null = null;
  return {
    modelId: model.id,
    lang,
    async decode(samples): Promise<Decoded> {
      if (released) throw new Error('The decoder was released.');
      const started = Date.now();
      const result = await stt.transcribeSamples(Array.from(samples), 16000);
      const text = result.text.trim();
      return {
        text,
        confidence: scriptConfidence(lang, text, result.tokens.length),
        ms: Date.now() - started,
      };
    },
    // Callers share one destroy; if it fails the next call tries again.
    release() {
      released = true;
      destroying ??= stt.destroy().catch((error: unknown) => {
        destroying = null;
        throw error;
      });
      return destroying;
    },
  };
}
