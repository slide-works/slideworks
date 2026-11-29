import { createContext, useContext } from 'react';
import { useDeviceCaptionsController } from '../captions/useDeviceCaptionsController';
import type { CaptionsController } from '../captions/types';
import { useDeviceSpeakerSession } from '../speaker/useDeviceSpeakerSession';
import type { SpeakerSession } from '../speaker/types';
import { createDeviceModelStore } from '../speech/models/deviceModelStore';
import type { ModelStore } from '../speech/models/types';

// What the live-speech hooks read through the provider. The session and controller factories are hooks.
export type LiveSpeechServices = {
  modelStore: ModelStore;
  useSpeakerSession: (deckId: string) => SpeakerSession;
  useCaptionsController: (session: SpeakerSession) => CaptionsController;
};

export const defaultLiveSpeechServices: LiveSpeechServices = {
  modelStore: createDeviceModelStore(),
  useSpeakerSession: useDeviceSpeakerSession,
  useCaptionsController: useDeviceCaptionsController,
};

let installed: LiveSpeechServices = defaultLiveSpeechServices;

// Sets what a LiveSpeechProviders without its own services provides (the app's start, and renderApp's overrides).
export function installLiveSpeechServices(services: LiveSpeechServices): void {
  installed = services;
}

export const LiveSpeechContext = createContext<LiveSpeechServices | null>(null);

export function useLiveSpeechServices(): LiveSpeechServices {
  return useContext(LiveSpeechContext) ?? installed;
}
