import type { Locator, Page } from 'playwright/test';
import { expect } from '@playwright/experimental-ct-react';
import quizResultsJson from '@contracts/screens/quiz-results.json' with { type: 'json' };
import type { LooksView } from '../api/types';
import { ADMIN_BACKUPS_TEST_IDS } from '../admin/backups/testIds';
import { ADMIN_DIRECTORY_TEST_IDS } from '../admin/directory/testIds';
import { DEVICE_SIGN_IN_TEST_IDS } from '../pages/deviceSignIn/testIds';
import { TRANSLATION_LOG_TALK_TEST_IDS } from '../admin/translations/log/talk/testIds';
import { PAGES_TEST_IDS } from '../playbooks/pages/testIds';
import { PREVIEW_TEST_IDS } from '../previews/testIds';
import { preview, PREVIEW_ID, slide, stubPreviewApi } from '../previews/testing/stubPreviewApi';
import { QUIZ_RESULTS_TEST_IDS } from '../pages/quizResults/testIds';
import { RESULTS_TEST_IDS } from '../pages/results/testIds';
import { TEMPLATES_TEST_IDS } from '../templates/testIds';
import { ADMIN_USAGE_TEST_IDS } from '../usage/testIds';
import { AppRoutes } from '../AppRoutes';
import { LocationProbe } from './LocationProbe';
import { PALETTES, TEMPLATES, looksPaletteOf, looksTemplateOf } from './fixtures/lookViewOf';
import { pageEditor, pages } from './fixtures/pages';
import { adminSpeech } from './fixtures/adminSpeech';
import { adminTranslations } from './fixtures/adminTranslations';
import { deckCorrectionsView } from './fixtures/deckCorrections';
import { playbookEditor, playbooks } from './fixtures/playbooks';
import { livePresentations } from './fixtures/presenting';
import {
  adminBackups,
  adminDirectory,
  adminUsage,
  adminUsers,
  consent,
  deckPage,
  decksLibrary,
  flatLibrary,
  me,
  profile,
} from './fixtures/screens';
import { talk as talkSample, talkList } from './fixtures/talkResults';
import { layoutReview, templateEditor, templates } from './fixtures/templates';
import { translationLog } from './fixtures/translationLog';
import { translationLogTalk } from './fixtures/translationLogTalk';
import { translationsSample } from './fixtures/translationsView';
import { deckId, stubRemote } from './remoteLive';
import { stubApi } from './stubApi';
import { stubPagesApi } from './stubPagesApi';
import { stubPlaybooksApi } from './stubPlaybooksApi';
import { stubTemplateAssets } from './stubTemplateAssets';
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
  // Stubs of the page's own, registered last, so they win.
  stubs?: (page: Page) => Promise<unknown>,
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
  await stubs?.(page);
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

// Every string under one of these keys, at any depth, becomes a long one.
const NAMES =
  /^(name|title|deckTitle|label|clientName|owner|ownerName|subtitle|question|hostLabel|heard|meant)$/i;
function lengthen<T>(value: T, key = ''): T {
  if (typeof value === 'string') return (NAMES.test(key) ? TITLE : value) as T;
  if (Array.isArray(value)) return value.map((item) => lengthen(item, key)) as T;
  if (value === null || typeof value !== 'object') return value;
  return Object.fromEntries(
    Object.entries(value).map(([k, v]) => [k, lengthen(v, k)]),
  ) as unknown as T;
}
const many = <T,>(rows: T[], count = 30): T[] =>
  Array.from({ length: count }, (_, i) => rows[i % rows.length]);

// Folders, pins, a family and shared rows among own ones, with names that have nowhere to break.
export const grouped = {
  ...decksLibrary,
  folders: decksLibrary.folders.map((folder) => ({ ...folder, name: LONG })),
  decks: decksLibrary.decks.map((row) => ({ ...row, title: TITLE, subtitle: LONG })),
  sharedWithMe: decksLibrary.sharedWithMe.map((row) => ({
    ...row,
    title: TITLE,
    ownerName: LONG,
    through: LONG,
  })),
};

const json = (body: Record<string, unknown>) => (page: Page) =>
  stubApi(
    page,
    Object.fromEntries(Object.entries(body).map(([path, value]) => [path, { json: value }])),
  );

const talk = lengthen(translationLogTalk());
talk.lines = many(talk.lines).map((line, i) => ({
  ...line,
  seq: i + 1,
  heard: `${LONG}${LONG}`,
  cleaned: `${LONG}${LONG}`,
  deliveries: line.deliveries.map((d) => ({ ...d, text: `${LONG}${LONG}`, model: LONG })),
}));

const speech = adminSpeech();
const log = lengthen(translationLog());
const translationsStubs = json({
  '/api/admin/speech': lengthen({ ...speech, latency: many(speech.latency) }),
  '/api/admin/translation-log': { ...log, talks: many(log.talks) },
});

