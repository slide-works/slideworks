// Takes the pictures: every scene of every area at every size, in Chromium set up as a phone. A scene that can't reach
// its state is listed as missed and the run goes on. Started by ./run, which owns the app.
import { mkdir, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { parseArgs } from 'node:util';
import { client, headersOf, PEOPLE } from './client.mjs';
import { seed } from './seed.mjs';
import { stubAdmin } from './stubs.mjs';
import { sheets } from './sheets.mjs';
import { talk } from './talk.mjs';
import decks from './scenes/decks.mjs';
import presenting from './scenes/presenting.mjs';
import guests from './scenes/guests.mjs';
import playbooks from './scenes/playbooks.mjs';
import templates from './scenes/templates.mjs';
import accountAdmin from './scenes/account-admin.mjs';

const AREAS = { decks, presenting, guests, playbooks, templates, 'account-admin': accountAdmin };

const { values } = parseArgs({
  options: {
    base: { type: 'string' },
    out: { type: 'string' },
    root: { type: 'string' },
    only: { type: 'string', multiple: true },
    size: { type: 'string', multiple: true },
  },
});
const areas = values.only ?? Object.keys(AREAS);
const sizes = (values.size ?? ['360x740', '740x360']).map((size) => {
  const [width, height] = size.split('x').map(Number);
  return { width, height, label: size };
});

const { chromium } = createRequire(`${values.root}/src/SlideWorks.Client/package.json`)(
  'playwright',
);
// The signals are handled here, so the browser is closed before the process goes.
const browser = await chromium.launch({
  handleSIGINT: false,
  handleSIGTERM: false,
  handleSIGHUP: false,
});
for (const [signal, code] of [
  ['SIGINT', 130],
  ['SIGTERM', 143],
  ['SIGHUP', 129],
]) {
  process.once(signal, () => {
    void browser.close().finally(() => process.exit(code));
  });
}

const app = client(values.base);
console.log('seeding');
const data = await seed({ app, root: values.root });
for (const problem of data.problems) console.log(`seed problem: ${problem}`);

const missed = [];
const wide = [];
let taken = 0;

// One browser context at a phone's size: signed in as a person, or a guest's with no header at all.
async function phone(size, person) {
  const context = await browser.newContext({
    viewport: { width: size.width, height: size.height },
    isMobile: true,
    hasTouch: true,
    reducedMotion: 'reduce',
    ...(person ? { extraHTTPHeaders: headersOf(person) } : {}),
  });
  context.setDefaultTimeout(8000);
  const page = await context.newPage();
  if (person) {
    await page.goto(`${values.base}/signin`);
    await stubAdmin(page, values.root);
  }
  return { context, page };
}

// Chromium stops emulating touch after a full-page picture: without this, what comes after is drawn as with a mouse.
async function touchAgain(page) {
  const cdp = await page.context().newCDPSession(page);
  for (const enabled of [false, true])
    await cdp.send('Emulation.setTouchEmulationEnabled', { enabled });
}

for (const size of sizes) {
  for (const area of areas) {
    const folder = `${values.out}/${size.label}/${area}`;
    await mkdir(folder, { recursive: true });
    const pictures = [];
    const contexts = [];
    const open = async (person, held = size) => {
      const made = await phone(held, person);
      contexts.push(made.context);
      return made.page;
    };
    const upright =
      area === 'presenting'
        ? { width: Math.min(size.width, size.height), height: Math.max(size.width, size.height) }
        : size;
    const live = talk({ app, data, base: values.base, open, upright });
    let scene;

    for (scene of AREAS[area]) {
      const name = `${area}/${scene.name} ${size.label}`;
      let page;
      // `full` takes the whole length of the page. A guest's page has bars fixed over its foot, which a full-length picture
      // would put in the middle, so `ends` takes the screen at the top and, when the page scrolls, at the bottom.
      const shot = async (suffix, { of = page, full = false, ends = false } = {}) => {
        const stem = `${folder}/${scene.name}${suffix ? `-${suffix}` : ''}`;
        const path = `${stem}.png`;
        await settle(of);
        // innerWidth grows with whatever spills out on a phone, so compare with the screen's own width.
        const spill = await of.evaluate(
          (width) => document.documentElement.scrollWidth - width,
          of.viewportSize().width,
        );
        if (spill > 0)
          wide.push(`${area}/${scene.name}${suffix ? `-${suffix}` : ''} ${size.label}: ${spill}px`);
        await of.screenshot({ path, fullPage: full, animations: 'disabled', timeout: 20000 });
        if (full) await touchAgain(of);
        pictures.push(path);
        taken++;
        if (!ends) return;
        const scrolled = await of.evaluate(() => {
          scrollTo(0, document.documentElement.scrollHeight);
          return scrollY > 0;
        });
        if (!scrolled) return;
        await of.screenshot({ path: `${stem}-end.png`, animations: 'disabled' });
        await of.evaluate(() => scrollTo(0, 0));
        pictures.push(`${stem}-end.png`);
        taken++;
      };
      try {
        page = await open(PEOPLE.presenter);
        const t = {
          page,
          data,
          app,
          size,
          base: values.base,
          live,
          open,
          shot,
          id: (testId) => page.getByTestId(testId),
          go: async (path) => {
            await page.goto(`${values.base}${path}`);
            await settle(page);
          },
        };
        await scene.run(t);
        console.log(`ok ${name}`);
      } catch (error) {
        const why = error.message.split('\n').slice(0, 12).join(' ').slice(0, 900);
        missed.push(`${name}: ${why}`);
        console.log(`missed ${name}: ${why}`);
        // What was on screen when it gave up, to tell a wrong scene from a fault in the app.
        const open = browser.contexts().flatMap((context) => context.pages());
        for (const [i, left] of open.entries()) {
          await left
            .screenshot({ path: `${folder}/${scene.name}-missed-${i + 1}.png` })
            .catch(() => {});
        }
      }
      // The scene's own page goes; the talk's remote and guest stay for the scenes after it.
      await page?.context().close();
    }
    await live.end().catch((error) => console.log(`could not end the talk: ${error.message}`));
    for (const context of contexts) await context.close();
    await sheets({
      browser,
      size,
      pictures,
      folder: `${values.out}/sheets`,
      name: `${area}-${size.label}`,
    });
  }
}
await browser.close();

async function settle(page) {
  await page.waitForLoadState('networkidle', { timeout: 5000 }).catch(() => {});
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
}

const report = [
  `pictures: ${taken}`,
  '',
  `missed scenes (${missed.length}):`,
  ...missed,
  '',
  `seed problems (${data.problems.length}):`,
  ...data.problems,
  '',
  `wider than the screen (${wide.length}):`,
  ...wide,
  '',
].join('\n');
await writeFile(`${values.out}/report.txt`, report);
// The counts for ./run's summary line.
await writeFile(
  `${values.out}/counts`,
  `pictures=${taken} missed=${missed.length} seed_problems=${data.problems.length}\n`,
);
