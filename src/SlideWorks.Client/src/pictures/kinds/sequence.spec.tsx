import { test, expect } from '@playwright/experimental-ct-react';
import type { Page } from 'playwright/test';
import { AppRoutes } from '../../AppRoutes';
import { sampleDeck } from '../../test-support/fixtures/screens';
import { stubApi } from '../../test-support/stubApi';
import palettes from '@contracts/palettes.json' with { type: 'json' };
import type { Actor, Message, SequenceData } from './sequence/types';

const ROUTE = '/render/picture#token=api-token&template=talk&version=0';
const SESSION = '/api/render/draft%3Atalk%400/session';

// The guide's own sample, so the guide cannot drift from what is drawn.
interface Fs {
  readFileSync(path: string, encoding: 'utf8'): string;
}
const fs = (
  globalThis as unknown as { process: { getBuiltinModule(id: 'node:fs'): Fs } }
).process.getBuiltinModule('node:fs');
const guide = fs.readFileSync('../contracts/pictures/sequence.md', 'utf8');
const sample = JSON.parse(/```json\n([\s\S]*?)\n```/.exec(guide)![1]) as {
  slot: string;
  data: SequenceData;
};

const fileOf = (overrides: Record<string, unknown> = {}, data: Partial<SequenceData> = {}) => ({
  name: 'picture.json',
  mimeType: 'application/json',
  buffer: Buffer.from(
    JSON.stringify({
      ...sample,
      look: sampleDeck.look,
      ...overrides,
      data: { ...sample.data, ...data },
    }),
  ),
});

const midnightLook = () => ({
  ...sampleDeck.look,
  palette: {
    ...sampleDeck.look.palette,
    tokens: palettes.palettes.find((p) => p.name === 'midnight')!.tokens,
  },
});

async function draw(
  mount: Parameters<Parameters<typeof test>[2]>[0]['mount'],
  page: Page,
  file: ReturnType<typeof fileOf>,
) {
  await stubApi(page, { [SESSION]: { json: {} } });
  await mount(<AppRoutes />, { hooksConfig: { route: ROUTE } });
  await page.getByTestId('picture-file').setInputFiles(file);
  await expect(page.getByTestId('picture-page')).toHaveAttribute('data-settled', 'true');
  return page.getByTestId('picture');
}

const noError = (page: Page) =>
  expect(page.getByTestId('picture-page')).not.toHaveAttribute('data-error', /.*/);

// A picture that must be drawn: a screenshot of a refusal would pass as a picture.
async function drawn(
  mount: Parameters<Parameters<typeof test>[2]>[0]['mount'],
  page: Page,
  file: ReturnType<typeof fileOf>,
) {
  const picture = await draw(mount, page, file);
  await noError(page);
  await expect(picture.getByRole('figure')).toHaveAttribute('data-drawing', 'done');
  return picture;
}

const distance = (a: string, b: string) => {
  const [p, q] = [a, b].map((hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)));
  return Math.hypot(p![0]! - q![0]!, p![1]! - q![1]!, p![2]! - q![2]!);
};

// Names that are as wide as letters get, to test the widest data.
const WIDE = 'WWWWWWWWWWWWWWWWWWWW';
const actors = (n: number, label: (i: number) => string = (i) => `Actor ${i + 1}`): Actor[] =>
  Array.from({ length: n }, (_, i) => ({ id: `a${i}`, label: label(i) }));
const pingPong = (n: number, text: (i: number) => string = (i) => `Message ${i + 1}`): Message[] =>
  Array.from({ length: n }, (_, i) => ({
    from: `a${i % 2}`,
    to: `a${(i + 1) % 2}`,
    text: text(i),
    kind: i % 2 === 0 ? ('call' as const) : ('reply' as const),
  }));