async function remote(page: Page) {
  await stubRemote(page, true);
  await json({ '/api/me': admin })(page);
}

async function quizResults(page: Page) {
  const list = lengthen(quizResultsJson.list);
  const run = lengthen(quizResultsJson.run);
  const path = `/api/decks/${deckPage.id}/quiz-results`;
  await json({ [path]: list })(page);
  await page.route(`**${path}/*`, (call) =>
    call.fulfill({
      json: { ...run, people: many(run.people).map((p, i) => ({ ...p, place: i + 1 })) },
    }),
  );
}

async function results(page: Page) {
  const list = lengthen(talkList);
  const path = `/api/decks/${deckPage.id}/results`;
  // With a picture on each card that has a slide.
  const slides = talkSample.questions.map((question, i) => ({
    ...deckPage.slides[i % deckPage.slides.length],
    id: question.slideId ?? question.id,
  }));
  await json({
    [path]: list,
    [`${path}/${list.talks[0].id}`]: lengthen(talkSample),
    [`/api/decks/${deckPage.id}`]: { ...deckPage, slides },
  })(page);
}

async function layoutStubs(page: Page) {
  await stubTemplatesApi(page, {
    get: { json: { ...templateEditor, name: TITLE } },
  });
  await stubTemplateAssets(page, templateEditor.id);
}

const pageStubs = (page: Page) =>
  stubPagesApi(page, {
    get: { json: { ...pageEditor, name: TITLE, purpose: LONG, visibility: 'private' } },
  });

const at = (id: string) => `[data-testid="${id}"]`;

export type Swept = {
  // The path as AppRoutes.tsx has it.
  route: string;
  url: string;
  // What shows once the page has loaded.
  ready: string;
  // What tells two entries for one route apart.
  variant?: string;
  stubs?: (page: Page) => Promise<unknown>;
  open?: (page: Page) => Promise<unknown>;
};

