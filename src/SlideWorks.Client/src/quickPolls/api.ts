import { api } from '../api/client';
import { countUse } from '../usage/usage';
import type { QuickPollItem, QuickPollList, QuickPollView, StartQuickPoll } from './types';

// The presenter's quick poll routes (SW-619 C2). A refusal is an ApiError with status 409 and a QUICK_POLL_REFUSALS code
// as its message, or status 400 with the server's own words; 404 for a quick poll or deck that isn't there, 403 when the
// caller can view but not present. messages.ts words them.

function quickPollsPath(deckId: string): string {
  return `/api/decks/${encodeURIComponent(deckId)}/quick-polls`;
}

function act<T>(deckId: string, quickId: string, action: string, body?: object): Promise<T> {
  return api.post<T>(`${quickPollsPath(deckId)}/${encodeURIComponent(quickId)}/${action}`, body);
}

export async function startQuickPoll(deckId: string, start: StartQuickPoll) {
  const started = await api.post<QuickPollView>(quickPollsPath(deckId), start);
  countUse('quick_poll.started');
  return started;
}

export const closeQuickPoll = (deckId: string, quickId: string) =>
  act<QuickPollView>(deckId, quickId, 'close');

export const revealQuickPoll = (deckId: string, quickId: string) =>
  act<QuickPollView>(deckId, quickId, 'reveal');

export const startQuickPollRound = (deckId: string, quickId: string) =>
  act<QuickPollView>(deckId, quickId, 'round');

export const dismissQuickPoll = (deckId: string, quickId: string) =>
  act<QuickPollView>(deckId, quickId, 'back');

export const sizeQuickPoll = (deckId: string, quickId: string, small: boolean) =>
  act<QuickPollView>(deckId, quickId, 'size', { small });

// Without a question, the saved slide asks the poll's own.
export const saveQuickPoll = (deckId: string, quickId: string, question?: string) =>
  act<QuickPollItem>(deckId, quickId, 'save', { question });

export const listQuickPolls = (deckId: string) => api.get<QuickPollList>(quickPollsPath(deckId));
