import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { languageName } from '@slideworks/core/i18n';
import { useAppLanguage } from '../../i18n/AppLanguage';
import { useT } from '../../i18n/useT';
import type { GuestLanguage, GuestTranslations } from '../guestView';
import { SIDE_SHEET_WIDTH } from '@slideworks/core/layout/foldLayout';
import { useGuestLayout } from '../layout/useGuestLayout';
import { SheetHandle } from '../SheetHandle';
import { GUEST_TEST_IDS } from '../testIds';

// The sheet the language chip opens (SW-883 D2): the deck's languages in their own names, each with its name in the app's
// language and how much of the deck it has. A bottom sheet on a portrait phone, a side panel when the phone is sideways, and a 340-wide side sheet
// on an unfolded screen. Escape or the backdrop closes it
// and focus goes back to where it was opened from (or to the chip, when that has gone). A refused switch shows its
// message here and the sheet stays open.
const BOTTOM = 'inset-x-0 bottom-0 mx-auto max-h-[80dvh] max-w-md rounded-t-3xl';
const PANEL = 'inset-y-0 right-0 left-auto max-h-none w-80 rounded-l-3xl';
const SHEET = 'inset-y-0 right-0 left-auto max-h-none rounded-l-3xl';

export function LanguageSheet({
  translations,
  current,
  presenter,
  onPick,
  onClose,
}: {
  // Named in the line under the title.
  presenter?: string;
  translations: GuestTranslations;
  current: string;
  onPick: (code: string) => Promise<void>;
  onClose: () => void;
}) {
  const t = useT();
  const { ui } = useAppLanguage();
  const { layout, sideSheets } = useGuestLayout();
  const placement = layout === 'full' ? 'panel' : sideSheets ? 'sheet' : 'bottom';
  const section = useRef<HTMLElement>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const opener = document.activeElement;
    section.current?.querySelector<HTMLElement>('[aria-pressed="true"]')?.focus();
    return () => {
      const target =
        opener instanceof HTMLElement && opener.isConnected
          ? opener
          : document.querySelector<HTMLElement>(`[data-testid="${GUEST_TEST_IDS.languageChip}"]`);
      target?.focus();
    };
  }, []);

  const primary = languageName(translations.primary, ui);

  // The right-hand label from how much of the deck exists in the language (C6): branch on slides, not on complete.
  const coverage = (language: GuestLanguage) => {
    if (language.slides === 'all') return t('Complete');
    if (language.slides === 'some')
      return t('{percent}% translated', { percent: language.complete });
    return t('Slides in {language}', { language: primary });
  };

  // Every way out is inert while a switch is in flight, so its failure message can't be lost with the sheet.
  const close = () => {
    if (!busy) onClose();
  };

  const pick = async (code: string) => {
    if (code === current) return onClose();
    setBusy(true);
    setFailed(false);
    try {
      await onPick(code);
      onClose();
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };

  // Tab stays inside the sheet.
  const keys = (event: KeyboardEvent) => {
    if (event.key === 'Escape') close();
    if (event.key !== 'Tab') return;
    const items = [...(section.current?.querySelectorAll<HTMLElement>('button') ?? [])];
    if (items.length === 0) return;
    const at = items.indexOf(document.activeElement as HTMLElement);
    const next = event.shiftKey ? (at <= 0 ? items.length - 1 : at - 1) : (at + 1) % items.length;
    event.preventDefault();
    items[next].focus();
  };

  return (
    <>
      <div aria-hidden onClick={close} className="fixed inset-0 z-30 bg-black/50" />
      <section
        ref={section}
        data-testid={GUEST_TEST_IDS.languageSheet}
        role="dialog"
        aria-modal="true"
        aria-labelledby="guest-language-heading"
        onKeyDown={keys}
        className={`fixed z-40 flex flex-col gap-3 overflow-y-auto border border-(--sw-night-line) bg-[#161d33] px-5 pt-4 pb-5 text-white ${placement === 'bottom' ? BOTTOM : placement === 'panel' ? PANEL : SHEET}`}
        style={placement === 'sheet' ? { width: SIDE_SHEET_WIDTH } : undefined}
      >
        {placement === 'bottom' && <SheetHandle />}
        {/* Close stays at the top also where large text makes the whole sheet scroll. Only it: a sticky title would
          cover most of a small screen. */}
        <div className="sticky top-0 z-10 -mb-3 h-0 shrink-0">
          <button
            type="button"
            aria-label={t('Close')}
            data-testid={GUEST_TEST_IDS.languageClose}
            disabled={busy}
            onClick={close}
            className="absolute top-0 right-0 grid size-11 place-items-center rounded-full bg-[color-mix(in_srgb,white_10%,#161d33)] text-xl leading-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--sw-accent-glow)"
          >
            <span aria-hidden>×</span>
          </button>
        </div>
        <div className="min-h-11 shrink-0 pr-14">
          <h2 id="guest-language-heading" className="font-head text-lg font-bold">
            {t('Read the slides in')}
          </h2>
          {presenter !== undefined && (
            <p className="text-xs text-(--sw-night-2)">
              {t('{presenter} presents in {language}.', { presenter, language: primary })}
            </p>
          )}
        </div>
        {/* The list scrolls, so the title and Close stay in view. */}
        <ul className="m-0 flex min-h-24 list-none flex-col gap-2 overflow-y-auto p-1">
          {translations.languages.map((language) => {
            const selected = language.code === current;
            return (
              <li key={language.code}>
                <button
                  type="button"
                  data-testid={GUEST_TEST_IDS.languageOption}
                  data-language={language.code}
                  aria-pressed={selected}
                  disabled={busy}
                  onClick={() => void pick(language.code)}
                  className={`flex min-h-12 w-full items-center gap-3 rounded-xl border px-3 py-2 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--sw-accent-glow) ${selected ? 'border-(--sw-accent-glow) bg-white/10' : 'border-(--sw-night-line) bg-white/5'}`}
                >
                  {/* The coverage goes under the names where large text leaves no room beside them. */}
                  <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3">
                    <span className="flex-1">
                      <span className="block text-base font-semibold">{language.name}</span>
                      <span className="block text-xs text-(--sw-night-muted)">
                        {languageName(language.code, ui)}
                      </span>
                    </span>
                    <span className="text-xs text-(--sw-night-2)">{coverage(language)}</span>
                  </span>
                  <span aria-hidden className="w-4 shrink-0 font-bold text-(--sw-accent-glow)">
                    {selected ? '✓' : ''}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
        <p className="shrink-0 text-xs text-(--sw-night-muted)">
          {t('Only your phone changes. The big screen stays in {language}.', { language: primary })}
        </p>
        {failed && (
          <p
            data-testid={GUEST_TEST_IDS.languageError}
            role="alert"
            className="text-sm text-[#fdba74]"
          >
            {t("Couldn't switch language. Try again.")}
          </p>
        )}
      </section>
    </>
  );
}
