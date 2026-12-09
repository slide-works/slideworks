import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { ApiError } from '../api/client';
import type { SharingLevel } from '../api/types';
import { EmailChips } from '../components/sharing/EmailChips';
import { LevelOption } from '../components/sharing/LevelOption';
import { ModalDialog } from '../components/sharing/ModalDialog';
import { useCopyText } from '../components/useCopyText';
import { templatesApi } from '../templates/api';
import { getPlaybookSharing, setPlaybookSharing } from './api';
import { TemplateWarning } from './sharing/TemplateWarning';
import { PLAYBOOKS_TEST_IDS } from './testIds';
import type { PlaybookSharingUpdate, PlaybookSharingView } from './types';

export type PlaybookShareDialogProps = {
  playbookId: string;
  open: boolean;
  // `changed` is the sharing the person saved, or null when nothing changed; the editor replaces its `sharing` with it.
  onClose(changed: PlaybookSharingView | null): void;
};

const LEVELS: { level: SharingLevel; title: string; hint: string }[] = [
  { level: 'private', title: 'Private', hint: 'Only you can run it.' },
  { level: 'named', title: 'Named people', hint: 'People you list by email can run it.' },
  {
    level: 'link',
    title: 'Anyone with the link',
    hint: 'Anyone signed in who opens the link can add it to their playbooks.',
  },
];

const CHANGE_FAILED = 'Could not change sharing. Try again.';
const COPY_FAILED = 'Could not copy. Select the link and copy it.';
const NOTE =
  'People you share with can run it and copy it, not edit it. There are no versions: what you save is what their next run uses.';

type Load = { kind: 'loading' } | { kind: 'loaded' } | { kind: 'failed' };

