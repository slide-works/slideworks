// The form's draft of a page's files. Choosing a file uploads it at once; the page keeps it only when it is saved with its
// id, so leaving the editor undoes everything. A refused file never joins.
import { useEffect, useRef, useState } from 'react';
import { ApiError } from '../../../api/client';
import { uploadPageFile } from '../api';
import type { PageFileView } from '../types';
import { FILES_MAX, FILE_BYTES_MAX, fileSize } from './fileWords';

export type FileSlot = {
  key: string;
  file: PageFileView;
  mark: 'saved' | 'new' | 'replaced';
  // Removed, and undone until the page is saved.
  gone: boolean;
};

export type FileUpload = {
  key: string;
  name: string;
  source: File;
  // The slot this upload replaces; null for a new file.
  replaces: string | null;
  percent: number;
  // Null while it is running.
  refusal: { message: string; retry: boolean } | null;
};

type Draft = { seen: string; slots: FileSlot[]; uploads: FileUpload[] };

const STOPPED = 'The upload stopped before it finished.';
const NAME_TAKEN =
  'This page already has a file with that name. Use Replace on it, or rename yours.';
const TOO_MANY = 'A page holds at most 10 files.';

const startOf = (seen: string, files: PageFileView[]): Draft => ({
  seen,
  slots: files.map((file) => ({ key: file.id, file, mark: 'saved', gone: false })),
  uploads: [],
});

const sameIds = (ids: string[], files: PageFileView[]) =>
  ids.length === files.length && ids.every((id, index) => files[index].id === id);

const running = (upload: FileUpload) => upload.refusal === null;

// Names of the files the page would hold if every running upload landed.
const namesHeld = (draft: Draft) => [
  ...draft.slots.filter((slot) => !slot.gone).map((slot) => slot.file.name),
  ...draft.uploads
    .filter((upload) => running(upload) && upload.replaces === null)
    .map((upload) => upload.name),
];

const holds = (draft: Draft, name: string) =>
  namesHeld(draft).some((held) => held.toLowerCase() === name.toLowerCase());

// `view` names the page and revision the draft starts from: a save or "Load their version" starts it again.
export function usePageFiles(view: { id: string; revision: number; files: PageFileView[] }) {
  const seen = `${view.id}:${view.revision}`;
  const [draft, setDraft] = useState(() => startOf(seen, view.files));
  if (draft.seen !== seen) setDraft(startOf(seen, view.files));
  const requests = useRef(new Map<string, AbortController>());
  const nextKey = useRef(0);

  useEffect(() => {
    const live = requests.current;
    return () => {
      live.forEach((request) => request.abort());
      live.clear();
    };
  }, [seen]);

  const patchUpload = (key: string, patch: Partial<FileUpload>) =>
    setDraft((current) => ({
      ...current,
      uploads: current.uploads.map((upload) =>
        upload.key === key ? { ...upload, ...patch } : upload,
      ),
    }));

  const land = (key: string, file: PageFileView) =>
    setDraft((current) => {
      const upload = current.uploads.find((candidate) => candidate.key === key);
      if (upload === undefined) return current;
      const uploads = current.uploads.filter((candidate) => candidate !== upload);
      if (upload.replaces === null) {
        return {
          ...current,
          uploads,
          slots: [...current.slots, { key, file, mark: 'new', gone: false }],
        };
      }
      const slots = current.slots.map((slot): FileSlot => {
        if (slot.key !== upload.replaces) return slot;
        return { ...slot, file, mark: slot.mark === 'new' ? 'new' : 'replaced' };
      });
      return { ...current, uploads, slots };
    });

  const send = async (upload: FileUpload) => {
    const request = new AbortController();
    requests.current.set(upload.key, request);
    try {
      const file = await uploadPageFile(
        upload.name,
        upload.source,
        (percent) => patchUpload(upload.key, { percent }),
        request.signal,
      );
      land(upload.key, file);
    } catch (error) {
      // The server's sentence is final; anything without one can be tried again.
      const sentence = error instanceof ApiError && error.status < 500 ? error.detail : undefined;
      patchUpload(upload.key, {
        refusal: { message: sentence ?? STOPPED, retry: sentence === undefined },
      });
    }
  };

  const start = (chosen: File[], replaces: FileSlot | null) => {
    let next = draft;
    const added: FileUpload[] = [];
    for (const source of chosen) {
      nextKey.current += 1;
      const name = replaces === null ? source.name : replaces.file.name;
      let message: string | null = null;
      if (replaces === null && holds(next, name)) message = NAME_TAKEN;
      else if (source.size > FILE_BYTES_MAX) {
        message = `It is ${fileSize(source.size)}. A file can be up to 10 MB.`;
      } else if (replaces === null && namesHeld(next).length >= FILES_MAX) message = TOO_MANY;
      const upload: FileUpload = {
        key: `upload-${nextKey.current}`,
        name,
        source,
        replaces: replaces?.key ?? null,
        percent: 0,
        refusal: message === null ? null : { message, retry: false },
      };
      added.push(upload);
      next = { ...next, uploads: [...next.uploads, upload] };
    }
    setDraft(next);
    added.filter(running).forEach((upload) => void send(upload));
  };

  const drop = (key: string) => {
    requests.current.get(key)?.abort();
    setDraft((current) => ({
      ...current,
      uploads: current.uploads.filter((upload) => upload.key !== key),
    }));
  };

  const setGone = (key: string, gone: boolean) =>
    setDraft((current) => ({
      ...current,
      slots: current.slots.map((slot) => (slot.key === key ? { ...slot, gone } : slot)),
    }));

  const ids = draft.slots.filter((slot) => !slot.gone).map((slot) => slot.file.id);

  return {
    slots: draft.slots,
    uploads: draft.uploads,
    ids,
    changed: !sameIds(ids, view.files),
    // Whether saving `ids` over a page holding `files` would change it.
    differsFrom: (files: PageFileView[]) => !sameIds(ids, files),
    busy: draft.uploads.some(running),
    full: namesHeld(draft).length >= FILES_MAX,
    canUndo: (slot: FileSlot) =>
      namesHeld(draft).length < FILES_MAX && !holds(draft, slot.file.name),
    add: (chosen: File[]) => start(chosen, null),
    replace: (slot: FileSlot, chosen: File) => start([chosen], slot),
    // A file that was never saved goes at once; a saved one waits for Save and can be undone.
    remove: (slot: FileSlot) => {
      if (slot.mark !== 'new') return setGone(slot.key, true);
      setDraft((current) => ({
        ...current,
        slots: current.slots.filter((candidate) => candidate.key !== slot.key),
      }));
    },
    undo: (slot: FileSlot) => setGone(slot.key, false),
    drop,
    retry: (upload: FileUpload) => {
      const again = { ...upload, percent: 0, refusal: null };
      patchUpload(upload.key, again);
      void send(again);
    },
  };
}

export type PageFilesDraft = ReturnType<typeof usePageFiles>;
