import { useT } from '../../i18n/useT';
import { GUEST_TEST_IDS } from '../testIds';

// The one-time line that tells a guest the slides started in their phone's language (D3), with Change to open the sheet.
export function LanguageBanner({
  name,
  slidesIn = null,
  onChange,
}: {
  name: string;
  // The language the slides are in when the deck has none in the guest's, else null.
  slidesIn?: string | null;
  onChange: () => void;
}) {
  const t = useT();
  return (
    <div
      data-testid={GUEST_TEST_IDS.languageBanner}
      role="status"
      className="flex flex-wrap items-center gap-2 rounded-xl border border-(--sw-night-line) bg-white/5 px-3 py-2 text-xs text-(--sw-night-2) [@media(orientation:landscape)_and_(max-height:500px)]:hidden"
    >
      <span className="min-w-0 grow basis-40 wrap-anywhere">
        {slidesIn === null
          ? t('Showing the slides in {language}.', { language: name })
          : t('This page is in {language}. The slides are in {primary}.', {
              language: name,
              primary: slidesIn,
            })}
      </span>
      <button
        type="button"
        data-testid={GUEST_TEST_IDS.languageBannerChange}
        onClick={onChange}
        className="ml-auto min-h-8 rounded-lg px-2 font-semibold text-(--sw-accent-glow) focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--sw-accent-glow)"
      >
        {t('Change')}
      </button>
    </div>
  );
}
