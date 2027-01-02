import { useCallback, useEffect, useRef } from 'react';
import { whoDid } from '../pages/deck/activityWords';
import { HandOnFocus } from './HandOnFocus';
import { DECK_FILES_TEST_IDS as IDS } from './testIds';
import type { DeckFileVersion } from './types';

// Why taking a version into use failed.
export type VersionFailure = { message: string; version?: number };

type FileVersionsProps = {
  // Newest first.
  versions: DeckFileVersion[];
  contentUrl(number: number): string;
  use(number: number): void;
  failure: VersionFailure | null;
};

// Every version is kept. The one in use can be downloaded; another is taken back into use first.
export function FileVersions({ versions, contentUrl, use, failure }: FileVersionsProps) {
  return (
    <section aria-labelledby="deck-file-versions-title" className="grid grid-cols-1 gap-2">
      <h5 id="deck-file-versions-title" className="font-semibold">
        Versions
      </h5>
      <ul data-testid={IDS.versions} className="divide-y divide-edge">
        {versions.map((version) => (
          <VersionRow
            key={version.number}
            version={version}
            url={contentUrl(version.number)}
            use={() => use(version.number)}
            failed={failure?.version === version.number ? failure : null}
          />
        ))}
      </ul>
    </section>
  );
}

type VersionRowProps = {
  version: DeckFileVersion;
  url: string;
  use(): void;
  failed: VersionFailure | null;
};

function VersionRow({ version, url, use, failed }: VersionRowProps) {
  const row = useRef<HTMLLIElement>(null);
  const message = useRef<HTMLParagraphElement>(null);
  // Download or Use this one goes when the version in use changes, by someone else too.
  const keep = useCallback(() => row.current?.focus(), []);
  // The last row's message would be under the window's edge.
  useEffect(() => message.current?.scrollIntoView({ block: 'nearest' }), [failed]);
  return (
    <li
      ref={row}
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
        <HandOnFocus key="download" back={keep}>
          <a
            href={url}
            download
            data-testid={IDS.versionDownload}
            aria-label={`Download version ${version.number}`}
            className="btn-ghost"
          >
            Download
          </a>
        </HandOnFocus>
      ) : (
        <HandOnFocus key="use" back={keep}>
          <button
            type="button"
            data-testid={IDS.versionUse}
            aria-label={`Use this one, version ${version.number}`}
            className="btn-ghost"
            onClick={() => {
              row.current!.focus();
              use();
            }}
          >
            Use this one
          </button>
        </HandOnFocus>
      )}
      {failed !== null && (
        <p ref={message} role="alert" data-testid={IDS.error} className="w-full text-bad">
          {failed.message}
        </p>
      )}
    </li>
  );
}
