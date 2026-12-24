// Every call the Pages area makes (contract C2), one typed function per route. A refused call throws; pageFailure turns
// what it threw into { status, error, field, message } for the part that shows it.
import { ApiError, api, redirectToSignIn } from '../../api/client';
import type { ItemSharingResult, ItemSharingUpdate, ItemSharingView } from '../../api/types';
import type {
  PageEditorView,
  PageFileView,
  PageFailure,
  PageScope,
  PageUpdateRequest,
  PageVisibilityRequest,
  PageVisibilityView,
  PageWrite,
  PagesView,
} from './types';

const root = '/api/pages';
const of = (id: string) => `${root}/${encodeURIComponent(id)}`;

// Only what the caller gives is sent; the server's default scope is `all`.
export function listPages(options: { scope?: PageScope; q?: string; cursor?: string } = {}) {
  const query = new URLSearchParams();
  if (options.scope !== undefined) query.set('scope', options.scope);
  if (options.q !== undefined && options.q !== '') query.set('q', options.q);
  if (options.cursor !== undefined) query.set('cursor', options.cursor);
  const text = query.toString();
  return api.get<PagesView>(text === '' ? root : `${root}?${text}`);
}
export const createPage = (write: PageWrite) => api.post<PageEditorView>(root, write);
export const getPage = (id: string) => api.get<PageEditorView>(of(id));
export const savePage = (id: string, request: PageUpdateRequest) =>
  api.put<PageEditorView>(of(id), request);
// Without `confirm` nothing is written: the answer says what would happen.
export const setPageVisibility = (id: string, request: PageVisibilityRequest) =>
  api.put<PageVisibilityView>(`${of(id)}/visibility`, request);
// Owner only. An answer with applied false wrote nothing and needs confirm.
export const getSharing = (id: string) => api.get<ItemSharingView>(`${of(id)}/sharing`);
export const putSharing = (id: string, update: ItemSharingUpdate) =>
  api.put<ItemSharingResult>(`${of(id)}/sharing`, update);
export const deletePage = (id: string) => api.del<void>(of(id));
export const duplicatePage = (id: string) => api.post<PageEditorView>(`${of(id)}/duplicate`);

const files = '/api/page-files';
const pageFileContentUrl = (id: string) => `${files}/${encodeURIComponent(id)}/content`;

// Sends the file's raw bytes; the server answers with the stored file, held by no page until a save. XMLHttpRequest, because
// fetch can't say how far an upload is. A refusal rejects with an ApiError that carries the server's sentence; no answer
// (and `signal`'s abort) rejects with a plain Error.
export function uploadPageFile(
  name: string,
  file: Blob,
  onProgress: (percent: number) => void,
  signal: AbortSignal,
): Promise<PageFileView> {
  return new Promise((resolve, reject) => {
    const request = new XMLHttpRequest();
    request.open('POST', `${files}?name=${encodeURIComponent(name)}`);
    request.setRequestHeader('Content-Type', 'application/octet-stream');
    request.upload.onprogress = (event) => {
      if (event.lengthComputable && event.total > 0) {
        onProgress(Math.floor((event.loaded / event.total) * 100));
      }
    };
    request.onload = () => {
      if (request.status === 201) {
        resolve(JSON.parse(request.responseText) as PageFileView);
        return;
      }
      if (request.status === 401) redirectToSignIn(window.location);
      reject(refusedUpload(request.status, request.responseText));
    };
    request.onerror = () => reject(new Error('The upload got no answer.'));
    request.onabort = () => reject(new Error('The upload was cancelled.'));
    signal.addEventListener('abort', () => request.abort());
    request.send(file);
  });
}

// The proxy or web server may answer with no JSON at all (413, 502): then there is no sentence to show.
function refusedUpload(status: number, text: string): ApiError {
  const generic = `Request failed (${status})`;
  if (!text.startsWith('{')) return new ApiError(generic, status);
  const { message } = JSON.parse(text) as { message?: string };
  return new ApiError(generic, status, message === undefined ? {} : { detail: message });
}

// A file's bytes. A file that was removed, or whose page went private, is 404.
export async function readPageFile(id: string): Promise<Blob> {
  const response = await fetch(pageFileContentUrl(id), { credentials: 'same-origin' });
  if (response.status === 401) redirectToSignIn(window.location);
  if (!response.ok) throw new ApiError(`Request failed (${response.status})`, response.status);
  return response.blob();
}

const UNREACHABLE = "Can't reach SlideWorks.";
const NO_REASON = "That didn't work. Try again.";

// What a failed page call is, for the screen: the status (0 when the call never got an answer), the server's error
// code, the field it is about and the sentence to show, or a fixed sentence when the server gave none.
export function pageFailure(error: unknown): PageFailure {
  if (!(error instanceof ApiError)) {
    return { status: 0, error: null, field: null, message: UNREACHABLE };
  }
  return {
    status: error.status,
    error: error.code ?? null,
    field: error.path ?? null,
    message: error.detail ?? NO_REASON,
  };
}
