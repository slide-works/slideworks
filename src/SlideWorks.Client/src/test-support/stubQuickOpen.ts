import type { Page } from 'playwright/test';
import type { OpenResponseControlView } from '../openResponses/types';
import type { QuickOpenPreset, StartQuickPoll } from '../quickPolls/types';
import { quickOpenControl, quickOpenEvent } from './fixtures/quickOpenStates';
import { quickPollItem } from './fixtures/quickPollStates';
import { PLAIN_SLIDE, type quickPollHarness } from './QuickPollHarness';

// Component tests only (SW-619 C11): a quick word cloud or short text over quickPollHarness's presenter window or
// remote, on PLAIN_SLIDE. Install it before mount().

type Quick = Awaited<ReturnType<typeof quickPollHarness>>;
type Entries = OpenResponseControlView['entries'];

export const openEntries = (count: number, preset: QuickOpenPreset = 'cloud'): Entries =>
  Array.from({ length: count }, (_, at) => ({
    number: at + 1,
    text: `${preset === 'cloud' ? 'word' : 'answer'}${at + 1}`,
    ...(preset === 'cloud' ? { count: count - at } : {}),
    hidden: false,
  }));

export async function stubQuickOpen(
  page: Page,
  quick: Quick,
  current: OpenResponseControlView | null = null,
) {
  let held = current;
  let revision = held?.revision ?? 1;
  const starts: StartQuickPoll[] = [];
  const changes: { number: number; action: string; round?: string }[] = [];
  let refused = false;
  const presetOf = () => held!.quick!.preset as QuickOpenPreset;
  const next = (to: Partial<OpenResponseControlView>) =>
    (held = { ...held!, ...to, revision: ++revision } as OpenResponseControlView);

  await page.route(`**/api/decks/${quick.deckId}/slides/*/response`, (route) => {
    const slide = Number(new URL(route.request().url()).pathname.split('/')[5]);
    return held !== null && slide === PLAIN_SLIDE
      ? route.fulfill({ json: held })
      : route.fulfill({ status: 404, json: { error: 'Not found' } });
  });
  await page.route(
    new RegExp(`/slides/${PLAIN_SLIDE}/response/entries/(\\d+)/(hide|restore)$`),
    (route) => {
      const [, number, action] = /entries\/(\d+)\/(hide|restore)/.exec(route.request().url())!;
      const body = route.request().postDataJSON() as { round?: string };
      changes.push({ number: Number(number), action, round: body.round });
      if (refused) {
        refused = false;
        return route.fulfill({ status: 409, json: { error: 'wrong_phase' } });
      }
      next({
        entries: held!.entries.map((entry) =>
          entry.number === Number(number) ? { ...entry, hidden: action === 'hide' } : entry,
        ),
      });
      return route.fulfill({ json: held });
    },
  );
  const path = new RegExp(`/api/decks/${quick.deckId}/quick-polls(?:/[^/]+/(\\w+))?$`);
  await page.route(path, (route) => {
    const action = path.exec(new URL(route.request().url()).pathname)![1];
    if (route.request().method() !== 'POST') return route.fallback();
    if (action === undefined) {
      const start = route.request().postDataJSON() as StartQuickPoll;
      if (start.preset !== 'cloud' && start.preset !== 'text') return route.fallback();
      starts.push(start);
      held = quickOpenControl(start.preset, 'blank', { question: start.question ?? '' });
      return route.fulfill({ json: { open: held } });
    }
    if (held === null) return route.fallback();
    if (action === 'save') {
      next({ quick: { ...held.quick!, saved: 'waiting' } });
      return route.fulfill({ json: { ...quickPollItem('waiting'), id: held.quick!.id } });
    }
    if (action === 'close') next({ phase: 'closed', quick: { ...held.quick!, small: false } });
    if (action === 'size') {
      const { small } = route.request().postDataJSON() as { small: boolean };
      next({ quick: { ...held.quick!, small } });
    }
    if (action === 'round')
      next({ phase: 'open', number: held.number + 1, entries: [], guests: 0 });
    if (action === 'back') {
      const gone = { ...held, quick: { ...held.quick!, dismissed: true } };
      held = null;
      return route.fulfill({ json: { open: gone } });
    }
    return route.fulfill({ json: { open: held } });
  });

  return {
    starts,
    changes,
    // The next hide or restore is refused and writes nothing.
    refuseChange() {
      refused = true;
    },
    // What the server holds, as another screen or a guest would change it, with the event that says so.
    set(to: Partial<OpenResponseControlView>) {
      next(to);
      quick.hub.pushAudienceEvent({ ...quickOpenEvent(presetOf()), slide: PLAIN_SLIDE, revision });
    },
  };
}
