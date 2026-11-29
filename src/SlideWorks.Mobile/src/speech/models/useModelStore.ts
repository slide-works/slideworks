import { useLiveSpeechServices } from '../../liveSpeech/services';
import type { ModelStore } from './types';

// The one store.
export function useModelStore(): ModelStore {
  return useLiveSpeechServices().modelStore;
}
