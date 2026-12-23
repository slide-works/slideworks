// One row of the Files list: a file, a removed file, or an upload that is running or was refused.
import type { ReactNode } from 'react';
import type { PageFileView } from '../types';
import { fileSize } from './fileWords';
import { PAGE_FILES_TEST_IDS } from './testIds';
import type { FileSlot, FileUpload } from './usePageFiles';

function Row({ name, gone, refused, children, actions }: RowProps) {
  return (
    <li
      data-testid={PAGE_FILES_TEST_IDS.row}
      data-name={name}
      role={refused ? 'alert' : undefined}
      className={`panel flex flex-wrap items-center gap-x-3 gap-y-2 p-3 ${refused ? 'border-bad' : ''}`}
    >
      <div className="grid min-w-0 flex-[1_1_16rem] gap-0.5">
        <span
          className={`font-mono text-sm font-semibold break-all ${gone ? 'text-ink-muted line-through' : 'text-ink'}`}
        >
          {name}
        </span>
        {children}
      </div>
      <div className="flex flex-wrap gap-1">{actions}</div>
    </li>
  );
}

type RowProps = {
  name: string;
  gone?: boolean;
  refused?: boolean;
  children: ReactNode;
  actions: ReactNode;
};

type ActionProps = {
  testId?: string;
  label: string;
  name: string;
  disabled?: boolean;
  autoFocus?: boolean;
  onClick(): void;
};

function Action({ testId, label, name, disabled, autoFocus, onClick }: ActionProps) {
  return (
    <button
      type="button"
      data-testid={testId}
      className="btn-ghost"
      aria-label={`${label} ${name}`}
      disabled={disabled}
      autoFocus={autoFocus}
      onClick={onClick}
    >
      {label}
    </button>
  );
}

export type FileRowProps = {
  file: PageFileView;
  // Null on someone else's page: View and Download only.
  editing: {
    slot: FileSlot;
    named: boolean;
    // A replacement of this file is uploading.
    replacing: boolean;
    onAddToText(): void;
    onReplace(): void;
    onRemove(): void;
  } | null;
  onView(): void;
  onDownload(): void;
};

export function FileRow({ file, editing, onView, onDownload }: FileRowProps) {
  const { name } = file;
  return (
    <Row
      name={name}
      actions={
        <>
          {file.isText && (
            <Action testId={PAGE_FILES_TEST_IDS.view} label="View" name={name} onClick={onView} />
          )}
          {(editing === null || !file.isText) && (
            <Action
              testId={PAGE_FILES_TEST_IDS.rowDownload}
              label="Download"
              name={name}
              onClick={onDownload}
            />
          )}
          {editing !== null && (
            <>
              {!editing.named && (
                <Action label="Add to text" name={name} onClick={editing.onAddToText} />
              )}
              <Action
                label="Replace"
                name={name}
                disabled={editing.replacing}
                onClick={editing.onReplace}
              />
              <Action
                label="Remove"
                name={name}
                disabled={editing.replacing}
                onClick={editing.onRemove}
              />
            </>
          )}
        </>
      }
    >
      <span className="text-meta text-ink-muted">
        {fileSize(file.bytes)}
        {!file.isText && ' · not text, so it can’t be shown here'} · changed {file.changed}
      </span>
      {editing !== null && editing.slot.mark !== 'saved' && (
        <span className="text-meta text-warn">
          {editing.slot.mark === 'new' ? 'New' : 'Replaced'}. Other people get it when you save.
        </span>
      )}
      {editing !== null &&
        (editing.named ? (
          <span className="text-meta text-ok">Named in the text</span>
        ) : (
          <span className="text-meta text-ink-muted">
            Not named in the text, so the agent isn't told when to use it.
          </span>
        ))}
    </Row>
  );
}

export type GoneRowProps = { name: string; named: boolean; canUndo: boolean; onUndo(): void };

export function GoneRow({ name, named, canUndo, onUndo }: GoneRowProps) {
  return (
    <Row
      name={name}
      gone
      actions={<Action label="Undo" name={name} disabled={!canUndo} autoFocus onClick={onUndo} />}
    >
      <span className="text-meta text-warn">
        Removed when you save.{named && ' The text still names it.'}
      </span>
    </Row>
  );
}

export type UploadRowProps = { upload: FileUpload; onDrop(): void; onRetry(): void };

export function UploadRow({ upload, onDrop, onRetry }: UploadRowProps) {
  const { name, refusal, percent, source } = upload;
  if (refusal !== null) {
    return (
      <Row
        name={name}
        refused
        actions={
          <>
            {refusal.retry && <Action label="Try again" name={name} onClick={onRetry} />}
            <Action label="Dismiss" name={name} onClick={onDrop} />
          </>
        }
      >
        <span className="text-meta text-bad">{refusal.message}</span>
      </Row>
    );
  }
  return (
    <Row name={name} actions={<Action label="Cancel" name={name} onClick={onDrop} />}>
      <span className="text-meta text-ink-muted">
        Uploading, {percent}% of {fileSize(source.size)}
      </span>
      <div
        role="progressbar"
        aria-label={`Uploading ${name}`}
        aria-valuenow={percent}
        aria-valuemin={0}
        aria-valuemax={100}
        className="h-1.5 max-w-xs overflow-hidden rounded-full bg-edge"
      >
        <div className="h-full bg-accent" style={{ width: `${percent}%` }} />
      </div>
    </Row>
  );
}
