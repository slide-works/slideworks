import { countText, coveragePills } from './coverageText';
import { TRANSLATIONS_CARD_TEST_IDS as IDS } from './testIds';
import type { TranslationLanguageView } from './translationsView';

const PILL_TONE = {
  complete: 'bg-ok-soft text-ok',
  missing: 'bg-warn-soft text-warn',
  stale: 'bg-warn-soft text-warn',
} as const;

// One language of the Translations card: its own name over its English name, a meter, "{current} of {lines}", the
// status pills and the remove button.
export function CoverageRow({
  language,
  disabled,
  onRemove,
}: {
  language: TranslationLanguageView;
  disabled: boolean;
  onRemove: (origin: HTMLElement) => void;
}) {
  const percent =
    language.lines === 0 ? 100 : Math.round((language.current / language.lines) * 100);
  const complete = language.missing === 0 && language.stale === 0;
  return (
    <li data-testid={IDS.row} className="flex flex-wrap items-center gap-x-3 gap-y-1">
      <span className="grid min-w-24">
        <b className="font-semibold text-ink">{language.name}</b>
        <span className="text-ink-muted">{language.englishName}</span>
      </span>
      <span aria-hidden className="h-1.5 w-24 overflow-hidden rounded-full bg-panel-2">
        <i
          className={`block h-full ${complete ? 'bg-ok' : 'bg-warn'}`}
          style={{ width: `${percent}%` }}
        />
      </span>
      <span data-testid={IDS.rowCount} className="text-ink">
        {countText(language)}
      </span>
      <span className="flex flex-wrap gap-1">
        {coveragePills(language).map((pill) => (
          <span
            key={pill.kind}
            data-testid={IDS.rowStatus}
            className={`rounded-full px-2 py-0.5 text-xs font-medium ${PILL_TONE[pill.kind]}`}
          >
            {pill.text}
          </span>
        ))}
      </span>
      <button
        type="button"
        data-testid={IDS.rowRemove}
        aria-label={`Remove ${language.englishName}`}
        disabled={disabled}
        onClick={(event) => onRemove(event.currentTarget)}
        className="btn-ghost ml-auto"
      >
        Remove
      </button>
    </li>
  );
}