// Who can run a playbook: private, people you name, or anyone signed in with the link. Every change saves at once; a
// change of level alone sends no viewer list, so the server keeps it.
export function PlaybookShareDialog({ playbookId, open, onClose }: PlaybookShareDialogProps) {
  const titleId = useId();
  const noteId = useId();
  const [load, setLoad] = useState<Load>({ kind: 'loading' });
  const [attempt, setAttempt] = useState(0);
  // The server's last answer, and what the dialog shows, which runs ahead of it while a change is on its way.
  const [server, setServer] = useState<PlaybookSharingView | null>(null);
  const [shown, setShown] = useState<{ level: SharingLevel; viewers: string[] }>({
    level: 'private',
    viewers: [],
  });
  const [opened, setOpened] = useState<SharingLevel | null>(null);
  const [pending, setPending] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [warningLeft, setWarningLeft] = useState(false);
  const [sharingTemplate, setSharingTemplate] = useState(false);
  const last = useRef<PlaybookSharingView | null>(null);
  const changed = useRef(false);
  const queue = useRef<Promise<boolean>>(Promise.resolve(true));
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const adopt = useCallback((view: PlaybookSharingView) => {
    last.current = view;
    setServer(view);
    setShown({ level: view.level, viewers: view.viewers });
  }, []);

  useEffect(() => {
    if (!open) return;
    let active = true;
    getPlaybookSharing(playbookId).then(
      (view) => {
        if (!active) return;
        adopt(view);
        setOpened(view.level);
        setLoad({ kind: 'loaded' });
      },
      () => active && setLoad({ kind: 'failed' }),
    );
    return () => {
      active = false;
    };
  }, [open, playbookId, attempt, adopt]);

  const save = useCallback(
    (update: PlaybookSharingUpdate, next: { level: SharingLevel; viewers: string[] }) => {
      setShown(next);
      setError(null);
      setWarningLeft(false);
      const run = async () => {
        try {
          const saved = await setPlaybookSharing(playbookId, update);
          changed.current = true;
          if (mounted.current) adopt(saved);
          return true;
        } catch (failure) {
          if (mounted.current) {
            if (last.current)
              setShown({ level: last.current.level, viewers: last.current.viewers });
            setError(failureMessage(failure));
          }
          return false;
        }
      };
      queue.current = queue.current.then(run);
    },
    [playbookId, adopt],
  );

  const shareTemplate = async () => {
    const warning = last.current?.templateWarning;
    if (!warning || sharingTemplate) return;
    setSharingTemplate(true);
    setError(null);
    try {
      const current = await templatesApi.sharing(warning.templateId);
      const viewers = [...current.viewers];
      for (const person of warning.people) if (!viewers.includes(person)) viewers.push(person);
      // A Link template stays at link and a Named one at named; a Private one becomes Named.
      const level: SharingLevel = current.level === 'private' ? 'named' : current.level;
      await templatesApi.setSharing(warning.templateId, { level, viewers });
      const fresh = await getPlaybookSharing(playbookId);
      changed.current = true;
      if (mounted.current) adopt(fresh);
    } catch (failure) {
      if (mounted.current) setError(failureMessage(failure));
    } finally {
      if (mounted.current) setSharingTemplate(false);
    }
  };

  const done = async () => {
    await queue.current;
    onClose(changed.current ? last.current : null);
  };

  if (!open) return null;

  const warning = server?.templateWarning ?? null;
  return (
    <ModalDialog
      labelledBy={titleId}
      describedBy={noteId}
      testId={PLAYBOOKS_TEST_IDS.shareDialog}
      onClose={() => void done()}
    >
      <header className="px-[18px] pt-4 pb-1.5">
        <h2 id={titleId} className="text-base font-semibold text-ink">
          Share playbook
        </h2>
      </header>

      {load.kind === 'loaded' ? (
        <>
          <fieldset className="grid gap-2 px-[18px] pt-2.5 pb-4">
            <legend className="sr-only">Who can run it</legend>
            {LEVELS.map((option) => (
              <LevelOption
                key={option.level}
                {...option}
                checked={shown.level === option.level}
                autoFocus={opened === option.level}
                onPick={(level) => {
                  if (level !== shown.level) save({ level }, { level, viewers: shown.viewers });
                }}
              >
                {option.level === 'named' && (
                  <EmailChips
                    emails={shown.viewers}
                    pending={pending}
                    error={null}
                    onPending={setPending}
                    onChange={(viewers) =>
                      save({ level: shown.level, viewers }, { ...shown, viewers })
                    }
                  />
                )}
              </LevelOption>
            ))}
            {error !== null && (
              <p role="alert" data-testid="playbook-share-error" className="text-meta text-bad">
                {error}
              </p>
            )}
          </fieldset>
          {shown.level === 'link' && server && <LinkRow link={server.link} />}
          {warning && !warningLeft && (
            <TemplateWarning
              warning={warning}
              busy={sharingTemplate}
              onShareTemplate={() => void shareTemplate()}
              onLeave={() => setWarningLeft(true)}
            />
          )}
        </>
      ) : (
        <div className="grid gap-3 px-[18px] pt-2.5 pb-4">
          {load.kind === 'failed' ? (
            <>
              <p
                role="alert"
                data-testid="playbook-share-load-error"
                className="text-meta text-bad"
              >
                Could not load sharing.
              </p>
              <button
                type="button"
                data-testid="playbook-share-retry"
                className="btn-ghost justify-self-start"
                onClick={() => {
                  setLoad({ kind: 'loading' });
                  setAttempt((count) => count + 1);
                }}
              >
                Retry
              </button>
            </>
          ) : (
            <p role="status" className="text-meta text-ink-muted">
              Loading…
            </p>
          )}
        </div>
      )}

      <footer className="flex items-center gap-3 border-t border-edge px-[18px] py-3">
        <p
          id={noteId}
          data-testid="playbook-share-note"
          className="flex-1 text-[12.5px] text-ink-muted"
        >
          {NOTE}
        </p>
        <button
          type="button"
          data-testid="playbook-share-done"
          className="btn-primary py-1.5"
          onClick={() => void done()}
        >
          Done
        </button>
      </footer>
    </ModalDialog>
  );
}

function failureMessage(failure: unknown): string {
  return failure instanceof ApiError && failure.detail ? failure.detail : CHANGE_FAILED;
}

function LinkRow({ link }: { link: string }) {
  const linkRef = useRef<HTMLElement>(null);
  const copy = useCopyText(linkRef);
  return (
    <div className="border-t border-edge bg-panel-2 px-[18px] py-2.5">
      <div className="flex items-center gap-2">
        <code
          ref={linkRef}
          data-testid="sharing-link"
          className="min-w-0 flex-1 truncate font-mono text-[12.5px] text-ink select-all"
        >
          {link}
        </code>
        <button
          type="button"
          data-testid="sharing-copy-link"
          className="btn-ghost bg-panel text-ink"
          onClick={() => copy.copy(link)}
        >
          {copy.state === 'copied' ? 'Copied' : 'Copy link'}
        </button>
      </div>
      <p role="status" className="text-meta text-ink-muted empty:hidden">
        {copy.state === 'copied' ? 'Copied' : copy.state === 'failed' ? COPY_FAILED : ''}
      </p>
    </div>
  );
}