export const SWEEP: Swept[] = [
  { route: '/decks', url: '/decks', ready: at('deck-row') },
  {
    route: '/decks',
    url: '/decks',
    variant: 'folders and families',
    ready: 'tr[data-deck-id]',
    stubs: json({ '/api/decks': grouped }),
    open: (page) => page.getByTestId('family-toggle').click(),
  },
  { route: '/decks/trash', url: '/decks/trash', ready: at('deleted-deck-row') },
  {
    route: '/decks/:id',
    url: `/decks/${deckPage.id}`,
    ready: at('deck-present'),
    stubs: json({
      [`/api/decks/${deckPage.id}/translations`]: lengthen(translationsSample),
      [`/api/decks/${deckPage.id}/corrections`]: lengthen(deckCorrectionsView()),
    }),
  },
  {
    route: '/decks/:id/quiz-results',
    url: `/decks/${deckPage.id}/quiz-results`,
    ready: at(QUIZ_RESULTS_TEST_IDS.talk),
    stubs: quizResults,
  },
  {
    route: '/decks/:id/results',
    url: `/decks/${deckPage.id}/results`,
    ready: at(RESULTS_TEST_IDS.card),
    stubs: results,
  },
  // A phone is sent from here to the remote; a tablet gets the presenter window.
  {
    route: '/decks/:id/present',
    url: `/decks/${deckId}/present`,
    ready: `${at('speaker-next')}, ${at('presenter-now')}`,
    stubs: remote,
  },
  {
    route: '/decks/:id/present',
    url: `/decks/${deckId}/present?window=1`,
    variant: '?window=1',
    ready: at('presenter-now'),
    stubs: remote,
  },
  {
    route: '/remote',
    url: '/remote',
    ready: at('remote-live-card'),
    stubs: json({
      '/api/presentations': { presentations: many(lengthen(livePresentations()).presentations, 8) },
    }),
  },
  { route: '/remote/:id', url: `/remote/${deckId}`, ready: at('speaker-next'), stubs: remote },
  { route: '/templates', url: '/templates', ready: 'table[aria-label="Templates"]' },
  {
    route: '/templates/:id/edit',
    url: `/templates/${templateEditor.id}/edit`,
    ready: '[role="tab"]',
  },
  {
    route: '/templates/:id/layouts/:name',
    url: `/templates/${templateEditor.id}/layouts/${layoutReview.name}`,
    ready: `${at(TEMPLATES_TEST_IDS.layoutReviewPage)} h1`,
    stubs: layoutStubs,
  },
  { route: '/playbooks', url: '/playbooks', ready: 'table[aria-label="Playbooks"]' },
  { route: '/playbooks/pages', url: '/playbooks/pages', ready: 'table[aria-label="Pages"]' },
  {
    route: '/playbooks/pages/new',
    url: '/playbooks/pages/new',
    ready: `${at(PAGES_TEST_IDS.editorPage)} input`,
  },
  {
    route: '/playbooks/pages/:id',
    url: `/playbooks/pages/${pageEditor.id}`,
    ready: `${at(PAGES_TEST_IDS.editorPage)} input`,
    stubs: pageStubs,
  },
  {
    route: '/previews/:id',
    url: `/previews/${PREVIEW_ID}`,
    ready: at(PREVIEW_TEST_IDS.summary),
    stubs: (page) =>
      stubPreviewApi(page, [
        preview(
          Array.from({ length: 30 }, (_, i) =>
            slide(i + 1, TITLE, i % 2 ? 'refused' : 'drawn', {
              notes: LONG,
              warnings: [LONG],
              error: i % 2 ? LONG : undefined,
            }),
          ),
          { pageName: TITLE },
        ),
      ]),
  },
  { route: '/playbooks/:id', url: `/playbooks/${playbookEditor.id}`, ready: 'li.panel' },
  { route: '/pb/:id', url: `/pb/${playbookEditor.id}`, ready: 'li.panel' },
  { route: '/profile', url: '/profile', ready: at('profile-time-zone') },
  { route: '/admin/users', url: '/admin/users', ready: at('admin-user-row') },
  { route: '/admin/translations', url: '/admin/translations', ready: 'table' },
  {
    route: '/admin/translations',
    url: '/admin/translations?tab=try',
    variant: 'Try it',
    ready: at('admin-translations-try-tab'),
  },
  {
    route: '/admin/translations',
    url: '/admin/translations?tab=speech',
    variant: 'Speech to text',
    ready: `#admin-translations-panel-speech table`,
    stubs: translationsStubs,
  },
  {
    route: '/admin/translations',
    url: '/admin/translations?tab=log',
    variant: 'Translation log',
    ready: `#admin-translations-panel-log table`,
    stubs: translationsStubs,
  },
  {
    route: '/admin/translations/log/:runId',
    url: `/admin/translations/log/${talk.runId}`,
    ready: at(TRANSLATION_LOG_TALK_TEST_IDS.title),
    stubs: json({ [`/api/admin/translation-log/${talk.runId}`]: talk }),
  },
  {
    route: '/admin/directory',
    url: '/admin/directory',
    ready: at(ADMIN_DIRECTORY_TEST_IDS.page) + ' table',
    stubs: json({
      '/api/admin/directory': {
        ...adminDirectory,
        state: 'ok',
        name: TITLE,
        runs: many(adminDirectory.runs, 12).map((run) => ({
          ...run,
          teams: TITLE,
          message: LONG,
        })),
      },
    }),
  },
  {
    route: '/admin/usage',
    url: '/admin/usage',
    ready: at(ADMIN_USAGE_TEST_IDS.toggle),
    stubs: json({
      '/api/admin/usage': { ...adminUsage, collector: `https://${LONG}.test/v1/findings` },
    }),
  },
  {
    route: '/admin/backups',
    url: '/admin/backups',
    ready: at(ADMIN_BACKUPS_TEST_IDS.page) + ' table',
    stubs: json({
      '/api/admin/backups': {
        ...adminBackups,
        detail: LONG,
        files: { included: false, note: LONG },
        runs: many(adminBackups.runs, 12).map((run) => ({ ...run, by: TITLE, message: LONG })),
      },
    }),
  },
  {
    route: '/oauth/consent',
    url: '/oauth/consent?request=req_123',
    ready: at('consent-allow'),
    stubs: json({
      '/api/oauth/consent/req_123': { ...consent, clientName: LONG, returnsTo: `${LONG}.test:80` },
    }),
  },
  {
    route: '/app/sign-in',
    url: `/app/sign-in?challenge=E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM&state=Zm9vYmFyYmF6cXV4MTIz&device=${LONG}`,
    ready: at(DEVICE_SIGN_IN_TEST_IDS.heading),
  },
];

// Visible buttons, links and fields that reach past the screen's edge, outside a box made to scroll sideways.
export const cutOffControls = (page: Page) =>
  page.evaluate(() => {
    const screen = document.documentElement.clientWidth;
    const scrolls = /(^|[\s:])overflow(-x)?-(auto|scroll)(\s|$)/;
    return [
      ...document.querySelectorAll(
        'a[href], button, input, select, textarea, [role="button"], [role="tab"]',
      ),
    ].flatMap((control) => {
      if (!control.checkVisibility({ visibilityProperty: true, opacityProperty: true })) return [];
      const { left, right, width, height } = control.getBoundingClientRect();
      // Text for screen readers only.
      if (width <= 1 || height <= 1) return [];
      const over = Math.max(-left, right - screen);
      if (over <= 0.5) return [];
      for (let box = control.parentElement; box; box = box.parentElement) {
        if (
          scrolls.test(box.getAttribute('class') ?? '') &&
          box.getBoundingClientRect().right <= screen + 0.5
        )
          return [];
      }
      const name = control.getAttribute('aria-label') ?? control.textContent ?? '';
      return [`${control.tagName.toLowerCase()} "${name.slice(0, 40)}" by ${Math.round(over)} px`];
    });
  });