const twelve = (): Partial<SequenceData> => ({
  actors: sample.data.actors,
  messages: Array.from({ length: 12 }, (_, i) => {
    const from = sample.data.actors[i % 4]!.id;
    const to = sample.data.actors[(i % 4) + 1]!.id;
    return i % 2 === 0
      ? { from, to, text: `Request number ${i + 1} to the next one`, highlight: i === 4 }
      : { from: to, to: from, text: `Answer ${i + 1}`, kind: 'reply' as const };
  }),
});
const crossing = (): Partial<SequenceData> => ({
  actors: actors(5),
  messages: [
    {
      from: 'a0',
      to: 'a4',
      text: 'A request of forty characters long.'.padEnd(40, '.'),
      highlight: true,
    },
    { from: 'a4', to: 'a1', text: 'The answer comes back', kind: 'reply' },
    { from: 'a2', to: 'a2', text: 'Check it twice' },
  ],
});
// Six actors with names of 20 characters, and twelve messages of 40.
const fullest = (label: (i: number) => string): Partial<SequenceData> => ({
  actors: actors(6, label),
  messages: Array.from({ length: 12 }, (_, i) => ({
    from: `a${i % 5}`,
    to: `a${(i % 5) + 1}`,
    text: 'M'.repeat(i % 2 === 0 ? 40 : 30),
  })),
});
// Six actors with ordinary names and twelve ordinary messages, as an author would write them.
const ordinarySix = (): Partial<SequenceData> => {
  const names = ['Web app', 'Gateway', 'Orders', 'Payments', 'Inventory', 'Database'];
  const route = [
    [0, 1, 'Place an order'],
    [1, 2, 'Create the order'],
    [2, 4, 'Check the stock'],
    [4, 5, 'Read the stock'],
    [5, 4, 'Stock levels', 'reply'],
    [4, 2, 'In stock', 'reply'],
    [2, 3, 'Take the payment'],
    [2, 3, 'Charge the card'],
    [3, 2, 'Payment taken', 'reply'],
    [2, 5, 'Save the order', 'async'],
    [2, 1, 'Order created', 'reply'],
    [1, 0, 'Show the receipt', 'reply'],
  ] as const;
  return {
    actors: names.map((label, i) => ({ id: `a${i}`, label })),
    messages: route.map(([from, to, text, kind], i) => ({
      from: `a${from}`,
      to: `a${to}`,
      text,
      ...(kind === undefined ? {} : { kind }),
      ...(i === 6 ? { highlight: true } : {}),
    })),
  };
};

test('sequence picture draws the guide sample with its actors and messages as given', async ({
  mount,
  page,
}) => {
  const picture = await draw(mount, page, fileOf());

  await noError(page);
  await expect(picture.getByRole('figure')).toHaveAttribute('data-drawing', 'done');
  await expect(picture.getByRole('figure')).toHaveAccessibleName(
    'Sequence diagram of 5 actors and 9 messages',
  );
  const cards = await picture.locator('[data-actor]').allInnerTexts();
  expect(cards).toEqual(sample.data.actors.map((a) => a.label));
  const texts = await picture.locator('[data-message-text]').allInnerTexts();
  expect(texts).toEqual(sample.data.messages.map((m) => m.text));
  const words = picture.locator('figcaption');
  await expect(words).toContainText(
    'Message 5: from Rates to Supplier API, call, highlighted: Ask for a live price.',
  );
  await expect(words).toContainText(
    'Message 6: from Supplier API to Rates, reply: Price, after 900 ms.',
  );
});

test('sequence picture puts every head on the lifeline of the actor it goes to', async ({
  mount,
  page,
}) => {
  const picture = await draw(mount, page, fileOf({}, crossing()));

  await noError(page);
  const found = await picture.evaluate((root) => {
    const box = (el: Element) => el.getBoundingClientRect();
    const here = box(root);
    return [...root.querySelectorAll('[data-message]')].map((g) => {
      const head = box(g.querySelector('[data-head]')!);
      return {
        index: Number(g.getAttribute('data-message')),
        left: head.left - here.left,
        right: head.right - here.left,
        bars: [...root.querySelectorAll('[data-bar]')].map((b) => ({
          actor: Number(b.getAttribute('data-bar')),
          left: box(b).left - here.left,
          right: box(b).right - here.left,
        })),
        lifelines: [...root.querySelectorAll('[data-lifeline]')].map(
          (l) => box(l).left - here.left + box(l).width / 2,
        ),
      };
    });
  });
  const goes = [
    { to: 4, from: 0 },
    { to: 1, from: 4 },
  ];
  for (const [i, { to, from }] of goes.entries()) {
    const m = found[i]!;
    const bar = m.bars.find((b) => b.actor === to)!;
    expect(Math.abs(m.lifelines[to]! - (bar.left + bar.right) / 2)).toBeLessThan(0.6);
    // Left to right the head's right side meets the bar's left side, right to left its left side meets the bar's right.
    if (to > from) expect(Math.abs(m.right - bar.left)).toBeLessThan(1.5);
    else expect(Math.abs(m.left - bar.right)).toBeLessThan(1.5);
  }
});

