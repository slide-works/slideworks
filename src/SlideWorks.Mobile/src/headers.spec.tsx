import { readdirSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { screen } from 'expo-router/testing-library';
import { links } from './links';
import { aJoinSummary } from './test-support/builders';
import { fakeApi } from './test-support/fakeApi';
import { fakeHub } from './test-support/fakeHub';
import { renderApp, type RenderAppOptions } from './test-support/renderApp';
import { signedInApi } from './test-support/signedInApi';

// Every screen's native header shows a title of its own, never expo-router's fallback, the route's name ("index",
// "join/[code]", "(signed-in)"). The routes come from the files under app/, and a route with no case below fails the
// test, so a new route cannot go without a title.
const appDir = resolve(__dirname, '../app');
const routeNames = new Set(
  readdirSync(appDir, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile() && !/^[_+]/.test(entry.name))
    .flatMap((entry) => {
      const path = relative(appDir, join(entry.parentPath, entry.name)).replace(/\.tsx?$/, '');
      // A group layout names its screens relative to the group: "(signed-in)/talk/[id]" is "talk/[id]" there.
      const inGroup = path.replace(/^(\([^)]+\)\/)+/, '');
      const groups = path.match(/\([^)]+\)/g) ?? [];
      return [path, inGroup, ...groups];
    }),
);
// Every leaf route (a screen file, not a layout or a "+" file), as its path under app/ without the extension.
const leafRoutes = readdirSync(appDir, { recursive: true, withFileTypes: true })
  .filter((entry) => entry.isFile() && !/^[_+]/.test(entry.name))
  .map((entry) => relative(appDir, join(entry.parentPath, entry.name)).replace(/\.tsx?$/, ''))
  .sort();
const looksLikeARouteName = /\[|^\(|\/|^index$/;

const origin = 'https://slideworks.app';
const signedIn = { origin, email: 'sam@example.com', secret: 'swd_secret' };

// The shape screen.toJSON() returns (react-test-renderer's JSON, whose types the app doesn't depend on).
type RenderedNode = {
  type: string;
  props: Record<string, unknown>;
  children: (RenderedNode | string)[] | null;
};

// The title of each header the screen stack shows (react-native-screens' header config, which Jest renders as a node).
function shownHeaderTitles(): string[] {
  const titles: string[] = [];
  const walk = (node: RenderedNode | RenderedNode[] | string | null) => {
    if (node === null || typeof node === 'string') return;
    if (Array.isArray(node)) return node.forEach(walk);
    if (node.type === 'RNSScreenStackHeaderConfig' && node.props.hidden !== true)
      titles.push(String(node.props.title));
    node.children?.forEach(walk);
  };
  walk(screen.toJSON() as RenderedNode | RenderedNode[] | null);
  return titles;
}

// [route file under app/, name, how to render it]
const routes: [string, string, RenderAppOptions][] = [
  ['index', 'home', { url: links.home(), api: fakeApi() }],
  [
    'join/[code]',
    'join',
    {
      url: links.join('123456'),
      api: fakeApi({ 'GET /api/join/123456': { status: 200, body: aJoinSummary() } }),
    },
  ],
  ['sign-in', 'sign in', { url: links.signIn(), api: fakeApi() }],
  ['(signed-in)/talks', 'talks', { url: links.talks(), api: signedInApi(), signedIn }],
  ['(signed-in)/talk/[id]', 'talk', { url: links.talk('d1'), api: signedInApi(), signedIn }],
  ['(signed-in)/account', 'account', { url: links.account(), api: signedInApi(), signedIn }],
  ['pair', 'pair', { url: links.pair(), api: fakeApi() }],
  ['scan', 'scan', { url: links.scanJoin(), api: fakeApi() }],
  [
    '(signed-in)/speech-models',
    'speech models',
    { url: links.speechModels(), api: signedInApi(), signedIn },
  ],
];
const cases = routes.map(([, name, options]) => [name, options] as const);
// Home and Speaker mode draw their own top (D3), so they show no native header; Talks redirects to Home. Join is the
// guest WebView, full screen.
const noHeader = ['home', 'talks', 'talk', 'join'];

describe('screen headers', () => {
  // Join and Talk connect to the hub as they mount.
  beforeEach(() => {
    fakeHub();
  });

  it('has a case for every route under app/', () => {
    expect(leafRoutes.length).toBeGreaterThan(0);
    expect(routes.map(([file]) => file).sort()).toEqual(leafRoutes);
  });

  it('route names come from app/', () => {
    expect(routeNames).toContain('talk/[id]');
    expect(routeNames).toContain('(signed-in)');
  });

  it.each(cases)('%s shows no route name as a header title', async (_name, options) => {
    await renderApp(options);

    const titles = shownHeaderTitles();
    expect(
      titles.filter((title) => routeNames.has(title) || looksLikeARouteName.test(title)),
    ).toEqual([]);
  });

  it.each(cases.filter(([name]) => !noHeader.includes(name)))(
    '%s shows a header',
    async (_name, options) => {
      await renderApp(options);

      expect(shownHeaderTitles().length).toBeGreaterThan(0);
    },
  );

  it.each(cases.filter(([name]) => noHeader.includes(name)))(
    '%s shows no header title',
    async (_name, options) => {
      await renderApp(options);

      expect(shownHeaderTitles()).toEqual([]);
    },
  );
});
