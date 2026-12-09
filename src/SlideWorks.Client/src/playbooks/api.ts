// Every call the Playbooks area makes (contract C3), one typed function per route. A refused call throws; playbookFailure
// turns what it threw into { status, error, field, message } for the part that shows it.
import { ApiError, api } from '../api/client';
import type {
  PlaybookEditorView,
  PlaybookFailure,
  PlaybookPublicView,
  PlaybookSaveRequest,
  PlaybookSharingUpdate,
  PlaybookSharingView,
  PlaybookWrite,
  PlaybooksView,
} from './types';

const root = '/api/playbooks';
const of = (id: string) => `${root}/${encodeURIComponent(id)}`;

export const listPlaybooks = () => api.get<PlaybooksView>(root);
export const createPlaybook = (write: PlaybookWrite) => api.post<PlaybookEditorView>(root, write);
export const getPlaybook = (id: string) => api.get<PlaybookEditorView>(of(id));
// The form and the revision the caller loaded; a newer revision on the server is 409.
export const savePlaybook = (id: string, request: PlaybookSaveRequest) =>
  api.put<PlaybookEditorView>(of(id), request);
export const deletePlaybook = (id: string) => api.del<void>(of(id));
export const duplicatePlaybook = (id: string) =>
  api.post<PlaybookEditorView>(`${of(id)}/duplicate`);
export const getPlaybookSharing = (id: string) => api.get<PlaybookSharingView>(`${of(id)}/sharing`);
export const setPlaybookSharing = (id: string, update: PlaybookSharingUpdate) =>
  api.put<PlaybookSharingView>(`${of(id)}/sharing`, update);
export const getPlaybookPublic = (id: string) => api.get<PlaybookPublicView>(`${of(id)}/public`);
// "Add to my playbooks": adds a playbook shared with the caller to their own list.
export const usePlaybook = (id: string) => api.post<void>(`${of(id)}/use`);

const UNREACHABLE = "Can't reach SlideWorks.";
const NO_REASON = "That didn't work. Try again.";

// What a failed playbook call is, for the screen: the status (0 when the call never got an answer), the server's error
// code, the field it is about and the sentence to show, or a fixed sentence when the server gave none.
export function playbookFailure(error: unknown): PlaybookFailure {
  if (!(error instanceof ApiError)) {
    return { status: 0, error: null, field: null, message: UNREACHABLE };
  }
  return {
    status: error.status,
    error: error.code ?? null,
    // TODO: read the body's `field`; the core client keeps only `path`, so a 400's field is lost until it carries it.
    field: error.path ?? null,
    message: error.detail ?? NO_REASON,
  };
}
