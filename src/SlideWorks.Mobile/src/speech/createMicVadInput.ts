import type { ModelPaths } from './models/types';
import type { SpeechInput } from './types';

// TODO: the microphone and the Silero VAD through sherpa-onnx.
export function createMicVadInput(vad: ModelPaths): SpeechInput {
  void vad;
  throw new Error('Not built yet');
}
