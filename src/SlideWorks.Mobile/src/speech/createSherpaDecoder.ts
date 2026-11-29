import type { SpeechModelView } from '@slideworks/core/liveSpeech/speechModels';
import type { ModelPaths } from './models/types';
import type { Decoder } from './types';

// TODO: a sherpa-onnx offline recogniser over the model's files.
export function createSherpaDecoder(model: SpeechModelView, paths: ModelPaths): Promise<Decoder> {
  void model;
  void paths;
  return Promise.reject(new Error('Not built yet'));
}
