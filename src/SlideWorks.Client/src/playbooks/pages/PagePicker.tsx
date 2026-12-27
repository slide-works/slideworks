import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { ModalDialog } from '../../components/sharing/ModalDialog';
import { usePhone } from '../../platform/usePhone';
import { pinFoot } from '../sharing/pinFoot';
import { listPages, pageFailure } from './api';
import { filesText } from './files/fileWords';
import { FileViewDialog } from './files/FileViewDialog';
import { PAGE_FILES_TEST_IDS } from './files/testIds';
import { useFileOpening } from './files/useFileOpening';
import { PICKER_TEST_IDS } from './picker/testIds';
import { PAGE_GONE, usePageText } from './picker/usePageText';
import { PAGES_TEST_IDS } from './testIds';
import type { PageFileView, PageRowView, PageScope } from './types';
import { sharingText } from '../list/sharingText';
import { appendRows, PAGE_GROUPS } from './list/rows';
import { NONE_IN } from './list/emptyScope';
import { ScopeChips } from './list/ScopeChips';
import { VisibilityPill } from '../list/VisibilityPill';

export type PagePickerProps = {
  open: boolean;
  playbookName: string;
  // The ids of the pages already in the playbook.
  inPlaybook: string[];
  onPick(row: PageRowView): void;
  onClose(): void;
};

const SEARCH_DELAY_MS = 300;
const SCOPE_TEST_IDS: Record<PageScope, string> = {
  all: PICKER_TEST_IDS.tabAll,
  yours: PICKER_TEST_IDS.tabYours,
  public: PICKER_TEST_IDS.tabPublic,
};

// Picks a page to add to a playbook: search and scope on the left, the selected page's text on the right.
export function PagePicker({ open, ...rest }: PagePickerProps) {
  // Mounts fresh on every open, so search, scope and selection never carry over.
  return open ? <OpenPicker {...rest} /> : null;
}

type Listing =
  | { kind: 'loading' }
  | { kind: 'failed'; message: string }
  | {
      kind: 'loaded';
      rows: PageRowView[];
      next: string | null;
      more: boolean;
      failed: string | null;
    };

