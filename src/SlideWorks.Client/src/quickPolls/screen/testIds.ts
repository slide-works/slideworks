// SW-619 C6: the quick poll over the slide on the big screen. The wrapper's own id is in quickPolls/testIds.ts.
export const QUICK_SCREEN_TEST_IDS = {
  card: 'quick-screen-card',
  small: 'quick-screen-small',
  lead: 'quick-screen-lead',
  kind: 'quick-screen-kind',
  question: 'quick-screen-question',
  state: 'quick-screen-state',
  answered: 'quick-screen-answered',
  prompt: 'quick-screen-prompt',
  hiddenNote: 'quick-screen-hidden-note',
  average: 'quick-screen-average',
  middle: 'quick-screen-middle',
  bin: 'quick-screen-bin',
  axis: 'quick-screen-axis',
} as const;

export const quickScreenRowTestId = (position: number) => `quick-screen-row-${position}`;
export const quickScreenBarTestId = (position: number) => `quick-screen-bar-${position}`;
export const quickScreenPercentTestId = (position: number) => `quick-screen-percent-${position}`;
