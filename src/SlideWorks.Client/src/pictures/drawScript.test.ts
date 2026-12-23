// @vitest-environment node
// The drawing script image_guide hands to an agent (SW-1630 C6), run by Node as the agent runs it, with a stand-in for
// Playwright: what it reads, in what order it gives it to the page, and what it reports when a file can't be drawn.
import { execFile } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { afterEach, expect, test } from 'vitest';

const SCRIPT = resolve(process.cwd(), '../SlideWorks.WebApi/Features/Images/draw.mjs');
const LOOK = { templateRef: 'talk', palette: 'ink' };

// A page whose behaviour the test picks per file name in STUB: 'error' sets data-error, 'never' never settles.
// Every call goes to the CALLS file, one JSON line each.
const stub = `
import { appendFileSync, writeFileSync } from 'node:fs';
const mode = JSON.parse(process.env.STUB ?? '{}');
const log = (entry) => appendFileSync(process.env.CALLS, JSON.stringify(entry) + '\\n');
export const chromium = {
  launch: async () => ({
    newPage: async (options) => {
      let current = '';
      return {
        goto: async (url) => log({ goto: url, options }),
        setInputFiles: async (selector, files) => {
          if (selector.includes('picture-file')) current = files.name;
          log({ input: selector, files: Array.isArray(files) ? files : { name: files.name, body: files.buffer.toString('utf8') } });
        },
        waitForSelector: async () => {
          if (mode[current] === 'never') throw Object.assign(new Error('stuck'), { name: 'TimeoutError' });
        },
        getAttribute: async () => (mode[current] === 'error' ? 'data.rows[2].label: at most 24 characters' : mode[current] === 'empty' ? '' : null),
        locator: () => ({
          boundingBox: async () => ({ width: 1680, height: 580 }),
          screenshot: async ({ path }) => writeFileSync(path, 'png'),
        }),
        close: async () => {},
      };
    },
    close: async () => {},
  }),
};
`;

let dir = '';
afterEach(() => rmSync(dir, { recursive: true, force: true }));

type Run = {
  code: number;
  out: {
    drawn: { file: string; picture: string; width: number; height: number }[];
    failed: { file: string; error: string }[];
  };
  calls: Record<string, unknown>[];
};

function setUp(files: Record<string, string>): void {
  dir = mkdtempSync(join(tmpdir(), 'draw-'));
  const playwright = join(dir, 'node_modules', 'playwright');
  mkdirSync(playwright, { recursive: true });
  writeFileSync(
    join(playwright, 'package.json'),
    JSON.stringify({ name: 'playwright', type: 'module', exports: './index.js' }),
  );
  writeFileSync(join(playwright, 'index.js'), stub);
  const picture = { url: 'http://localhost/render/picture', look: LOOK };
  writeFileSync(
    join(dir, 'draw.mjs'),
    readFileSync(SCRIPT, 'utf8').replace('__PICTURE__', () => JSON.stringify(picture)),
  );
  for (const [name, text] of Object.entries(files)) writeFileSync(join(dir, name), text);
}

function run(args: string[], stubMode: Record<string, string> = {}): Promise<Run> {
  const calls = join(dir, 'calls.log');
  writeFileSync(calls, '');
  return new Promise((done) => {
    execFile(
      process.execPath,
      [join(dir, 'draw.mjs'), ...args],
      { cwd: dir, env: { ...process.env, CALLS: calls, STUB: JSON.stringify(stubMode) } },
      (error, stdout) => {
        const code = error ? ((error as { code?: number }).code ?? 1) : 0;
        const lines = readFileSync(calls, 'utf8')
          .split('\n')
          .filter(Boolean)
          .map((l) => JSON.parse(l) as Record<string, unknown>);
        done({ code, out: JSON.parse(stdout) as Run['out'], calls: lines });
      },
    );
  });
}

const data = (extra: object = {}) =>
  JSON.stringify({ kind: 'browser', slot: 'image', data: { title: 'x', ...extra } });

test('one good file and one refused file give one PNG, one failure and exit code 1', async () => {
  setUp({ 'a.json': data(), 'b.json': data({ image: 'a/shot.png' }) });

  const { code, out } = await run([join(dir, 'a.json'), join(dir, 'b.json')]);

  expect(code).toBe(1);
  expect(out.drawn).toEqual([
    { file: join(dir, 'a.json'), picture: join(dir, 'a.png'), width: 3360, height: 1160 },
  ]);
  expect(out.failed).toEqual([
    { file: join(dir, 'b.json'), error: 'images: "a/shot.png" must be a file name with no folder' },
  ]);
  expect(readFileSync(join(dir, 'a.png'), 'utf8')).toBe('png');
});

