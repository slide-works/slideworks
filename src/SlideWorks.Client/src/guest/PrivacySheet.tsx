import { useEffect, useRef, type KeyboardEvent, type ReactNode } from 'react';
import { SIDE_SHEET_WIDTH } from '@slideworks/core/layout/foldLayout';
import { filesPrivacyNote } from '../deckFiles/guest/texts';
import { useT } from '../i18n/useT';
import { useGuestLayout } from './layout/useGuestLayout';
import { SheetHandle } from './SheetHandle';
import { GUEST_TEST_IDS } from './testIds';

const icon = (path: ReactNode) => (
  <svg
    aria-hidden
    viewBox="0 0 24 24"
    className="mt-0.5 size-5 shrink-0 text-(--sw-accent-glow)"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
  >
    {path}
  </svg>
);

// Opens from "Guest · Privacy" in the footer: plain lines, no legal text. A bottom sheet on a phone, and on an
// unfolded screen or a tablet a side sheet over the right pane, as the language sheet is. Focus goes to "Got it" on open; the page
// that opened it puts focus back on the footer button when onClose runs.
export function PrivacySheet({ files = false, onClose }: { files?: boolean; onClose: () => void }) {
  const t = useT();
  const close = useRef<HTMLButtonElement>(null);
  const { sideSheets } = useGuestLayout();
  const lines: { text: string; icon: ReactNode }[] = [
    {
      text: t('No account. We keep a random ID in this browser so you count once.'),
      icon: icon(
        <>
          <circle cx="12" cy="8" r="4" />
          <path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6" />
        </>,
      ),
    },
    {
      text: t('In a quiz, the room sees the name you pick and your points.'),
      icon: icon(
        <path d="M7 4h10v5a5 5 0 0 1-10 0zM7 6H4v1a3 3 0 0 0 3 3M17 6h3v1a3 3 0 0 1-3 3M12 14v4M8 20h8" />,
      ),
    },
    {
      text: t('In a quiz, the presenter can see what you answered.'),
      icon: icon(
        <>
          <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7z" />
          <circle cx="12" cy="12" r="3" />
        </>,
      ),
    },
    {
      text: t('Your quiz name and answers are kept with this session.'),
      icon: icon(<path d="M6 3h12v18l-6-4-6 4z" />),
    },
    {
      text: t('Outside a quiz, the presenter sees totals, not who answered what.'),
      icon: icon(<path d="M4 20V10M10 20V4M16 20v-8M22 20H2" />),
    },
    ...(files
      ? [{ text: filesPrivacyNote(t), icon: icon(<path d="M6 3h8l4 4v14H6zM14 3v4h4" />) }]
      : []),
    {
      text: t('No ads, no trackers, no third-party scripts.'),
      icon: icon(<path d="M12 3l8 3v6c0 4.5-3.4 8-8 9-4.6-1-8-4.5-8-9V6z" />),
    },
  ];
  useEffect(() => close.current?.focus(), []);

  // The only control is the close button, so Tab keeps focus on it.
  const keys = (event: KeyboardEvent) => {
    if (event.key === 'Escape') onClose();
    if (event.key === 'Tab') {
      event.preventDefault();
      close.current?.focus();
    }
  };

  return (
    <>
      <div aria-hidden onClick={onClose} className="fixed inset-0 z-30 bg-black/50" />
      <section
        data-testid={GUEST_TEST_IDS.privacySheet}
        role="dialog"
        aria-modal="true"
        aria-labelledby="guest-privacy-heading"
        onKeyDown={keys}
        className={`fixed z-40 flex flex-col gap-3 overflow-y-auto border border-(--sw-night-line) bg-[#161d33] px-5 pb-5 text-white ${sideSheets ? 'inset-y-0 right-0 rounded-l-3xl pt-4' : 'inset-x-0 bottom-0 mx-auto max-h-[80dvh] max-w-md rounded-t-3xl pt-2'}`}
        style={sideSheets ? { width: SIDE_SHEET_WIDTH } : undefined}
      >
        {!sideSheets && <SheetHandle />}
        <h2 id="guest-privacy-heading" className="font-head text-lg font-bold">
          {t("You're a guest")}
        </h2>
        <ul className="m-0 flex list-none flex-col gap-3.5 p-0">
          {lines.map((line) => (
            <li key={line.text} className="flex gap-3 text-sm text-(--sw-night-2)">
              {line.icon}
              <span>{line.text}</span>
            </li>
          ))}
        </ul>
        <button
          ref={close}
          type="button"
          data-testid={GUEST_TEST_IDS.privacyClose}
          aria-label={t('Got it, close the privacy sheet')}
          onClick={onClose}
          className="mt-1 min-h-12 rounded-xl bg-(--sw-accent) px-4 text-base font-bold text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--sw-accent-glow)"
        >
          {t('Got it')}
        </button>
      </section>
    </>
  );
}
