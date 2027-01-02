import { useRef, useState, type ReactNode } from 'react';
import { useT } from '../i18n/useT';
import { PrivacySheet } from './PrivacySheet';
import { GUEST_TEST_IDS } from './testIds';

// The night surface every guest screen sits on, with the "Guest · no account" footer and the privacy sheet it opens.
// The footer is left out in landscape, where the slide takes the whole screen. fill pins the shell to the screen's height
// in landscape so the slide can be sized from it.
// Phone browsers and the app WebView draw the page under the status bar, so the header chips (language, Live) sit
// underneath the clock and battery and can't be tapped. Every deploy gets the same top pad, 4rem, which clears an
// iPhone 16 and the Android phones that do the same. A short landscape screen hides that bar and the slide fills
// the screen, so the pad is given back.
const TOP_PAD = 'pt-16 [@media(orientation:landscape)_and_(max-height:500px)]:pt-0';

export function GuestShell({
  fill = false,
  files = false,
  children,
}: {
  fill?: boolean;
  // The talk has files for this phone, which the privacy sheet then says something about.
  files?: boolean;
  children: ReactNode;
}) {
  const t = useT();
  const [privacyOpen, setPrivacyOpen] = useState(false);
  const privacyButton = useRef<HTMLButtonElement>(null);

  const closePrivacy = () => {
    setPrivacyOpen(false);
    privacyButton.current?.focus();
  };

  return (
    <div
      data-guest-shell
      className={`flex min-h-dvh flex-col outline-none [background:var(--sw-night-surface)] text-(--sw-night-ink) ${TOP_PAD} ${fill ? '[@media(orientation:landscape)_and_(max-height:500px)]:h-dvh [@media(orientation:landscape)_and_(max-height:500px)]:min-h-0' : ''}`}
    >
      {children}
      <footer className="flex items-center justify-between px-5 text-xs text-(--sw-night-muted) [@media(orientation:landscape)_and_(max-height:500px)]:hidden">
        <span>{t('Guest · no account')}</span>
        <button
          ref={privacyButton}
          type="button"
          aria-label={t('Privacy: what this page keeps about you as a guest')}
          data-testid={GUEST_TEST_IDS.privacyOpen}
          onClick={() => setPrivacyOpen(true)}
          className="min-h-12 px-2 font-semibold text-(--sw-accent-glow) focus-visible:outline-2 focus-visible:outline-(--sw-accent-glow)"
        >
          {t('Privacy')}
        </button>
      </footer>
      {privacyOpen && <PrivacySheet files={files} onClose={closePrivacy} />}
    </div>
  );
}
