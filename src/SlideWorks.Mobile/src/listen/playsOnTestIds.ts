// Test ids for Plays on and the microphone explainer. Specs assert these, never copy.
export const playsOnTestIds = {
  chip: (key: string) => `app-listen-plays-on-${key}`,
  otherDevice: 'app-listen-plays-on-other-device',
  hint: 'app-listen-plays-on-hint',
  refused: 'app-listen-plays-on-refused',
  explainerText: 'app-listen-earpiece-explainer-text',
  explainerContinue: 'app-listen-earpiece-explainer-continue',
  explainerNotNow: 'app-listen-earpiece-explainer-not-now',
  explainerDenied: 'app-listen-earpiece-explainer-denied',
  explainerOpenSettings: 'app-listen-earpiece-explainer-open-settings',
} as const;
