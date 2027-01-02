import { whoDid } from '../pages/deck/activityWords';
import { DECK_FILES_TEST_IDS as IDS } from './testIds';
import type { DeckFileVersion } from './types';

type FileVersionsProps = {
  // Newest first.
  versions: DeckFileVersion[];
  contentUrl(number: number): string;
  use(number: number): void;
};

// Every version is kept. The one in use can be downloaded; another is taken back into use first.
export function FileVersions({ versions, contentUrl, use }: FileVersionsProps) {
  return (
    <section aria-labelledby="deck-file-versions-title" className="grid grid-cols-1 gap-2">
      <h5 id="deck-file-versions-title" className="font-semibold">
        Versions
      </h5>
      <ul data-testid={IDS.versions} className="divide-y divide-edge">
        {versions.map((version) => (
          <li
            key={version.number}
            data-testid={IDS.version}
            // Takes the focus when its button goes.
            tabIndex={-1}
            // The second click of a double click: by then another control may be where the first one was.
            onClickCapture={(event) => {
              if (event.detail < 2) return;
              event.preventDefault();
              event.stopPropagation();
            }}
            className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2"
          >
            <div className="min-w-0 flex-[1_1_10rem] wrap-anywhere">
              <b className="font-semibold">Version {version.number}</b>
              {version.inUse && <span data-testid={IDS.versionInUse}>, in use</span>}
              <span className="block text-xs text-ink-muted">
                {whoDid(version)} · {version.atLabel}
              </span>
            </div>
            <span className="text-xs text-ink-muted">{version.size}</span>
            {version.inUse ? (
              <a
                href={contentUrl(version.number)}
                download
                data-testid={IDS.versionDownload}
                aria-label={`Download version ${version.number}`}
                className="btn-ghost"
              >
                Download
              </a>
            ) : (
              <button
                type="button"
                data-testid={IDS.versionUse}
                aria-label={`Use this one, version ${version.number}`}
                className="btn-ghost"
                onClick={(event) => {
                  event.currentTarget.closest('li')!.focus();
                  use(version.number);
                }}
              >
                Use this one
              </button>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
