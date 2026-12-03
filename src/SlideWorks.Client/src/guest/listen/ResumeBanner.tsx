import type { ReactNode } from 'react';
import { LISTEN_TEST_IDS as IDS } from './testIds';
import { useListen } from './useListen';

// The banner over the top of the slide, out of the layout so it never pushes the page down after the screen locked and stopped the speech (D12, its containing block is the slide's wrapper in GuestFollowing): what happened, and Resume.
export function ResumeBanner(): ReactNode {
  const { status, resume } = useListen();
  if (status !== 'resumable') return null;
  return (
    <div
      data-testid={IDS.resumeBanner}
      role="status"
      className="absolute inset-x-2 top-2 z-20 flex items-center gap-3 rounded-xl bg-violet-950 px-3 py-2.5 text-sm text-(--sw-night-ink) shadow-lg ring-1 ring-violet-400/40"
    >
      <span>Listening stopped when your screen locked.</span>
      <button
        type="button"
        data-testid={IDS.resume}
        onClick={resume}
        className="ml-auto rounded-full bg-white/10 px-3 py-1 text-xs font-semibold text-violet-200"
      >
        Resume
      </button>
    </div>
  );
}
