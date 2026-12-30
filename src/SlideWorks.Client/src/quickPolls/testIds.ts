// SW-619: the two Ask the room buttons and the places the quick poll parts are drawn in. Each part's own ids are its own.
export const QUICK_POLL_TEST_IDS = {
  presenterAsk: 'presenter-tool-ask',
  presenterAskReason: 'presenter-ask-reason',
  remoteAsk: 'speaker-ask',
  overlay: 'quick-poll-overlay',
  menu: 'quick-ask-menu',
  panel: 'quick-poll-panel',
  sheet: 'quick-ask-sheet',
  strip: 'quick-poll-strip',
} as const;
