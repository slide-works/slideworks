import type { Page } from 'playwright/test';
import type {
  ControlEntry,
  OpenResponseControlView,
  OpenResponseKind,
} from '../openResponses/types';
import { guestView } from './fixtures/guestStates';
import { stubDeckHub } from './stubDeckHub';

// Component tests only: the presenter's entries on a word cloud or open text slide. Install it before mount().

export const ENTRIES_SLIDE = 3;

// Words in rank order, as the server sends them: each one's number is its place.
export const rankedWords = (...words: string[]): ControlEntry[] =>
  words.map((text, at) => ({ number: at + 1, text, count: words.length - at, hidden: false }));

export const answers = (count: number): ControlEntry[] =>
  Array.from({ length: count }, (_, at) => ({
    number: at + 1,
    text: `answer${at + 1}`,
    hidden: false,
  }));

export async function stubOpenEntries(page: Page, kind: OpenResponseKind, entries: ControlEntry[]) {
  let held: OpenResponseControlView = {
    kind,
    phase: 'open',
    round: 'round_1',
    number: 1,
    revision: 1,
    results: 'live',
    opens: 'arrival',
    revealed: true,
    guests: entries.length,
    entries,
  };
  // Each hide or restore: the number in its path and what its body said.
  const changes: { number: number; action: string; body: unknown }[] = [];
  let reads = 0;
  let refused: { status: number; error: string } | null = null;
  const hub = await stubDeckHub(page, { audience: { state: guestView('live').state } });
  await page.route('**/api/decks/*/slides/*/response', (route) => {
    reads += 1;
    return route.fulfill({ json: held });
  });
  await page.route(/\/response\/entries\/\d+\/(hide|restore)$/, (route) => {
    const [, number, action] = /entries\/(\d+)\/(hide|restore)$/.exec(route.request().url())!;
    changes.push({ number: Number(number), action, body: route.request().postDataJSON() });
    if (refused) {
      const { status, error } = refused;
      refused = null;
      return route.fulfill({ status, json: { error } });
    }
    const { text } = (route.request().postDataJSON() ?? {}) as { text?: string };
    held = {
      ...held,
      revision: held.revision + 1,
      entries: held.entries.map((entry) =>
        (text === undefined ? entry.number === Number(number) : entry.text === text)
          ? { ...entry, hidden: action === 'hide' }
          : entry,
      ),
    };
    return route.fulfill({ json: held });
  });

  return {
    changes,
    get reads() {
      return reads;
    },
    // The next hide or restore is refused and writes nothing.
    refuseChange(status = 409, error = 'wrong_phase') {
      refused = { status, error };
    },
    // What the server holds after guests sent more, with the event that says so.
    // With `round`, the entries are those of that later round.
    set(next: ControlEntry[], round = 1) {
      held = {
        ...held,
        phase: 'open',
        round: `round_${round}`,
        number: round,
        revision: held.revision + 1,
        guests: next.length,
        entries: next,
      };
      hub.pushAudienceEvent({
        type: kind === 'word-cloud' ? 'wordCloud' : 'openText',
        slide: ENTRIES_SLIDE,
        phase: 'open',
        round: `round_${round}`,
        number: round,
        revision: held.revision,
        revealed: true,
        guests: next.length,
        ...(kind === 'word-cloud' ? { words: [] } : { answers: [] }),
      } as Parameters<typeof hub.pushAudienceEvent>[0]);
    },
  };
}
