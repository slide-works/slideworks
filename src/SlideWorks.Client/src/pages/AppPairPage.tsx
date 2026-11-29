import { CAPTIONS_TEST_IDS } from '../captions/testIds';

// /app/pair, where a phone browser lands from the sign-in QR code.
// TODO: point the phone at the SlideWorks app, keeping the code in the fragment.
export function AppPairPage() {
  return <div data-testid={CAPTIONS_TEST_IDS.appPairPage} />;
}