function OpenPicker({ playbookName, inPlaybook, onPick, onClose }: Omit<PagePickerProps, 'open'>) {
  const titleId = useId();
  // A phone has one scroll, the dialog's own, and reads a page under its row.
  const phone = usePhone();
  const [scope, setScope] = useState<PageScope>('all');
  const [typed, setTyped] = useState('');
  const [q, setQ] = useState('');
  const [attempt, setAttempt] = useState(0);
  const key = `${scope}|${q}|${attempt}`;
  const [answer, setAnswer] = useState<{ key: string; listing: Listing } | null>(null);
  const listing: Listing = answer?.key === key ? answer.listing : { kind: 'loading' };
  const [selected, setSelected] = useState<PageRowView | null>(null);
  const preview = usePageText(selected?.id ?? null);
  const opening = useFileOpening(preview.kind === 'loaded' ? preview.page.owner : null);
  // What was opened, or failed to, belongs to the page that was selected.
  const select = (row: PageRowView) => {
    opening.reset();
    setSelected(row);
  };

  // On a phone the last page's text goes away on the tap, from above the row just chosen: keep that row in view.
  const list = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (!phone || selected === null) return;
    const row = list.current?.querySelector('input:checked')?.closest('label');
    row?.scrollIntoView({ block: 'nearest' });
  }, [phone, selected]);

  useEffect(() => {
    const timer = setTimeout(() => setQ(typed.trim()), SEARCH_DELAY_MS);
    return () => clearTimeout(timer);
  }, [typed]);

  useEffect(() => {
    let current = true;
    listPages({ scope, q }).then(
      (view) => {
        if (current) {
          setAnswer({
            key,
            listing: {
              kind: 'loaded',
              rows: view.pages,
              next: view.nextCursor,
              more: false,
              failed: null,
            },
          });
        }
      },
      (error: unknown) => {
        if (current)
          setAnswer({ key, listing: { kind: 'failed', message: pageFailure(error).message } });
      },
    );
    return () => {
      current = false;
    };
  }, [scope, q, key]);

  const loadMore = () => {
    if (listing.kind !== 'loaded' || listing.next === null || listing.more) return;
    const { rows, next } = listing;
    setAnswer({ key, listing: { ...listing, more: true, failed: null } });
    listPages({ scope, q, cursor: next }).then(
      (view) =>
        setAnswer((now) =>
          now?.key === key
            ? {
                key,
                listing: {
                  kind: 'loaded',
                  rows: appendRows(rows, view.pages),
                  next: view.nextCursor,
                  more: false,
                  failed: null,
                },
              }
            : now,
        ),
      (error: unknown) =>
        setAnswer((now) =>
          now?.key === key && now.listing.kind === 'loaded'
            ? { key, listing: { ...now.listing, more: false, failed: pageFailure(error).message } }
            : now,
        ),
    );
  };

  // The reason a page can't be read comes after the tap, under the row: on a phone it can land below the screen.
  const unreadable = preview.kind === 'gone' || preview.kind === 'failed';
  const reason = useRef<HTMLParagraphElement>(null);
  const searchBar = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const text = reason.current;
    const bar = searchBar.current;
    const dialog = text?.closest('dialog');
    const foot = dialog?.querySelector('footer');
    if (!phone || !unreadable || !text || !bar || !dialog || !foot) return;
    // What shows between the pinned search box and foot. Text too tall for it starts at its first line.
    // scrollIntoView keeps a fixed room for the search box, which at large text leaves one line.
    const pinned = getComputedStyle(bar).position === 'sticky' ? bar.offsetHeight : 0;
    const top = dialog.getBoundingClientRect().top + pinned;
    const box = text.getBoundingClientRect();
    const under = box.bottom - foot.getBoundingClientRect().top;
    dialog.scrollTop += under > 0 ? Math.min(under, box.top - top) : Math.min(0, box.top - top);
  }, [phone, unreadable, selected]);

  // Add waits for the selected page's text: a page the person has not been able to read is not added.
  const readable = selected !== null && preview.kind === 'loaded';
  const add = () => {
    if (selected === null || !readable) return;
    onPick(selected);
    onClose();
  };

  const rows = listing.kind === 'loaded' ? listing.rows : [];

  const rowShown = rows.some((row) => row.id === selected?.id);
  const hint = (
    <p className="text-meta text-ink-muted">Select a page to read it before you add it.</p>
  );
  const details = (
    <div
      data-testid={PICKER_TEST_IDS.preview}
      className={`grid grid-cols-1 content-start gap-3 p-4 wrap-anywhere ${phone ? 'border-b border-edge' : ''}`}
    >
      {selected === null && hint}
      {selected !== null && (
        <>
          <div className="flex flex-wrap items-center gap-2 [&_.pill]:whitespace-normal">
            <h3 className="min-w-0 text-base font-bold text-ink">{selected.name}</h3>
            <VisibilityPill
              visibility={selected.visibility}
              label={sharingText(selected, selected.source === 'yours')}
              testId={PICKER_TEST_IDS.previewVisibility}
            />
          </div>
          {preview.kind === 'loading' && <p className="text-meta text-ink-muted">Loading…</p>}
          {(preview.kind === 'gone' || preview.kind === 'failed') && (
            <p
              ref={reason}
              data-testid={PICKER_TEST_IDS.previewError}
              role="alert"
              className="text-meta text-ink-muted"
            >
              {preview.kind === 'gone' ? PAGE_GONE : preview.message}
            </p>
          )}
          {preview.kind === 'loaded' && (
            <>
              <p className="text-meta text-ink-muted">
                {preview.page.owner === null ? 'Yours' : `By ${preview.page.owner}`} · revision{' '}
                {preview.page.revision} · {preview.page.text.length} characters
                {preview.page.files.length > 0 && ` · ${filesText(preview.page.files.length)}`}
              </p>
              <pre
                data-testid={PICKER_TEST_IDS.previewText}
                className={`whitespace-pre-wrap rounded-lg bg-slate-900 p-3 font-mono text-xs text-white ${phone ? '' : 'max-h-64 overflow-auto'}`}
              >
                {preview.page.text}
              </pre>
              {preview.page.owner !== null && (
                <p data-testid={PICKER_TEST_IDS.previewNote} className="text-meta text-ink-muted">
                  You&apos;ll get {preview.page.owner}&apos;s later edits on the next run. If it
                  goes private or is deleted, it shows as missing in your playbook.
                </p>
              )}
              {preview.page.files.length > 0 && (
                <Brings
                  files={preview.page.files}
                  error={opening.error}
                  onView={(file) => void opening.view(file)}
                  onDownload={(file) => void opening.download(file)}
                />
              )}
            </>
          )}
        </>
      )}
    </div>
  );

  const note = (
    <p className="text-meta text-ink-muted">It goes at the end. Move it in the list after.</p>
  );

  const picker = (
    <ModalDialog
      labelledBy={titleId}
      describedBy={titleId}
      testId={PAGES_TEST_IDS.picker}
      widthClassName="max-w-4xl"
      onClose={onClose}
    >
      <div>
        <h2
          id={titleId}
          className={`border-b border-edge p-4 text-base font-bold wrap-anywhere text-ink ${phone ? 'sideways:py-1.5' : ''}`}
        >
          Add a page to “{playbookName}”
        </h2>
        <div
          className={
            phone
              ? 'contents sideways:flex sideways:flex-wrap sideways:items-center sideways:gap-2 sideways:border-b sideways:border-edge sideways:px-3 sideways:py-1'
              : 'flex flex-wrap items-center gap-2 border-b border-edge p-3'
          }
        >
          {/* On a phone the search box alone stays at the top while the list scrolls under it. Sideways there is too
              little height for that: it shares a line with the filters and scrolls away with them. */}
          <div
            ref={searchBar}
            className={
              phone
                ? 'sticky top-0 z-10 border-b border-edge bg-panel p-3 [dialog:has(&)]:scroll-pt-20 sideways:static sideways:flex-1 sideways:basis-52 sideways:border-0 sideways:p-0 sideways:[dialog:has(&)]:scroll-pt-0'
                : 'contents'
            }
          >
            <input
              type="search"
              data-testid={PICKER_TEST_IDS.search}
              aria-label="Search pages"
              className={`field min-w-0 ${phone ? 'w-full' : 'flex-1 basis-52'}`}
              placeholder="Search by name, what it's for or owner"
              value={typed}
              onChange={(event) => setTyped(event.target.value)}
            />
          </div>
          <div
            className={
              phone ? 'border-b border-edge px-3 py-2 sideways:border-0 sideways:p-0' : 'contents'
            }
          >
            <ScopeChips scope={scope} testId={(s) => SCOPE_TEST_IDS[s]} onChange={setScope} />
          </div>
        </div>
        <div
          className={
            phone
              ? 'grid grid-cols-1'
              : 'grid min-h-80 grid-cols-1 content-start sm:grid-cols-2 sm:content-stretch'
          }
        >
          {/* A phone has no column beside the list to say this in. Sideways it goes under the list, to leave the height
              to the rows. */}
          {phone && selected === null && rows.length > 0 && (
            <div className="border-b border-edge px-3 py-2 sideways:order-last sideways:border-b-0">
              {hint}
            </div>
          )}
          <div
            ref={list}
            data-testid={PICKER_TEST_IDS.list}
            className={
              phone
                ? ''
                : 'max-h-64 overflow-y-auto border-b border-edge sm:max-h-96 sm:border-r sm:border-b-0'
            }
          >
            {listing.kind === 'loading' && <p className="p-4 text-meta text-ink-muted">Loading…</p>}
            {listing.kind === 'failed' && (
              <div
                data-testid={PICKER_TEST_IDS.loadError}
                role="alert"
                className="grid grid-cols-1 gap-2 p-4 wrap-anywhere"
              >
                <p className="text-meta text-ink">Couldn't load pages.</p>
                <p className="text-meta text-ink-muted">{listing.message}</p>
                <button
                  type="button"
                  data-testid={PICKER_TEST_IDS.retry}
                  className="btn-ghost justify-self-start"
                  onClick={() => setAttempt((n) => n + 1)}
                >
                  Retry
                </button>
              </div>
            )}
            {listing.kind === 'loaded' && rows.length === 0 && (
              <p data-testid={PICKER_TEST_IDS.empty} className="p-4 text-meta text-ink-muted">
                {q === '' ? NONE_IN[scope] : `No pages match “${q}”.`}
              </p>
            )}
            {PAGE_GROUPS.map(({ source, label }) => (
              <Group
                key={source}
                testId={PICKER_TEST_IDS.group(source)}
                title={label}
                rows={rows.filter((row) => row.source === source)}
                selectedId={selected?.id ?? null}
                inPlaybook={inPlaybook}
                onSelect={select}
                details={phone ? details : null}
              />
            ))}
            {listing.kind === 'loaded' && listing.next !== null && (
              <div className="grid gap-1 p-3">
                {listing.failed !== null && (
                  <p role="alert" className="text-meta text-ink-muted">
                    {listing.failed}
                  </p>
                )}
                <button
                  type="button"
                  data-testid={PICKER_TEST_IDS.loadMore}
                  className="btn-ghost"
                  disabled={listing.more}
                  onClick={loadMore}
                >
                  Load more
                </button>
              </div>
            )}
          </div>
          {!phone && details}
          {phone && selected !== null && !rowShown && details}
        </div>
        {phone && <div className="p-3">{note}</div>}
        <footer
          ref={pinFoot}
          className={`dialog-foot flex flex-wrap items-center justify-between gap-2 px-3 ${phone ? 'sideways:py-1' : ''}`}
        >
          <div className="min-w-0">
            {selected !== null && (
              <p
                className={`text-meta font-semibold wrap-anywhere text-ink ${phone ? 'line-clamp-1' : 'line-clamp-2'}`}
              >
                {selected.name}
              </p>
            )}
            {!phone && note}
          </div>
          <div className="ml-auto flex flex-wrap justify-end gap-2">
            <button
              type="button"
              data-testid={PICKER_TEST_IDS.cancel}
              className="btn-ghost"
              onClick={onClose}
            >
              Cancel
            </button>
            <button
              type="button"
              data-testid={PICKER_TEST_IDS.add}
              className="btn-primary"
              disabled={!readable}
              onClick={add}
            >
              Add page
            </button>
          </div>
        </footer>
      </div>
    </ModalDialog>
  );
  // The file's window is beside the picker, not inside it, so that closing it leaves the picker open.
  return (
    <>
      {picker}
      {opening.open !== null && preview.kind === 'loaded' && (
        <FileViewDialog
          key={opening.open.file.id}
          open={opening.open}
          pageName={preview.page.name}
          owner={preview.page.owner}
          onDownload={() => opening.open && void opening.download(opening.open.file)}
          onClose={opening.close}
        />
      )}
    </>
  );
}