test('an image name with a slash is refused and never read or given to the page', async () => {
  setUp({ 'b.json': data({ image: '../secret.png' }), 'secret.png': 'x' });

  const { out, calls } = await run([join(dir, 'b.json')]);

  expect(out.failed[0]?.error).toBe('images: "../secret.png" must be a file name with no folder');
  expect(calls.filter((c) => 'input' in c)).toEqual([]);
});

test('a missing image file is refused with the file it should be beside', async () => {
  setUp({ 'c.json': data({ rows: [{ image: 'gone.png' }] }) });

  const { code, out } = await run([join(dir, 'c.json')]);

  expect(code).toBe(1);
  expect(out.failed[0]?.error).toBe(`images: "gone.png" is not beside ${join(dir, 'c.json')}`);
});

test('the images reach the file input before the data file, which carries the look', async () => {
  setUp({
    'd.json': data({ image: 'one.png', deep: { image: 'two.webp' } }),
    'one.png': 'x',
    'two.webp': 'y',
  });

  const { out, calls } = await run([join(dir, 'd.json')]);

  expect(out.failed).toEqual([]);
  const inputs = calls.filter((c) => 'input' in c);
  expect(inputs.map((c) => c.input)).toEqual([
    '[data-testid="picture-images"]',
    '[data-testid="picture-file"]',
  ]);
  expect(inputs[0]?.files).toEqual([join(dir, 'one.png'), join(dir, 'two.webp')]);
  const file = inputs[1]?.files as { name: string; body: string };
  expect(file.name).toBe('d.json');
  expect(JSON.parse(file.body)).toMatchObject({ kind: 'browser', slot: 'image', look: LOOK });
  const goto = calls.find((c) => 'goto' in c);
  expect(goto?.goto).toBe('http://localhost/render/picture');
  expect(goto?.options).toMatchObject({ deviceScaleFactor: 2 });
});

test('a page that reports an error ends in failed with its words', async () => {
  setUp({ 'e.json': data() });

  const { code, out } = await run([join(dir, 'e.json')], { 'e.json': 'error' });

  expect(code).toBe(1);
  expect(out.drawn).toEqual([]);
  expect(out.failed).toEqual([
    { file: join(dir, 'e.json'), error: 'data.rows[2].label: at most 24 characters' },
  ]);
});

test('a page that never settles ends in failed', async () => {
  setUp({ 'f.json': data() });

  const { code, out } = await run([join(dir, 'f.json')], { 'f.json': 'never' });

  expect(code).toBe(1);
  expect(out.failed).toEqual([
    { file: join(dir, 'f.json'), error: 'The picture did not finish drawing in 60 seconds' },
  ]);
});

test('a file that is not JSON goes to the page as it is, for the page to refuse', async () => {
  setUp({ 'g.json': 'not json' });

  const { out, calls } = await run([join(dir, 'g.json')]);

  expect(out.failed).toEqual([]);
  expect(
    (
      calls.find((c) => (c.input as string | undefined)?.includes('picture-file'))?.files as {
        body: string;
      }
    ).body,
  ).toBe('not json');
});

test('a file whose picture would replace one of its images is refused before drawing, ignoring case', async () => {
  setUp({
    'checkout.json': data({ image: 'Checkout.PNG' }),
    'Checkout.PNG': 'original screenshot bytes',
  });

  const { code, out, calls } = await run([join(dir, 'checkout.json')]);

  expect(code).toBe(1);
  expect(out.failed).toEqual([
    {
      file: join(dir, 'checkout.json'),
      error: `images: "Checkout.PNG" would be overwritten by the finished picture. Rename ${join(dir, 'checkout.json')}.`,
    },
  ]);
  expect(readFileSync(join(dir, 'Checkout.PNG'), 'utf8')).toBe('original screenshot bytes');
  expect(calls.filter((c) => 'input' in c)).toEqual([]);
});

test('a file with a byte order mark is read as JSON and gets its look', async () => {
  setUp({ 'h.json': `\uFEFF${data()}` });

  const { out, calls } = await run([join(dir, 'h.json')]);

  expect(out.failed).toEqual([]);
  const file = calls.find((c) => (c.input as string | undefined)?.includes('picture-file'))
    ?.files as { body: string };
  expect(JSON.parse(file.body)).toMatchObject({ kind: 'browser', look: LOOK });
});

test('a page that sets an empty data-error is a failure', async () => {
  setUp({ 'i.json': data() });

  const { code, out } = await run([join(dir, 'i.json')], { 'i.json': 'empty' });

  expect(code).toBe(1);
  expect(out.drawn).toEqual([]);
  expect(out.failed).toHaveLength(1);
});