test('sequence picture draws a reply dashed, a call and an async message solid, and async with an open head', async ({
  mount,
  page,
}) => {
  const picture = await draw(mount, page, fileOf());

  const lines = await picture.locator('[data-message]').evaluateAll((groups) =>
    groups.map((g) => ({
      kind: g.getAttribute('data-kind'),
      dash: g.querySelector('[data-line]')!.getAttribute('stroke-dasharray'),
      head: g.querySelector('[data-head]')!.getAttribute('data-head-style'),
    })),
  );
  expect(lines).toEqual(
    sample.data.messages.map((m) => ({
      kind: m.kind ?? 'call',
      dash: m.kind === 'reply' ? '9 8' : null,
      head: m.kind === 'async' ? 'open' : 'filled',
    })),
  );
});

test('sequence picture draws a message to itself as a loop with its text beside it', async ({
  mount,
  page,
}) => {
  const picture = await draw(mount, page, fileOf({}, crossing()));

  await noError(page);
  const self = picture.locator('[data-message="2"]');
  const [loop, text, bar] = [
    await self.locator('[data-line]').boundingBox(),
    await picture.locator('[data-message-text="2"]').boundingBox(),
    await picture.locator('[data-bar="2"]').boundingBox(),
  ];
  expect(loop!.height).toBeGreaterThan(20);
  expect(loop!.x).toBeGreaterThanOrEqual(bar!.x + bar!.width - 3);
  expect(text!.x).toBeGreaterThan(loop!.x + loop!.width);
});

for (const palette of palettes.palettes) {
  test(`sequence picture draws a highlighted arrow and its text in the accent of the ${palette.name} palette, not in good or bad`, async ({
    mount,
    page,
  }) => {
    const look = {
      ...sampleDeck.look,
      palette: { ...sampleDeck.look.palette, tokens: palette.tokens },
    };
    const picture = await drawn(mount, page, fileOf({ look }, crossing()));

    const read = await picture.evaluate((root) => {
      const context = document.createElement('canvas').getContext('2d', {
        willReadFrequently: true,
      })!;
      const hex = (colour: string) => {
        context.clearRect(0, 0, 1, 1);
        context.fillStyle = colour;
        context.fillRect(0, 0, 1, 1);
        const [r, g, b] = context.getImageData(0, 0, 1, 1).data;
        return `#${[r, g, b].map((n) => n.toString(16).padStart(2, '0')).join('')}`;
      };
      const style = getComputedStyle(root);
      const token = (name: string) => hex(style.getPropertyValue(`--sw-${name}`).trim());
      const stroke = (i: number) =>
        hex(root.querySelector(`[data-message="${i}"]`)!.getAttribute('stroke')!);
      const text = (i: number) =>
        hex(getComputedStyle(root.querySelector(`[data-message-text="${i}"]`)!).color);
      const head = (i: number) =>
        hex(root.querySelector(`[data-message="${i}"] [data-head]`)!.getAttribute('fill')!);
      return {
        accent: token('accent'),
        good: token('good'),
        bad: token('bad'),
        muted: token('muted'),
        ink: token('ink'),
        // message 0 is highlighted, 1 is a reply, 2 a plain loop
        lines: [stroke(0), stroke(1), stroke(2)],
        texts: [text(0), text(1), text(2)],
        head: head(0),
      };
    });
    const nearest = (colour: string) =>
      (['accent', 'good', 'bad', 'muted', 'ink'] as const).reduce((best, name) =>
        distance(colour, read[name]) < distance(colour, read[best]) ? name : best,
      );
    expect(nearest(read.lines[0]!), 'highlighted arrow').toBe('accent');
    expect(nearest(read.head), 'highlighted head').toBe('accent');
    expect(nearest(read.texts[0]!), 'highlighted text').toBe('accent');
    expect(nearest(read.lines[1]!), 'reply arrow').toBe('muted');
    expect(nearest(read.lines[2]!), 'plain arrow').toBe('muted');
    expect(read.lines[1]).toBe(read.lines[2]);
    expect(nearest(read.texts[1]!), 'reply text').toBe('muted');
    expect(nearest(read.texts[2]!), 'plain text').toBe('ink');
  });
}

