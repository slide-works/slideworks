// Every call the Pages area makes (contract C2), one typed function per route. A refused call throws; pageFailure turns
// what it threw into { status, error, field, message } for the part that shows it.
import { ApiError, api } from '../../api/client';
import type {
  PageEditorView,
  PageFailure,
  PageScope,
  PageCreateRequest,
  PageUpdateRequest,
  PageVisibilityRequest,
  PageVisibilityView,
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
export const createPage = (write: PageCreateRequest) => api.post<PageEditorView>(root, write);
export const getPage = (id: string) => api.get<PageEditorView>(of(id));
export const savePage = (id: string, request: PageUpdateRequest) =>
  api.put<PageEditorView>(of(id), request);
// Without `confirm` nothing is written: the answer says what would happen.
export const setPageVisibility = (id: string, request: PageVisibilityRequest) =>
  api.put<PageVisibilityView>(`${of(id)}/visibility`, request);
export const deletePage = (id: string) => api.del<void>(of(id));
export const duplicatePage = (id: string) => api.post<PageEditorView>(`${of(id)}/duplicate`);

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