// The files the selected page brings. A text file opens to be read; any other downloads.
function Brings({
  files,
  error,
  onView,
  onDownload,
}: {
  files: PageFileView[];
  error: string | null;
  onView(file: PageFileView): void;
  onDownload(file: PageFileView): void;
}) {
  return (
    <div data-testid={PICKER_TEST_IDS.brings} className="grid gap-2">
      <div className="flex flex-wrap items-center gap-2 text-meta text-ink">
        <span>Brings</span>
        {files.map((file) => (
          <button
            key={file.id}
            type="button"
            className="btn-ghost"
            onClick={() => (file.isText ? onView(file) : onDownload(file))}
          >
            {file.name}
          </button>
        ))}
      </div>
      <p className="text-meta text-ink-muted">Agents that run this playbook may run these files.</p>
      {error !== null && (
        <p role="alert" data-testid={PAGE_FILES_TEST_IDS.error} className="text-meta text-bad">
          {error}
        </p>
      )}
    </div>
  );
}

function Group({
  testId,
  title,
  rows: group,
  selectedId,
  inPlaybook,
  onSelect,
  details,
}: {
  testId: string;
  title: string;
  rows: PageRowView[];
  selectedId: string | null;
  inPlaybook: string[];
  onSelect(row: PageRowView): void;
  // What is drawn under the chosen row.
  details: ReactNode;
}) {
  if (group.length === 0) return null;
  return (
    <section aria-label={title} data-testid={testId}>
      <h3 className="bg-panel-2 px-4 py-1 text-xs font-bold uppercase text-ink-muted">{title}</h3>
      <ul>
        {group.map((row) => (
          <li key={row.id}>
            <label
              data-testid={PICKER_TEST_IDS.row(row.id)}
              className="flex cursor-pointer items-start gap-3 border-b border-l-4 border-edge border-l-transparent py-2 pr-4 pl-3 sideways:py-1 has-checked:border-l-accent has-checked:bg-accent-soft/50"
            >
              <input
                type="radio"
                name="page-picker-choice"
                className="mt-1"
                checked={selectedId === row.id}
                onChange={() => onSelect(row)}
              />
              <span className="grid min-w-0 flex-1 grid-cols-1 gap-0.5 wrap-anywhere">
                <span className="flex flex-wrap justify-between gap-2">
                  <span className="min-w-0 text-sm font-semibold text-ink">{row.name}</span>
                  {inPlaybook.includes(row.id) && (
                    <span className="text-xs font-semibold whitespace-nowrap text-ok">
                      <span aria-hidden>✓ </span>
                      <span data-testid={PICKER_TEST_IDS.inPlaybook}>In this playbook</span>
                    </span>
                  )}
                </span>
                <span className="text-meta text-ink-muted">
                  {row.shortName} · {row.owner === null ? 'Yours' : `By ${row.owner}`} ·{' '}
                  {sharingText(row, row.source === 'yours')}
                </span>
                <span className="text-meta text-ink-muted">{row.purpose}</span>
              </span>
            </label>
            {selectedId === row.id && details}
          </li>
        ))}
      </ul>
    </section>
  );
}