test('sequence picture draws each text just above its own arrow, and each arrow from the bar of its sender', async ({
  mount,
  page,
}) => {
  const picture = await drawn(mount, page, fileOf());

  const boxes = await picture.evaluate((root) => {
    const box = (el: Element) => {
      const r = el.getBoundingClientRect();
      return { left: r.left, right: r.right, top: r.top, bottom: r.bottom };
    };
    return [...root.querySelectorAll('[data-message]')].map((g) => {
      const i = Number(g.getAttribute('data-message'));
      return {
        line: box(g.querySelector('[data-line]')!),
        text: box(root.querySelector(`[data-message-text="${i}"]`)!),
        bars: [...root.querySelectorAll('[data-bar]')].map(box),
      };
    });
  });
  const ids = sample.data.actors.map((a) => a.id);
  sample.data.messages.forEach((m, i) => {
    const { line, text, bars } = boxes[i]!;
    const [from, to] = [ids.indexOf(m.from), ids.indexOf(m.to)];
    const bar = bars[from]!;
    // The line leaves the bar of the sender on the side the message goes to.
    if (to > from) expect(Math.abs(line.left - bar.right), `message ${i}`).toBeLessThan(2.5);
    else expect(Math.abs(line.right - bar.left), `message ${i}`).toBeLessThan(2.5);
    // The text is above its line and close to it, not under it and not on the line before.
    expect(text.bottom, `text ${i} above its arrow`).toBeLessThanOrEqual(line.top);
    expect(line.top - text.bottom, `text ${i} near its arrow`).toBeLessThan(10);
  });
});

const lastLoop = {
  actors: [
    { id: 'web', label: 'Web app' },
    { id: 'orders', label: 'Orders' },
    { id: 'db', label: 'Database' },
  ],
  messages: [
    { from: 'web', to: 'orders', text: 'Place an order' },
    { from: 'orders', to: 'db', text: 'Save it' },
    { from: 'db', to: 'db', text: 'Write to disk' },
  ],
};
for (const slot of ['column', 'image'] as const) {
  test(`sequence picture in ${slot} keeps the text of a message from the last actor to itself, and every card, 24 px from the edge`, async ({
    mount,
    page,
  }) => {
    const picture = await drawn(mount, page, fileOf({ slot }, lastLoop));

    const [root, text, first, last] = [
      await picture.boundingBox(),
      await picture.locator('[data-message-text="2"]').boundingBox(),
      await picture.locator('[data-actor="0"]').boundingBox(),
      await picture.locator('[data-actor="2"]').boundingBox(),
    ];
    expect(text!.x + text!.width).toBeLessThanOrEqual(root!.x + root!.width - 24 + 0.5);
    expect(first!.x - root!.x).toBeGreaterThanOrEqual(24 - 0.5);
    expect(last!.x + last!.width).toBeLessThanOrEqual(root!.x + root!.width - 24 + 0.5);
  });
}