test('an image name without a picture extension is refused and never read', async () => {
  setUp({ 'j.json': data({ image: '.env' }), '.env': 'SECRET=1' });

  const { out, calls } = await run([join(dir, 'j.json')]);

  expect(out.failed[0]?.error).toBe('images: ".env" must be a png, jpg, jpeg or webp file');
  expect(calls.filter((c) => 'input' in c)).toEqual([]);
});

const NOT_DRAWN =
  'Not drawn: another file in this run has an image that its finished picture would replace. Fix that first.';

// One file's picture replacing another file's screenshot in the same run: nothing is drawn, whatever the order.
test.each([
  {
    name: 'the file that uses the image first',
    order: ['a', 'b'],
    image: 'b.png',
    other: 'b.json',
  },
  {
    name: 'the file that makes the image first',
    order: ['b', 'a'],
    image: 'b.png',
    other: 'b.json',
  },
  {
    name: 'a different case of the image name',
    order: ['a', 'b'],
    image: 'B.PNG',
    other: 'b.json',
  },
  {
    name: 'a different case of the other file',
    order: ['a', 'b'],
    image: 'b.png',
    other: 'B.json',
  },
])(
  'a picture that would replace another file’s image refuses the run: $name',
  async ({ order, image, other }) => {
    setUp({ 'a.json': data({ image }), [other]: data(), [image]: 'original screenshot bytes' });
    const files = order.map((key) => join(dir, key === 'a' ? 'a.json' : other));

    const { code, out, calls } = await run(files);

    expect(code).toBe(1);
    expect(out.drawn).toEqual([]);
    expect(calls.filter((c) => 'goto' in c || 'input' in c)).toEqual([]);
    expect(out.failed.find((f) => f.file === join(dir, 'a.json'))?.error).toBe(
      `images: "${image}" would be overwritten by the finished picture of ${join(dir, other)}. Rename ${join(dir, other)}`,
    );
    expect(out.failed.find((f) => f.file === join(dir, other))?.error).toBe(NOT_DRAWN);
    expect(readFileSync(join(dir, image), 'utf8')).toBe('original screenshot bytes');
  },
);

test('an accented name written composed in one file and decomposed in the other is the same name', async () => {
  const composed = 'café';
  const decomposed = 'café';
  setUp({
    'a.json': data({ image: `${composed}.png` }),
    [`${composed}.png`]: 'original screenshot bytes',
    [`${decomposed}.json`]: data(),
  });

  const { code, out } = await run([join(dir, 'a.json'), join(dir, `${decomposed}.json`)]);

  expect(code).toBe(1);
  expect(out.drawn).toEqual([]);
  expect(out.failed.find((f) => f.file === join(dir, 'a.json'))?.error).toBe(
    `images: "${composed}.png" would be overwritten by the finished picture of ${join(dir, `${decomposed}.json`)}. Rename ${join(dir, `${decomposed}.json`)}`,
  );
});

test('the same accented name the other way round is refused too', async () => {
  const composed = 'café';
  const decomposed = 'café';
  setUp({
    'a.json': data({ image: `${decomposed}.png` }),
    [`${decomposed}.png`]: 'original screenshot bytes',
    [`${composed}.json`]: data(),
  });

  const { out } = await run([join(dir, `${composed}.json`), join(dir, 'a.json')]);

  expect(out.drawn).toEqual([]);
  expect(out.failed).toHaveLength(2);
});

test('a refused run still names the file that would overwrite its own image, and draws nothing', async () => {
  setUp({
    'own.json': data({ image: 'own.png' }),
    'own.png': 'original screenshot bytes',
    'fine.json': data(),
  });

  const { out, calls } = await run([join(dir, 'fine.json'), join(dir, 'own.json')]);

  expect(out.drawn).toEqual([]);
  expect(calls.filter((c) => 'goto' in c)).toEqual([]);
  expect(out.failed).toEqual([
    { file: join(dir, 'fine.json'), error: NOT_DRAWN },
    {
      file: join(dir, 'own.json'),
      error: `images: "own.png" would be overwritten by the finished picture. Rename ${join(dir, 'own.json')}.`,
    },
  ]);
});

test('files whose images and pictures do not meet are all drawn', async () => {
  setUp({
    'a.json': data({ image: 'shot.png' }),
    'shot.png': 'x',
    'b.json': data(),
  });
  mkdirSync(join(dir, 'other'));
  writeFileSync(join(dir, 'other', 'shot.json'), data());

  const { code, out } = await run([
    join(dir, 'a.json'),
    join(dir, 'b.json'),
    join(dir, 'other', 'shot.json'),
  ]);

  expect(code).toBe(0);
  expect(out.failed).toEqual([]);
  expect(out.drawn).toHaveLength(3);
});
