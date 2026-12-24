// Every call the Playbooks area makes (contract C3), one typed function per route. A refused call throws; playbookFailure
// turns what it threw into { status, error, field, message } for the part that shows it.
import { ApiError, api } from '../api/client';
import type { ItemSharingResult, ItemSharingUpdate, ItemSharingView } from '../api/types';
import type {
  PlaybookEditorView,
  PlaybookFailure,
  PlaybookJoinedView,
  PlaybookSaveRequest,
  PlaybookVisibility,
  PlaybookVisibilityView,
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
// Owner only. Going public refuses private_pages unless makePagesPublic (the "Make both public" button).
export const setPlaybookVisibility = (
  id: string,
  visibility: PlaybookVisibility,
  makePagesPublic = false,
) => api.put<PlaybookVisibilityView>(`${of(id)}/visibility`, { visibility, makePagesPublic });
// Owner only. An answer with applied false wrote nothing and needs confirm.
export const getSharing = (id: string) => api.get<ItemSharingView>(`${of(id)}/sharing`);
export const putSharing = (id: string, update: ItemSharingUpdate) =>
  api.put<ItemSharingResult>(`${of(id)}/sharing`, update);
// What the agent reads: the saved playbook's parts joined, for the person asking.
export const getJoinedPrompt = (id: string) => api.get<PlaybookJoinedView>(`${of(id)}/joined`);
export const dismissPlaybookNotice = () => api.post<void>(`${root}/notice/dismiss`);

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
    field: error.path ?? null,
    message: error.detail ?? NO_REASON,
  };
}
