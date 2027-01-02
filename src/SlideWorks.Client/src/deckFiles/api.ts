// Every call about a deck's files, one function per route. A refused call throws; deckFileFailure turns what it threw into
// { status, error, file, message } for the part that shows it.
import { ApiError, api, redirectToSignIn } from '../api/client';
import type {
  DeckFileChange,
  DeckFileDetail,
  DeckFileFailure,
  DeckFileView,
  GuestFileLink,
  GuestFilesView,
} from './types';

const files = (deckId: string) => `/api/decks/${encodeURIComponent(deckId)}/files`;
const of = (deckId: string, fileId: string) => `${files(deckId)}/${encodeURIComponent(fileId)}`;

export type AddDeckFileOptions = {
  // The id of a slide to link the file to.
  slide?: string;
  // Takes the next free name when this one is taken.
  keepBoth?: boolean;
};

export function addDeckFile(
  deckId: string,
  name: string,
  file: Blob,
  onProgress: (percent: number) => void,
  signal: AbortSignal,
  options: AddDeckFileOptions = {},
): Promise<DeckFileView> {
  const query = new URLSearchParams({ name });
  if (options.slide !== undefined) query.set('slide', options.slide);
  if (options.keepBoth === true) query.set('keepBoth', 'true');
  return upload(`${files(deckId)}?${query.toString()}`, 201, file, onProgress, signal);
}

export const replaceDeckFile = (
  deckId: string,
  fileId: string,
  file: Blob,
  onProgress: (percent: number) => void,
  signal: AbortSignal,
) => upload(`${of(deckId, fileId)}/versions`, 200, file, onProgress, signal);

export const getDeckFile = (deckId: string, fileId: string) =>
  api.get<DeckFileDetail>(of(deckId, fileId));
// A save of the note or the name that gets no answer gives up, as one that couldn't reach the server: the Files window
// waits for it before it closes.
const SAVE_LIMIT_MS = 15_000;

export function changeDeckFile(deckId: string, fileId: string, change: DeckFileChange) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error('The save got no answer.')), SAVE_LIMIT_MS);
  });
  const saved = api.put<DeckFileView>(of(deckId, fileId), change);
  return Promise.race([saved, late]).finally(() => clearTimeout(timer));
}
export const linkDeckFile = (deckId: string, fileId: string, slideId: string) =>
  api.put<DeckFileView>(`${of(deckId, fileId)}/slides/${encodeURIComponent(slideId)}`, undefined);
export const unlinkDeckFile = (deckId: string, fileId: string, slideId: string) =>
  api.del<DeckFileView>(`${of(deckId, fileId)}/slides/${encodeURIComponent(slideId)}`);
export const switchDeckFileVersion = (deckId: string, fileId: string, number: number) =>
  api.post<DeckFileView>(`${of(deckId, fileId)}/versions/${number}/use`);
export const removeDeckFile = (deckId: string, fileId: string) => api.del<void>(of(deckId, fileId));
export const restoreDeckFile = (deckId: string, fileId: string) =>
  api.post<DeckFileView>(`${of(deckId, fileId)}/restore`);
export const handOutDeckFile = (deckId: string, fileId: string) =>
  api.post<void>(`${of(deckId, fileId)}/hand-out`);

// A guest's routes, by join code; lang is the page's language path segment, such as th.
const joined = (code: string, lang?: string) =>
  `${lang === undefined ? '' : `/${encodeURIComponent(lang)}`}/api/join/${encodeURIComponent(code)}/files`;
export const getGuestFiles = (code: string, lang?: string) =>
  api.get<GuestFilesView>(joined(code, lang));
export const guestFileContentUrl = (code: string, fileId: string, lang?: string) =>
  `${joined(code, lang)}/${encodeURIComponent(fileId)}/content`;
export const linkGuestFile = (code: string, fileId: string, lang?: string) =>
  api.post<GuestFileLink>(`${joined(code, lang)}/${encodeURIComponent(fileId)}/link`);
// A download is a plain link.
export const deckFileContentUrl = (deckId: string, fileId: string, number: number) =>
  `${of(deckId, fileId)}/versions/${number}/content`;

// A refused upload, with the id of the file that already has the name when that is why.
export class DeckFileUploadError extends ApiError {
  constructor(
    message: string,
    status: number,
    body: ConstructorParameters<typeof ApiError>[2],
    public readonly file: string | null,
  ) {
    super(message, status, body);
  }
}

// Sends the file's raw bytes. XMLHttpRequest, because fetch can't say how far an upload is. A refusal rejects with a
// DeckFileUploadError; no answer (and `signal`'s abort, even one before the call) rejects with a plain Error. A caller
// that can cancel checks signal.aborted to tell the two apart.
function upload(
  url: string,
  stored: number,
  file: Blob,
  onProgress: (percent: number) => void,
  signal: AbortSignal,
): Promise<DeckFileView> {
  return new Promise((resolve, reject) => {
    const cancelled = () => reject(new Error('The upload was cancelled.'));
    // An aborted signal fires no more events, so the listener below would never hear it.
    if (signal.aborted) {
      cancelled();
      return;
    }
    const request = new XMLHttpRequest();
    request.open('POST', url);
    request.setRequestHeader('Content-Type', 'application/octet-stream');
    request.upload.onprogress = (event) => {
      if (event.lengthComputable && event.total > 0) {
        onProgress(Math.floor((event.loaded / event.total) * 100));
      }
    };
    request.onload = () => {
      if (request.status === stored) {
        resolve(JSON.parse(request.responseText) as DeckFileView);
        return;
      }
      if (request.status === 401) redirectToSignIn(window.location);
      reject(refusedUpload(request.status, request.responseText));
    };
    request.onerror = () => reject(new Error('The upload got no answer.'));
    request.onabort = cancelled;
    signal.addEventListener('abort', () => request.abort());
    request.send(file);
  });
}

// The proxy or web server may answer with no JSON at all (413, 502): then there is no sentence to show.
function refusedUpload(status: number, text: string): DeckFileUploadError {
  const generic = `Request failed (${status})`;
  if (!text.startsWith('{')) return new DeckFileUploadError(generic, status, {}, null);
  const { error, message, file } = JSON.parse(text) as {
    error?: string;
    message?: string;
    file?: string;
  };
  const body = {
    ...(error === undefined ? {} : { code: error }),
    ...(message === undefined ? {} : { detail: message }),
  };
  return new DeckFileUploadError(generic, status, body, file ?? null);
}

const UNREACHABLE = "Can't reach SlideWorks.";
const NO_REASON = "That didn't work. Try again.";

// What a failed deck file call is, for the screen, with a fixed sentence when the server gave none. A cancelled upload
// comes out as unreachable too, so the caller checks its own signal.aborted first and shows nothing.
export function deckFileFailure(error: unknown): DeckFileFailure {
  if (!(error instanceof ApiError)) {
    return { status: 0, error: null, file: null, message: UNREACHABLE };
  }
  return {
    status: error.status,
    error: error.code ?? null,
    file: error instanceof DeckFileUploadError ? error.file : null,
    message: error.detail ?? NO_REASON,
  };
}
