import { ADMIN_TRANSLATIONS_TEST_IDS } from './testIds';

// The Speech to text tab. SW-884 replaces this file, keeping its name and this export.
export function SpeechTab() {
  return (
    <p
      data-testid={ADMIN_TRANSLATIONS_TEST_IDS.speechPanel}
      className="panel px-4 py-3 text-meta text-ink-muted"
    >
      Speech to text models arrive with live subtitles (SW-884).
    </p>
  );
}
