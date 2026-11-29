import { useLiveSpeechServices } from '../liveSpeech/services';
import type { SpeakerSession } from '../speaker/types';
import type { CaptionsController } from './types';

// Takes the screen's one session, so SendCaption goes over the connection that joined.
export function useCaptionsController(session: SpeakerSession): CaptionsController {
  return useLiveSpeechServices().useCaptionsController(session);
}