// Every drawn text and shape of a picture, as boxes in the picture's own coordinates.
async function boxesOf(picture: ReturnType<Page['getByTestId']>) {
  return picture.evaluate((root) => {
    const here = root.getBoundingClientRect();
    const rect = (el: Element) => {
      const r = el.getBoundingClientRect();
      return { x: r.left - here.left, y: r.top - here.top, w: r.width, h: r.height };
    };
    const textRect = (el: Element) => {
      const range = document.createRange();
      range.selectNodeContents(el);
      const r = range.getBoundingClientRect();
      return { x: r.left - here.left, y: r.top - here.top, w: r.width, h: r.height };
    };
    return {
      texts: [...root.querySelectorAll('[data-message-text], [data-actor] > span:last-child')].map(
        (el) => ({ what: el.textContent!, ...textRect(el) }),
      ),
      lifelines: [...root.querySelectorAll('[data-lifeline]')].map((l) => ({ ...rect(l), w: 2 })),
      bars: [...root.querySelectorAll('[data-bar]')].map(rect),
      heads: [...root.querySelectorAll('[data-head]')].map(rect),
      size: { w: here.width, h: here.height },
    };
  });
}
type Box = { x: number; y: number; w: number; h: number };
const touches = (a: Box, b: Box) =>
  a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

const NO_LINE_CASES: [string, 'image', Partial<SequenceData>][] = [
  ['the sample', 'image', {}],
  ['12 messages', 'image', twelve()],
  ['a text across four lifelines and a message to itself', 'image', crossing()],
  [
    '40 characters between two neighbours',
    'image',
    {
      actors: actors(3),
      messages: [
        { from: 'a1', to: 'a2', text: 'W'.repeat(40) },
        { from: 'a0', to: 'a1', text: 'Short' },
      ],
    },
  ],
];
for (const [name, slot, data] of NO_LINE_CASES) {
  test(`sequence picture draws ${name} with no text on a line, a bar, a head or other text`, async ({
    mount,
    page,
  }) => {
    const picture = await draw(mount, page, fileOf({ slot }, data));

    await noError(page);
    const { texts, lifelines, bars, heads, size } = await boxesOf(picture);
    expect(texts.length).toBeGreaterThanOrEqual(5);
    for (const [i, t] of texts.entries()) {
      expect(t.x, t.what).toBeGreaterThanOrEqual(0);
      expect(t.x + t.w, t.what).toBeLessThanOrEqual(size.w);
      expect(t.y + t.h, t.what).toBeLessThanOrEqual(size.h);
      for (const other of [
        ...lifelines.filter((l) => l.y + l.h > t.y && l.y < t.y + t.h),
        ...bars,
        ...heads,
      ])
        expect(touches(t, other), `${t.what} touches a line, bar or head`).toBe(false);
      for (const other of texts.slice(i + 1))
        expect(touches(t, other), `${t.what} over ${other.what}`).toBe(false);
    }
  });
}

test('sequence picture draws a text of 40 wide characters between two neighbours by widening their gap', async ({
  mount,
  page,
}) => {
  const picture = await draw(
    mount,
    page,
    fileOf(
      {},
      {
        actors: actors(3),
        messages: [{ from: 'a1', to: 'a2', text: 'W'.repeat(40) }],
      },
    ),
  );

  await noError(page);
  const [gap, text] = [
    await picture.locator('[data-lifeline="1"]').boundingBox(),
    await picture.locator('[data-message-text="0"]').boundingBox(),
  ];
  const next = await picture.locator('[data-lifeline="2"]').boundingBox();
  expect(text!.x).toBeGreaterThan(gap!.x);
  expect(text!.x + text!.width).toBeLessThan(next!.x);
});

// One outcome for each of the slots, as measured: drawn, or refused in these words.
const REFUSED = {
  imageWide:
    /^data\.messages: too wide for this picture: the messages and actor names need \d+ px across and the slot has 1680\. Use fewer actors, shorter message texts or a wider slot$/,
};
test('sequence picture refuses six actors with 20 wide letters in their names at the image slot, in words', async ({
  mount,
  page,
}) => {
  await draw(
    mount,
    page,
    fileOf(
      {},
      fullest(() => WIDE),
    ),
  );

  await expect(page.getByTestId('picture-page')).toHaveAttribute(
    'data-error',
    /^Rendering failed: data\.actors: too wide for this picture: the actor names need \d+ px across and the slot has 1680\. Use fewer actors, shorter names or no icons, or a wider slot$/,
  );
});

