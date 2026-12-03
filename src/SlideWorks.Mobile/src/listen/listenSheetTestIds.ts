// Test ids inside the app Listen sheet and the better-voice sheet. Specs assert these, never copy.
export const listenSheetTestIds = {
  voice: (id: string) => `app-listen-voice-${id}`,
  try: (id: string) => `app-listen-try-${id}`,
  get: (id: string) => `app-listen-get-${id}`,
  rate: (rate: number) => `app-listen-rate-${rate}`,
  zhHant: (variant: 'zh-HK' | 'zh-TW') => `app-listen-zh-hant-${variant}`,
  start: 'app-listen-start',
  couldntStart: 'app-listen-couldnt-start',
  noVoice: 'app-listen-no-voice',
  noVoiceAction: 'app-listen-no-voice-action',
  keepSubtitles: 'app-listen-keep-subtitles',
  betterOpenSettings: 'app-listen-better-open-settings',
  betterNotNow: 'app-listen-better-not-now',
} as const;
