// Folders, pins and parent decks (contracts C4 and C5): one call per route, no state.
import { api } from './client';
import type { DeckFolderView, DeckMoveRequest, DeckMoveResult } from './types';

const folder = (id: string) => `/api/folders/${encodeURIComponent(id)}`;
const deck = (id: string) => `/api/decks/${encodeURIComponent(id)}`;

export const createFolder = (name: string) => api.post<DeckFolderView>('/api/folders', { name });
export const renameFolder = (id: string, name: string) =>
  api.put<DeckFolderView>(folder(id), { name });
export const deleteFolder = (id: string) => api.del<void>(folder(id));
export const setDeckFolder = (deckId: string, folderId: string | null) =>
  api.put<void>(`${deck(deckId)}/folder`, { folderId });
export const setDeckPinned = (deckId: string, pinned: boolean) =>
  api.put<void>(`${deck(deckId)}/pin`, { pinned });
export const moveDeck = (deckId: string, move: DeckMoveRequest) =>
  api.put<DeckMoveResult>(`${deck(deckId)}/parent`, move);
