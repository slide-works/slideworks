import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { useT } from '../../i18n/useT';
import type { GuestFilesView } from '../types';
import { GuestFileRow } from './GuestFileRow';
import { GUEST_FILE_TEST_IDS } from './testIds';
import { downloadUntil, filesLabel, filesLoadFailed, tryAgain } from './texts';

// What it holds can go while it has the focus: the talk starts, or Try again works. The focus then goes to the files if
// they show, else the screen's heading, else the page's own surface, and never drops to nothing.
function KeepsFocus({ children }: { children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const node = box.current!;
    // Runs while what is leaving is still in the page.
    return () => {
      if (!node.contains(document.activeElement)) return;
      const shell = node.closest<HTMLElement>('[data-guest-shell]')!;
      queueMicrotask(() => {
        if (!shell.isConnected || document.activeElement !== document.body) return;
        const target =
          shell.querySelector<HTMLElement>(`[data-testid="${GUEST_FILE_TEST_IDS.list}"]`) ??
          shell.querySelector<HTMLElement>('h1[tabindex]') ??
          shell;
        if (target === shell) shell.tabIndex = -1;
        target.focus({ preventScroll: true });
      });
    };
  }, []);
  return (
    <div ref={box} className="w-full min-w-0">
      {children}
    </div>
  );
}

// The files on the Thanks for joining page, with the last day they can be downloaded under them.
export function FilesAfterList({ code, files, until }: GuestFilesView & { code: string }) {
  const t = useT();
  return (
    <KeepsFocus>
      <div
        role="group"
        aria-label={filesLabel(t)}
        tabIndex={-1}
        data-testid={GUEST_FILE_TEST_IDS.list}
        className="flex flex-col gap-[9px] rounded-xl bg-white/10 p-3 text-left outline-none"
      >
        {files.map((file) => (
          <GuestFileRow key={file.id} file={file} code={code} />
        ))}
        {until && <p className="text-xs text-(--sw-night-2)">{downloadUntil(t, until)}</p>}
      </div>
    </KeepsFocus>
  );
}

// A failed read, under the screen. The status line is there before it has anything to say, so that it is read out, and
// empties while Try again is out, so that a second failure is read out too.
export function FilesAfterStatus({
  failed,
  retrying,
  onRetry,
}: {
  failed: boolean;
  retrying: boolean;
  onRetry: () => void;
}) {
  const t = useT();
  return (
    <div className={`flex flex-col items-center text-center ${failed ? 'gap-2 px-5 py-3' : ''}`}>
      <p role="status" className={`text-sm text-[#fca5a5] ${failed ? 'min-h-5' : ''}`}>
        {failed && !retrying ? filesLoadFailed(t) : ''}
      </p>
      {failed && (
        <KeepsFocus>
          <button
            type="button"
            data-testid={GUEST_FILE_TEST_IDS.retry}
            aria-disabled={retrying}
            aria-busy={retrying}
            onClick={onRetry}
            className="min-h-12 w-full rounded-xl bg-white/10 px-4 text-base font-bold text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--sw-accent-glow) aria-disabled:opacity-60"
          >
            {tryAgain(t)}
          </button>
        </KeepsFocus>
      )}
    </div>
  );
}
