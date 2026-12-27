import type { Page } from 'playwright/test';
import type { DecksLibraryView } from '../api/types';
import { decksLibrary } from './fixtures/screens';
import { stubApi } from './stubApi';

// GET /api/decks answering with whatever `view` holds now, and counting the reads.
export async function stubLibrary(page: Page, view: DecksLibraryView = decksLibrary) {
  const library = { view, reads: 0 };
  await stubApi(page, {});
  await page.route('**/api/decks', (route) => {
    library.reads += 1;
    return route.fulfill({ json: library.view });
  });
  return library;
}

// The grouped library with some rows changed, by id.
export function changedLibrary(
  changes: Record<string, Record<string, unknown>>,
  view: DecksLibraryView = decksLibrary,
): DecksLibraryView {
  const change = <T extends { id: string }>(row: T): T => ({ ...row, ...changes[row.id] });
  return {
    ...view,
    decks: view.decks.map(change),
    sharedWithMe: view.sharedWithMe.map(change),
  };
}

// The ids of the grouped library's decks, by what they are there to show.
export const DECK = {
  shipSmaller: '7Kq2xYp9LmQa', // own, pinned
  review: 'Q4pRv8sT2wXz', // own parent, in Leadership
  appendix: 'Ax7mNc4VqB2e', // own, inside review
  board: 'Bd8uPd2tKm5R', // own, hidden parent, in Leadership
  onboarding: 'Ob3nWk1Jn9Ef', // shared, view only, in Onboarding
  stories: 'Cs7tR1mQ9wLp', // shared, inside review, can be taken out
  checklist: 'Rc5kLv8Nd2Qs', // shared, pinned
};

export const FOLDER = { leadership: 'fld_7Hn2Qw9LpXc4', onboarding: 'fld_3Kd8Rm5TzVb1' };