test('sequence picture refuses six actors, twelve messages of 40 characters at the image slot, in words', async ({
  mount,
  page,
}) => {
  await draw(
    mount,
    page,
    fileOf(
      {},
      fullest((i) => `Service ${i + 1}`),
    ),
  );

  await expect(page.getByTestId('picture-page')).toHaveAttribute(
    'data-error',
    new RegExp(`^Rendering failed: ${REFUSED.imageWide.source.slice(1)}`),
  );
});

test('sequence picture refuses twelve messages with one to itself, which need more height than the image slot has', async ({
  mount,
  page,
}) => {
  const data = twelve();
  data.messages = [
    { from: 'web', to: 'web', text: 'Think about it' },
    ...data.messages!.slice(0, 11),
  ];
  await draw(mount, page, fileOf({}, data));

  await expect(page.getByTestId('picture-page')).toHaveAttribute(
    'data-error',
    /^Rendering failed: data\.messages: too many for this picture: 12 messages need \d+ px of height and the slot has 580\. Use fewer messages, fewer messages to an actor itself, or a taller slot$/,
  );
});

// The five actors of the sample with 12 messages: one outcome for each slot, as measured.
for (const [slot, outcome] of [
  [
    'image-points',
    'Rendering failed: data.messages: too wide for this picture: the messages and actor names need 1358 px across and the slot has 936. Use fewer actors, shorter message texts or a wider slot',
  ],
  [
    'column',
    'Rendering failed: data.actors: too wide for this picture: the actor names need 903 px across and the slot has 820. Use fewer actors, shorter names or no icons, or a wider slot',
  ],
  [
    'image-right',
    'Rendering failed: data.actors: too wide for this picture: the actor names need 903 px across and the slot has 856. Use fewer actors, shorter names or no icons, or a wider slot',
  ],
] as const) {
  test(`sequence picture with 5 actors and 12 messages in ${slot} is refused with its exact words`, async ({
    mount,
    page,
  }) => {
    await draw(mount, page, fileOf({ slot }, twelve()));

    await expect(page.getByTestId('picture-page')).toHaveAttribute('data-error', outcome);
  });
}

for (const slot of ['image-points', 'column'] as const) {
  test(`sequence picture draws 3 actors and 6 messages in the tight ${slot} slot`, async ({
    mount,
    page,
  }) => {
    const picture = await draw(
      mount,
      page,
      fileOf({ slot }, { actors: actors(3), messages: pingPong(6) }),
    );

    await noError(page);
    await expect(picture.getByRole('figure')).toHaveAttribute('data-drawing', 'done');
    expect(await picture.locator('[data-message-text]').allInnerTexts()).toHaveLength(6);
  });
}

