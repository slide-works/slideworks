// Test ids for the Scan the code (join by QR) screen. Specs assert these, never copy.
export const scanTestIds = {
  root: 'scan-join',
  camera: 'scan-join-camera',
  loading: 'scan-join-loading',
  denied: 'scan-join-denied',
  requestFailed: 'scan-join-request-failed',
  askAgain: 'scan-join-ask-again',
  notATalk: 'scan-join-not-a-talk',
} as const;
