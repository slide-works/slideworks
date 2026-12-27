import type { Locator, Page } from 'playwright/test';
import { expect } from '@playwright/experimental-ct-react';
import type { LooksView } from '../api/types';
import { AppRoutes } from '../AppRoutes';
import { LocationProbe } from './LocationProbe';
import { PALETTES, TEMPLATES, looksPaletteOf, looksTemplateOf } from './fixtures/lookViewOf';
import { pages } from './fixtures/pages';
import { adminTranslations } from './fixtures/adminTranslations';
import { playbookEditor, playbooks } from './fixtures/playbooks';
import { adminUsers, deckPage, flatLibrary, me, profile } from './fixtures/screens';
import { templateEditor, templates } from './fixtures/templates';
import { stubApi } from './stubApi';
import { stubPagesApi } from './stubPagesApi';
import { stubPlaybooksApi } from './stubPlaybooksApi';
import { stubTemplatesApi } from './stubTemplatesApi';

// The signed-in app at a route, with names that test a phone's width: an admin's top bar, long titles without a place
// to break and long email addresses. `long: false` keeps the samples' own names.
export const LONG = 'Quarterlyplatformreliabilityandcapacityreviewforeveryone';
export const TITLE = `${LONG} and the plan for the next four quarters`;
const EMAIL = 'maximiliane.vanderbergen-oyelaran@platform-engineering.example-organisation.test';
export const admin = { ...me, name: LONG, email: EMAIL, isAdmin: true, pendingRequests: 12 };

const [deck] = flatLibrary.decks;
const [shared] = flatLibrary.sharedWithMe;
const library = {
  ...flatLibrary,
  decks: [{ ...deck, title: TITLE, subtitle: LONG }, ...flatLibrary.decks.slice(1)],
  sharedWithMe: [{ ...shared, title: TITLE, ownerName: LONG, through: LONG }],
};
const renamed = <T extends { name: string; shortName: string }>(row: T): T => ({
  ...row,
  name: TITLE,
  shortName: 'quarterly-platform-reliability-review',
});
const people = {
  ...adminUsers,
  users: adminUsers.users.map((user) => ({ ...user, name: LONG, email: EMAIL })),
};
const looks: LooksView = {
  templates: TEMPLATES.map((t) => ({ ...looksTemplateOf(t), label: TITLE })),
  palettes: PALETTES.map(looksPaletteOf),
};
const zones = [{ id: 'Europe/London', label: `(UTC+00:00) ${LONG} ${LONG}` }];

export async function openRoute(
  mount: (component: React.ReactElement, options: object) => Promise<unknown>,
  page: Page,
  path: string,
  width: number,
  long = true,
) {
  await page.setViewportSize({ width, height: 740 });
  await stubApi(page, {
    '/api/me': { json: admin },
    '/api/decks': { json: library },
    [`/api/decks/${deckPage.id}`]: { json: { ...deckPage, title: TITLE } },
    '/api/looks': { json: looks },
    '/api/admin/translations': { json: adminTranslations },
    '/api/decks/trash': {
      json: {
        decks: [
          { id: 'RestoreDeck01', title: TITLE, deletedLabel: 'Deleted 2 min ago', decksInside: [] },
        ],
      },
    },
    '/api/admin/users': { json: people },
    '/api/me/profile': {
      json: {
        ...profile,
        identity: { ...profile.identity, name: LONG, email: EMAIL },
        account: { ...profile.account, timeZones: zones },
        agents: profile.agents.map((agent) => ({ ...agent, clientName: LONG })),
      },
    },
  });
  if (!long) {
    await stubApi(page, {
      '/api/decks': { json: flatLibrary },
      '/api/admin/users': { json: adminUsers },
    });
    await stubTemplatesApi(page);
    await stubPlaybooksApi(page);
    await stubPagesApi(page);
  } else await stubLongNames(page);
  await mount(
    <LocationProbe>
      <AppRoutes />
    </LocationProbe>,
    { hooksConfig: { route: path } },
  );
}

async function stubLongNames(page: Page) {
  await stubTemplatesApi(page, {
    list: {
      json: {
        ...templates,
        mine: templates.mine.map(renamed),
        shared: templates.shared.map((row) => ({ ...renamed(row), owner: LONG })),
      },
    },
    get: { json: { ...templateEditor, name: TITLE } },
  });
  await stubPlaybooksApi(page, {
    list: {
      json: {
        ...playbooks,
        mine: playbooks.mine.map((row) => ({ ...renamed(row), purpose: LONG })),
        sharedWithMe: playbooks.sharedWithMe.map((row) => ({ ...renamed(row), owner: LONG })),
      },
    },
    get: {
      json: {
        ...playbookEditor,
        canEdit: true,
        isOwner: true,
        name: TITLE,
        parts: playbookEditor.parts.map((part) =>
          part.kind === 'page' ? { ...part, name: TITLE } : part,
        ),
      },
    },
  });
  await stubPagesApi(page, {
    list: {
      json: { ...pages, pages: pages.pages.map((row) => ({ ...renamed(row), purpose: LONG })) },
    },
  });
}

export async function inside(locator: Locator, width: number) {
  const box = await locator.boundingBox();
  expect(box!.x).toBeGreaterThanOrEqual(0);
  expect(box!.x + box!.width).toBeLessThanOrEqual(width);
}
