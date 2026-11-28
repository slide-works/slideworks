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
// "join/[code]", "(signed-in)"). The names come from the files under app/, so a new route is covered without editing this.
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

const routes: [string, RenderAppOptions][] = [
  ['home', { url: links.home(), api: fakeApi() }],
  [
    'join',
    {
      url: links.join('123456'),
      api: fakeApi({ 'GET /api/join/123456': { status: 200, body: aJoinSummary() } }),
    },
  ],
  ['sign in', { url: links.signIn(), api: fakeApi() }],
  ['talks', { url: links.talks(), api: signedInApi(), signedIn }],
  ['talk', { url: links.talk('d1'), api: signedInApi(), signedIn }],
  ['account', { url: links.account(), api: signedInApi(), signedIn }],
];

describe('screen headers', () => {
  // Join and Talk connect to the hub as they mount.
  beforeEach(() => {
    fakeHub();
  });

  it('route names come from app/', () => {
    expect(routeNames).toContain('talk/[id]');
    expect(routeNames).toContain('(signed-in)');
  });

  it.each(routes)('%s shows no route name as a header title', async (_name, options) => {
    await renderApp(options);

    const titles = shownHeaderTitles();
    expect(
      titles.filter((title) => routeNames.has(title) || looksLikeARouteName.test(title)),
    ).toEqual([]);
  });

  it.each(routes.filter(([name]) => name !== 'home'))(
    '%s shows a header',
    async (_name, options) => {
      await renderApp(options);

      expect(shownHeaderTitles().length).toBeGreaterThan(0);
    },
  );
});
