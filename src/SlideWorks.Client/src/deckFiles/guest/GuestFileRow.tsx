import { useRef, useState } from 'react';
import { useGuestLanguageCode } from '../../guest/language/GuestLanguageContext';
import { useT } from '../../i18n/useT';
import { fileContentPath, getFile } from './getFile';
import { GUEST_FILE_TEST_IDS } from './testIds';
import { getFileErrorText, getFileLabel, getLabel } from './texts';

// A file as a guest is given it (C10, C11). `size` is a label made on the server.
export type GuestFile = { id: string; name: string; kind: string; size: string };

export type GuestFileRowProps = { file: GuestFile; code: string };

// The scroll margin keeps a focused Get clear of what is pinned at the foot of the talk's page (--sw-covered).
const GET =
  'scroll-mb-[calc(var(--sw-covered,0px)+0.25rem)] ml-auto flex min-h-11 min-w-11 items-center justify-center rounded-[9px] bg-white px-3 font-[650] text-[#111827] no-underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--sw-accent-glow) aria-disabled:opacity-60';

// One file with Get, on the dark guest page: the talk's Files tab and card, and the list after the talk. In the app
// (window.slideWorksApp) Get asks for a link and goes to it; in a browser it is a plain link. Where the words or the
// text size leave the name too little room, Get goes onto a line of its own.
export function GuestFileRow({ file, code }: GuestFileRowProps) {
  const t = useT();
  const language = useGuestLanguageCode();
  const inApp = 'slideWorksApp' in window;
  const asking = useRef(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<{ cause: unknown } | null>(null);

  const ask = async () => {
    if (asking.current) return;
    asking.current = true;
    setBusy(true);
    setFailure(null);
    try {
      window.location.assign(await getFile(code, file.id, language));
    } catch (cause) {
      setFailure({ cause });
    } finally {
      asking.current = false;
      setBusy(false);
    }
  };

  return (
    <div data-testid={GUEST_FILE_TEST_IDS.row} className="flex flex-col gap-1.5 text-left">
      <div className="flex flex-wrap items-center gap-x-[9px] gap-y-1.5">
        <span
          aria-hidden
          data-testid={GUEST_FILE_TEST_IDS.kind}
          className="grid h-[34px] min-w-[34px] place-items-center rounded-[8px] bg-(--sw-accent-glow) px-1 text-[10px] leading-none font-bold text-[#0b1020]"
        >
          {file.kind}
        </span>
        <span className="min-w-0 flex-1 basis-28">
          <b
            data-testid={GUEST_FILE_TEST_IDS.name}
            className="block text-sm font-semibold wrap-anywhere"
          >
            {file.name}
          </b>
          <span
            data-testid={GUEST_FILE_TEST_IDS.size}
            className="block text-xs text-(--sw-night-2)"
          >
            {file.size}
          </span>
        </span>
        {inApp ? (
          <button
            type="button"
            data-testid={GUEST_FILE_TEST_IDS.get}
            aria-label={getFileLabel(t, file.name)}
            aria-disabled={busy}
            aria-busy={busy}
            onClick={() => void ask()}
            className={GET}
          >
            {getLabel(t)}
          </button>
        ) : (
          <a
            data-testid={GUEST_FILE_TEST_IDS.get}
            href={fileContentPath(code, file.id, language)}
            download
            aria-label={getFileLabel(t, file.name)}
            className={GET}
          >
            {getLabel(t)}
          </a>
        )}
      </div>
      {failure && (
        <p role="alert" data-testid={GUEST_FILE_TEST_IDS.error} className="text-sm text-[#fca5a5]">
          {getFileErrorText(failure.cause, t)}
        </p>
      )}
    </div>
  );
}
