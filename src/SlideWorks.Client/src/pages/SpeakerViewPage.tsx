import { CAPTIONS_TEST_IDS } from '../captions/testIds';

// /render/:id/speaker, the page the app's two speaker WebViews load.
// TODO: render the current and next slide with postMessage control.
export function SpeakerViewPage() {
  return <div data-testid={CAPTIONS_TEST_IDS.speakerViewPage} />;
}
