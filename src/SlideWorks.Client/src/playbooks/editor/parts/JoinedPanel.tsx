import { useEffect, useState } from 'react';
import { getJoinedPrompt, playbookFailure } from '../../api';
import type { PlaybookJoinedView } from '../../types';
import { PARTS_TEST_IDS } from './testIds';

export type JoinedPanelProps = {
  playbookId: string;
  // Changes when the playbook is saved (or reloaded), so the panel reads the joined text again.
  saved: unknown;
  // True while the draft's parts or own text differ from the saved playbook (D18).
  stale: boolean;
};

type Load =
  | { kind: 'loading' }
  | { kind: 'loaded'; joined: PlaybookJoinedView }
  | { kind: 'failed'; message: string };

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

// "What the agent reads": the saved playbook's joined text, read only, as GET /joined answers it. The client never joins.
export function JoinedPanel({ playbookId, saved, stale }: JoinedPanelProps) {
  const [load, setLoad] = useState<Load>({ kind: 'loading' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let current = true;
    getJoinedPrompt(playbookId).then(
      (joined) => {
        if (current) setLoad({ kind: 'loaded', joined });
      },
      (error: unknown) => {
        if (current) setLoad({ kind: 'failed', message: playbookFailure(error).message });
      },
    );
    return () => {
      current = false;
    };
  }, [playbookId, saved, attempt]);

  return (
    <section
      data-testid={PARTS_TEST_IDS.joined}
      aria-label="What the agent reads"
      className="grid gap-2"
    >
      {stale && (
        <p data-testid={PARTS_TEST_IDS.joinedStale} className="text-meta text-ink-muted">
          Save to see your changes here.
        </p>
      )}
      {load.kind === 'loading' && <p className="text-meta text-ink-muted">Loading…</p>}
      {load.kind === 'failed' && (
        <div className="grid gap-1">
          <p role="alert" data-testid={PARTS_TEST_IDS.joinedError} className="text-meta text-bad">
            {load.message}
          </p>
          <button
            type="button"
            data-testid={PARTS_TEST_IDS.joinedRetry}
            className="btn-ghost justify-self-start"
            onClick={() => {
              setLoad({ kind: 'loading' });
              setAttempt((n) => n + 1);
            }}
          >
            Retry
          </button>
        </div>
      )}
      {load.kind === 'loaded' && (
        <>
          <details className="panel px-3 py-2">
            <summary className="cursor-pointer text-meta">
              <b className="text-ink">What the agent reads</b>{' '}
              <span className="text-ink-muted">
                the joined prompt, read only. <code>get_playbook</code> puts it under &quot;##
                Prompt&quot;
              </span>
            </summary>
            {/* The length is the meter's, above: only one is shown. */}
            <p data-testid={PARTS_TEST_IDS.joinedCounts} className="my-1 text-meta text-ink-muted">
              {plural(load.joined.parts, 'part', 'parts')}
              {load.joined.missing > 0 && `, ${load.joined.missing} missing`}
            </p>
            <pre
              data-testid={PARTS_TEST_IDS.joinedText}
              className="field max-h-96 overflow-auto font-mono text-meta wrap-anywhere whitespace-pre-wrap"
            >
              {load.joined.text}
            </pre>
          </details>
        </>
      )}
    </section>
  );
}
