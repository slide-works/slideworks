import { useId, useRef, useState } from 'react';
import { redirectToPending, redirectToSignIn } from '../../api/client';
import { csvPath } from './api';
import { RESULTS_TEST_IDS as IDS } from './testIds';
import type { TalkSummary } from './types';

const COULD_NOT_DOWNLOAD = "Couldn't download the answers. Try again.";

// The name in `attachment; filename=…; filename*=UTF-8''…`. The server always sends `filename*`, which wins.
function nameOf(disposition: string) {
  const encoded = /filename\*=UTF-8''([^;]+)/i.exec(disposition);
  if (encoded) return decodeURIComponent(encoded[1]);
  const plain = /filename=(?:"([^"]*)"|([^;]+))/i.exec(disposition);
  return plain?.[1] ?? plain?.[2] ?? '';
}

// A refusal's own words. A 401 or an account waiting for approval sends the person away, as every API call does.
async function refusalOf(response: Response) {
  if (response.status === 401) redirectToSignIn(window.location);
  const body = (await response.json().catch(() => null)) as {
    error?: string;
    message?: string;
  } | null;
  if (response.status === 403 && body?.error === 'pending_approval')
    redirectToPending(window.location);
  return body?.message ?? body?.error ?? COULD_NOT_DOWNLOAD;
}

// The file is fetched, not linked to, so that a refusal can be shown.
async function download(path: string) {
  const response = await fetch(path, { credentials: 'same-origin' });
  if (!response.ok) return refusalOf(response);
  const url = URL.createObjectURL(await response.blob());
  const link = document.createElement('a');
  link.href = url;
  link.download = nameOf(response.headers.get('content-disposition') ?? '');
  document.body.appendChild(link);
  link.click();
  link.remove();
  // Firefox and Safari can cancel the download if the URL is revoked in the same tick as the click.
  setTimeout(() => URL.revokeObjectURL(url), 0);
  return null;
}

export function CsvButton({
  deckId,
  talk,
}: {
  deckId: string;
  talk: Pick<TalkSummary, 'id' | 'live'>;
}) {
  const reasonId = useId();
  // The talks whose file is on its way: the ref stops a second press, the state says so on the page.
  const busy = useRef(new Set<string>());
  const [making, setMaking] = useState<ReadonlySet<string>>(new Set<string>());
  const [failed, setFailed] = useState<{ talkId: string; message: string } | null>(null);

  const press = async () => {
    if (talk.live || busy.current.has(talk.id)) return;
    busy.current.add(talk.id);
    setMaking(new Set(busy.current));
    setFailed(null);
    const message = await download(csvPath(deckId, talk.id)).catch(() => COULD_NOT_DOWNLOAD);
    busy.current.delete(talk.id);
    setMaking(new Set(busy.current));
    if (message !== null) setFailed({ talkId: talk.id, message });
  };

  const onItsWay = making.has(talk.id);

  return (
    <div className="grid min-w-0 justify-items-start gap-1 sm:justify-items-end">
      {/* aria-disabled, not disabled: it keeps the focus, and the reason can be reached. */}
      <button
        type="button"
        data-testid={IDS.csv}
        className="btn-ghost"
        aria-disabled={talk.live || onItsWay || undefined}
        aria-describedby={talk.live ? reasonId : undefined}
        onClick={() => void press()}
      >
        Download CSV
      </button>
      {/* There before its words, so that a screen reader hears them arrive. */}
      <p role="status" className={onItsWay ? 'text-meta text-ink-muted' : 'sr-only'}>
        {onItsWay ? 'Making the CSV…' : ''}
      </p>
      {talk.live && (
        <p id={reasonId} data-testid={IDS.csvReason} className="text-meta text-ink-muted">
          Ready when the talk ends
        </p>
      )}
      {failed?.talkId === talk.id && !talk.live && (
        <p
          role="alert"
          data-testid={IDS.csvFailed}
          className="max-w-xs text-meta font-semibold wrap-anywhere text-bad sm:text-right"
        >
          {failed.message}
        </p>
      )}
    </div>
  );
}
