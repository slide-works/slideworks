import { aCaptionsSnapshot, fakeCaptionsController, fakeModelStore } from './fakes';
import { defaultLiveSpeechServices, type LiveSpeechServices } from '../../liveSpeech/services';

// What renderApp and renderScreen take to inject fakes: the model store, and the session and controller to return.
export type LiveSpeechOverrides = {
  modelStore?: LiveSpeechServices['modelStore'];
  session?: ReturnType<LiveSpeechServices['useSpeakerSession']>;
  captions?: ReturnType<LiveSpeechServices['useCaptionsController']>;
};

const defaultCaptions = fakeCaptionsController(aCaptionsSnapshot());

export function liveSpeechServices(overrides: LiveSpeechOverrides = {}): LiveSpeechServices {
  const { modelStore, session, captions } = overrides;
  return {
    // Specs never reach the device store (files, NetInfo, the network): the fake is the default.
    modelStore: modelStore ?? fakeModelStore(),
    useSpeakerSession:
      session === undefined ? defaultLiveSpeechServices.useSpeakerSession : () => session,
    // Likewise the controller: specs never reach the microphone or the speech engine.
    useCaptionsController: () => captions ?? defaultCaptions,
  };
}
