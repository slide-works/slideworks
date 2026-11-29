import type { Decoder, SpeechEngine, SpeechInput } from './types';

// TODO: the arbiter (D27): partials with the last final's decoder, phrase ends with every decoder, the surest wins.
export function createSpeechEngine(deps: {
  input: SpeechInput;
  decoders: Decoder[];
  now: () => number;
}): SpeechEngine {
  void deps;
  throw new Error('Not built yet');
}