for (const palette of palettes.palettes) {
  for (const surface of ['light', 'dark'] as const) {
    test(`sequence picture's text reads at 4.5:1 and its arrows at 3:1 and its bar outlines at 1.5:1 on the ${palette.name} palette, ${surface} surface`, async ({
      mount,
      page,
    }) => {
      const look = {
        ...sampleDeck.look,
        palette: { ...sampleDeck.look.palette, tokens: palette.tokens },
      };
      const picture = await draw(mount, page, fileOf({ look, surface }));

      await noError(page);
      const read = await picture.evaluate((root) => {
        const context = document.createElement('canvas').getContext('2d', {
          willReadFrequently: true,
        })!;
        const hex = (colour: string) => {
          context.clearRect(0, 0, 1, 1);
          context.fillStyle = colour;
          context.fillRect(0, 0, 1, 1);
          const [r, g, b] = context.getImageData(0, 0, 1, 1).data;
          return `#${[r, g, b].map((n) => n.toString(16).padStart(2, '0')).join('')}`;
        };
        const ground = hex(getComputedStyle(root).backgroundColor);
        const pairs: { what: string; fore: string; back: string; needed: number }[] = [];
        for (const el of root.querySelectorAll('[data-message-text]'))
          pairs.push({
            what: `text "${el.textContent}"`,
            fore: hex(getComputedStyle(el).color),
            back: ground,
            needed: 4.5,
          });
        for (const card of root.querySelectorAll('[data-actor]'))
          pairs.push({
            what: `actor "${card.textContent}"`,
            fore: hex(getComputedStyle(card.querySelector(':scope > span:last-child')!).color),
            back: hex(getComputedStyle(card).backgroundColor),
            needed: 4.5,
          });
        for (const g of root.querySelectorAll('[data-message]'))
          pairs.push({
            what: `arrow ${g.getAttribute('data-message')}`,
            fore: hex(g.getAttribute('stroke')!),
            back: ground,
            needed: 3,
          });
        for (const bar of root.querySelectorAll('[data-bar]'))
          pairs.push({
            what: `bar ${bar.getAttribute('data-bar')}`,
            fore: hex(bar.getAttribute('stroke')!),
            back: ground,
            needed: 1.5,
          });
        return { ground, pairs };
      });
      const luminance = (hex: string) => {
        const [r, g, b] = [1, 3, 5].map((i) => {
          const v = parseInt(hex.slice(i, i + 2), 16) / 255;
          return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
        });
        return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
      };
      const ratio = (a: string, b: string) => {
        const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
        return (hi! + 0.05) / (lo! + 0.05);
      };
      expect(read.pairs.length).toBeGreaterThan(15);
      for (const p of read.pairs)
        expect(ratio(p.fore, p.back), `${p.what} on ${p.back}`).toBeGreaterThanOrEqual(p.needed);
      // The outline of a bar stays behind the arrows: under 2:1.
      for (const p of read.pairs.filter((q) => q.what.startsWith('bar')))
        expect(ratio(p.fore, p.back), `${p.what} stays quiet`).toBeLessThan(2.05);
    });
  }
}

test('screenshot: sequence picture on a light slide', async ({ mount, page }) => {
  await expect(await drawn(mount, page, fileOf())).toHaveScreenshot('sequence-light.png');
});
test('screenshot: sequence picture on a dark slide', async ({ mount, page }) => {
  await expect(await drawn(mount, page, fileOf({ surface: 'dark' }))).toHaveScreenshot(
    'sequence-dark.png',
  );
});
test('screenshot: sequence picture on the Midnight palette with the light surface', async ({
  mount,
  page,
}) => {
  await expect(await drawn(mount, page, fileOf({ look: midnightLook() }))).toHaveScreenshot(
    'sequence-midnight.png',
  );
});
test('screenshot: sequence picture with 12 messages', async ({ mount, page }) => {
  await expect(await drawn(mount, page, fileOf({}, twelve()))).toHaveScreenshot(
    'sequence-twelve.png',
  );
});
test('screenshot: sequence picture with a message to itself and a text across four lifelines', async ({
  mount,
  page,
}) => {
  await expect(await drawn(mount, page, fileOf({}, crossing()))).toHaveScreenshot(
    'sequence-self.png',
  );
});
test('screenshot: sequence picture with five short actors in the slot beside the points', async ({
  mount,
  page,
}) => {
  const data = { actors: actors(3), messages: pingPong(6) };
  await expect(await drawn(mount, page, fileOf({ slot: 'image-points' }, data))).toHaveScreenshot(
    'sequence-points.png',
  );
});
test('screenshot: sequence picture with three actors in the column', async ({ mount, page }) => {
  const data = { actors: actors(3), messages: pingPong(6, (i) => `Step ${i + 1}`) };
  await expect(await drawn(mount, page, fileOf({ slot: 'column' }, data))).toHaveScreenshot(
    'sequence-column.png',
  );
});
test('screenshot: sequence picture with six actors of real names at the image slot', async ({
  mount,
  page,
}) => {
  await expect(await drawn(mount, page, fileOf({}, ordinarySix()))).toHaveScreenshot(
    'sequence-six.png',
  );
});
test('screenshot: sequence picture in the column with a message from the last actor to itself', async ({
  mount,
  page,
}) => {
  await expect(await drawn(mount, page, fileOf({ slot: 'column' }, lastLoop))).toHaveScreenshot(
    'sequence-last-loop.png',
  );
});
