import { fakeModelStore } from './fakes';
import { defaultLiveSpeechServices, type LiveSpeechServices } from '../../liveSpeech/services';

// What renderApp and renderScreen take to inject fakes: the model store, and the session and controller to return.
export type LiveSpeechOverrides = {
  modelStore?: LiveSpeechServices['modelStore'];
  session?: ReturnType<LiveSpeechServices['useSpeakerSession']>;
  captions?: ReturnType<LiveSpeechServices['useCaptionsController']>;
};

export function liveSpeechServices(overrides: LiveSpeechOverrides = {}): LiveSpeechServices {
  const { modelStore, session, captions } = overrides;
  return {
    // Specs never reach the device store (files, NetInfo, the network): the fake is the default.
    modelStore: modelStore ?? fakeModelStore(),
    useSpeakerSession:
      session === undefined ? defaultLiveSpeechServices.useSpeakerSession : () => session,
    useCaptionsController:
      captions === undefined ? defaultLiveSpeechServices.useCaptionsController : () => captions,
  };
}
