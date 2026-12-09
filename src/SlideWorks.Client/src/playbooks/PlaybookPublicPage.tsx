import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ApiError } from '../api/client';
import { getPlaybookPublic, usePlaybook as addToMine } from './api';
import { PLAYBOOKS_TEST_IDS } from './testIds';
import type { PlaybookPublicView } from './types';

const USE_FAILED = 'Could not add this playbook. Try again.';

type Load =
  | { kind: 'loading' }
  | { kind: 'loaded'; view: PlaybookPublicView }
  | { kind: 'notFound' }
  | { kind: 'failed' };

// /pb/:id, where a playbook's share link leads: for a signed-in person, inside the shell (D26). The server answers the
// same 404 for a private playbook and a wrong link. Every string of the playbook is drawn as text.
export function PlaybookPublicPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const headingRef = useRef<HTMLHeadingElement>(null);
  const addRef = useRef<HTMLButtonElement>(null);
  const adding = useRef(false);
  const [load, setLoad] = useState<Load>({ kind: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const [showPrompt, setShowPrompt] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    getPlaybookPublic(id).then(
      (view) => active && setLoad({ kind: 'loaded', view }),
      (failure: unknown) =>
        active &&
        setLoad({
          kind: failure instanceof ApiError && failure.status === 404 ? 'notFound' : 'failed',
        }),
    );
    return () => {
      active = false;
    };
  }, [id, attempt]);

  useEffect(() => {
    if (load.kind !== 'loading') headingRef.current?.focus();
  }, [load.kind]);

  const add = async () => {
    if (adding.current) return;
    adding.current = true;
    setError(null);
    try {
      await addToMine(id);
      void navigate(`/playbooks/${encodeURIComponent(id)}`);
    } catch (failure) {
      adding.current = false;
      setError(failure instanceof ApiError && failure.detail ? failure.detail : USE_FAILED);
      addRef.current?.focus();
    }
  };

  const shell = 'mx-auto grid max-w-3xl gap-4 px-4 py-10';
  if (load.kind === 'loading') {
    return (
      <main data-testid={PLAYBOOKS_TEST_IDS.publicPage} className={shell}>
        <p role="status" className="text-meta text-ink-muted">
          Loading…
        </p>
      </main>
    );
  }

  if (load.kind !== 'loaded') {
    const missing = load.kind === 'notFound';
    return (
      <main data-testid={PLAYBOOKS_TEST_IDS.publicPage} className={shell}>
        <h1
          ref={headingRef}
          tabIndex={-1}
          data-testid={PLAYBOOKS_TEST_IDS.publicMessage}
          className="text-lg font-bold tracking-tight text-ink outline-none"
        >
          {missing
            ? 'This playbook is private, or the link is wrong.'
            : 'Could not load this playbook.'}
        </h1>
        <div>
          {missing ? (
            <Link to="/playbooks" className="btn-ghost no-underline">
              Go to your playbooks
            </Link>
          ) : (
            <button
              type="button"
              data-testid={PLAYBOOKS_TEST_IDS.publicRetry}
              className="btn-ghost"
              onClick={() => {
                setLoad({ kind: 'loading' });
                setAttempt((count) => count + 1);
              }}
            >
              Retry
            </button>
          )}
        </div>
      </main>
    );
  }

  const { view } = load;
  const required = view.inputs.filter((input) => input.required).map((input) => input.name);
  const optional = view.inputs.filter((input) => !input.required).map((input) => input.name);
  return (
    <main data-testid={PLAYBOOKS_TEST_IDS.publicPage} className={shell}>
      <header className="grid gap-1">
        <h1
          ref={headingRef}
          tabIndex={-1}
          data-testid={PLAYBOOKS_TEST_IDS.publicName}
          className="text-lg font-bold tracking-tight text-ink outline-none"
        >
          {view.name}
        </h1>
        {view.owner !== '' && (
          <p data-testid={PLAYBOOKS_TEST_IDS.publicOwner} className="text-meta text-ink-muted">
            By {view.owner}
          </p>
        )}
        {view.purpose !== '' && (
          <p data-testid={PLAYBOOKS_TEST_IDS.publicPurpose} className="text-sm text-ink">
            {view.purpose}
          </p>
        )}
      </header>

      <dl className="grid gap-1 text-sm text-ink">
        {view.inputs.length > 0 && (
          <div className="flex gap-2" data-testid={PLAYBOOKS_TEST_IDS.publicInputs}>
            <dt className="text-ink-muted">Inputs</dt>
            <dd>
              {[
                required.length > 0 ? `${required.join(', ')} (required)` : '',
                optional.length > 0 ? `${optional.join(', ')} (optional)` : '',
              ]
                .filter((part) => part !== '')
                .join('; ')}
            </dd>
          </div>
        )}
        {view.templateName !== null && (
          <div className="flex gap-2" data-testid={PLAYBOOKS_TEST_IDS.publicTemplate}>
            <dt className="text-ink-muted">Template</dt>
            <dd>{view.templateName}</dd>
          </div>
        )}
      </dl>

      <div className="grid justify-items-start gap-2">
        <div className="flex gap-2">
          <button
            ref={addRef}
            type="button"
            data-testid={PLAYBOOKS_TEST_IDS.publicAdd}
            className="btn-primary"
            onClick={() => void add()}
          >
            Add to my playbooks
          </button>
          <button
            type="button"
            data-testid={PLAYBOOKS_TEST_IDS.publicViewPrompt}
            className="btn-ghost"
            aria-expanded={showPrompt}
            onClick={() => setShowPrompt((shown) => !shown)}
          >
            View the prompt
          </button>
        </div>
        {error !== null && (
          <p
            role="alert"
            data-testid={PLAYBOOKS_TEST_IDS.publicError}
            className="text-meta text-bad"
          >
            {error}
          </p>
        )}
      </div>

      {showPrompt && (
        <pre
          data-testid={PLAYBOOKS_TEST_IDS.publicPrompt}
          className="overflow-x-auto rounded-md border border-edge bg-panel-2 p-3 font-mono text-[12.5px] whitespace-pre-wrap text-ink"
        >
          {view.prompt}
        </pre>
      )}
    </main>
  );
}
