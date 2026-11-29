import { useLiveSpeechServices } from '../liveSpeech/services';
import type { SpeakerSession } from './types';

export function useSpeakerSession(deckId: string): SpeakerSession {
  return useLiveSpeechServices().useSpeakerSession(deckId);
}
