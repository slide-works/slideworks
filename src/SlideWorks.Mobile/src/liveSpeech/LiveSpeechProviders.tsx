import type { ReactNode } from 'react';
import { LiveSpeechContext, type LiveSpeechServices, useLiveSpeechServices } from './services';

// Provides the model store, the speaker-session factory and the captions-controller factory. Without `services` it
// provides what is installed.
export function LiveSpeechProviders({
  services,
  children,
}: {
  services?: LiveSpeechServices;
  children: ReactNode;
}) {
  const installed = useLiveSpeechServices();
  return (
    <LiveSpeechContext.Provider value={services ?? installed}>
      {children}
    </LiveSpeechContext.Provider>
  );
}
