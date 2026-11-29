// Test ids for the Speech models screen. Specs assert these, never copy.
export const speechModelsTestIds = {
  root: 'speech-models',
  row: (id: string) => `speech-models-row-${id}`,
  rowState: (id: string) => `speech-models-row-state-${id}`,
  download: (id: string) => `speech-models-download-${id}`,
  cancel: (id: string) => `speech-models-cancel-${id}`,
  error: 'speech-models-error',
  mobileDataConfirm: (id: string) => `speech-models-mobile-data-confirm-${id}`,
} as const;
