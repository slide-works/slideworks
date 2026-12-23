import { test, expect } from '@playwright/experimental-ct-react';
import type { Locator, Page } from 'playwright/test';
import { AppRoutes } from '../../AppRoutes';
import { codeFit } from '../../drawings/codeFit';
import { lookViewOf } from '../../test-support/fixtures/lookViewOf';
import { stubApi } from '../../test-support/stubApi';
import { textContrasts } from './screens/contrast.helpers';
import { sampleOf } from './screens/guide.helpers';

const ROUTE = '/render/picture#token=code-token&template=talk&version=0';
const SESSION = '/api/render/draft%3Atalk%400/session';

const sample = sampleOf('code');
type Options = {
  data?: Record<string, unknown>;
  slot?: string;
  surface?: 'light' | 'dark';
  palette?: string;
};

async function draw(
  mount: Parameters<Parameters<typeof test>[2]>[0]['mount'],
  page: Page,
  { data, slot = 'image', surface = 'light', palette = 'cobalt' }: Options = {},
) {
  await stubApi(page, { [SESSION]: { json: {} } });
  await mount(<AppRoutes />, { hooksConfig: { route: ROUTE } });
  await page.getByTestId('picture-file').setInputFiles({
    name: 'picture.json',
    mimeType: 'application/json',
    buffer: Buffer.from(
      JSON.stringify({
        ...sample,
        slot,
        surface,
        look: lookViewOf('talk', palette),
        data: data ?? sample.data,
      }),
    ),
  });
  await expect(page.getByTestId('picture-page')).toHaveAttribute('data-settled', 'true');
  return page.getByTestId('picture');
}

const noError = (page: Page) =>
  expect(page.getByTestId('picture-page')).not.toHaveAttribute('data-error', /.*/);
const box = async (locator: Locator) => (await locator.boundingBox())!;

const code = sample.data.text as string;
const before = {
  text: 'public Task<Rate> GetRate(int id)\n{\n    // Every page view asks\n    return supplier.Quote(id);\n}',
  language: 'csharp',
  label: 'Before',
  file: 'Rates.cs',
  removed: [3, 4],
};
const after = {
  text: 'public Task<Rate> GetRate(int id)\n{\n    return cache.GetOrAdd(id,\n        () => supplier.Quote(id));\n}',
  language: 'csharp',
  label: 'After',
  file: 'Rates.cs',
  added: [3, 4],
};

test('code picture draws the guide sample as the code it was given, with the focus lit and the rest dim', async ({
  mount,
  page,
}) => {
  const picture = await draw(mount, page);

  await noError(page);
  const window = picture.getByTestId('code-window');
  await expect(window).toHaveAttribute('data-drawing', 'done');
  expect(await window.locator('.code-line').allTextContents()).toEqual(code.split('\n'));
  await expect(window.locator('.code-line[data-lit]')).toHaveCount(2);
  const lit = await window
    .locator('.code-line')
    .evaluateAll((lines) => lines.map((line) => line.hasAttribute('data-lit')));
  expect(lit).toEqual([false, false, false, false, false, true, true, false, false]);
  const dim = await window
    .locator('.code-line')
    .evaluateAll((lines) => lines.map((line) => line.hasAttribute('data-dim')));
  expect(dim).toEqual(lit.map((on) => !on));
  await expect(window).toContainText('RateService.cs');
  await expect(window).toContainText('C#');
  await expect(picture.getByRole('figure')).toHaveAccessibleName('RateService.cs, C# code');
});

test('code picture draws the code at the size the fit rule gives the slot, 24 px in from each side', async ({
  mount,
  page,
}) => {
  const picture = await draw(mount, page);

  await noError(page);
  const expected = codeFit({ panels: [{ text: code }], width: 1680 - 48, height: 580 })!;
  const body = picture.getByTestId('code-window');
  expect(await body.evaluate((el) => parseFloat(getComputedStyle(el).fontSize))).toBe(expected);
  const [window, root] = [await box(body), await box(picture)];
  expect(window.width).toBe(1680 - 48);
  expect(window.x - root.x).toBe(24);
  expect(root.x + root.width - (window.x + window.width)).toBe(24);
});

test('code picture draws before and after side by side with the added and removed lines marked', async ({
  mount,
  page,
}) => {
  const picture = await draw(mount, page, { data: { ...before, after } });

  await noError(page);
  const windows = picture.getByTestId('code-window');
  await expect(windows).toHaveCount(2);
  const [left, right] = [await box(windows.nth(0)), await box(windows.nth(1))];
  expect(left.x + left.width).toBeLessThan(right.x);
  expect(left.width).toBe(792);
  await expect(windows.nth(0)).toContainText('Before');
  await expect(windows.nth(1)).toContainText('After');
  const marked = (index: number, name: string) =>
    windows
      .nth(index)
      .locator('.code-line')
      .evaluateAll((lines, attribute) => lines.map((line) => line.hasAttribute(attribute)), name);
  expect(await marked(0, 'data-removed')).toEqual([false, false, true, true, false]);
  expect(await marked(0, 'data-added')).toEqual([false, false, false, false, false]);
  expect(await marked(1, 'data-added')).toEqual([false, false, true, true, false]);
  expect(await marked(1, 'data-removed')).toEqual([false, false, false, false, false]);
  const sizes = await windows.evaluateAll((all) => all.map((el) => getComputedStyle(el).fontSize));
  expect(sizes[0]).toBe(sizes[1]);
});

for (const [name, palette, surface, tone] of [
  ['Cobalt on a light slide', 'cobalt', 'light', 'light'],
  ['Cobalt on a dark slide', 'cobalt', 'dark', 'dark'],
  ['Midnight on its light surface, whose card is dark', 'midnight', 'light', 'dark'],
] as const) {
  test(`code picture gives ${name} the ${tone} window`, async ({ mount, page }) => {
    const picture = await draw(mount, page, { palette, surface });

    await noError(page);
    await expect(picture.getByTestId('code-window')).toHaveAttribute('data-tone', tone);
  });

  test(`code picture reads at 4.5 to 1 on ${name}`, async ({ mount, page }) => {
    const picture = await draw(mount, page, {
      palette,
      surface,
      data: { ...sample.data, focus: undefined, added: [6], removed: [7] },
    });

    await noError(page);
    const found = await textContrasts(picture);
    expect(found.length).toBeGreaterThan(20);
    for (const { text, ratio } of found) expect(ratio, text).toBeGreaterThanOrEqual(4.5);
  });
}

test('code picture gives the file, language, changed lines and lit lines in words that are not drawn', async ({
  mount,
  page,
}) => {
  const focused = await draw(mount, page, { data: { ...sample.data, added: [2], removed: [3] } });

  const words = focused.locator('figure > figcaption');
  await expect(words).toContainText('Code: RateService.cs C# code');
  await expect(words).toContainText('lines added: 2');
  await expect(words).toContainText('lines removed: 3');
  await expect(words).toContainText('lit: lines 6 to 7');
  expect((await box(words)).width).toBeLessThanOrEqual(1);
});

test('code picture gives before and after in words that are not drawn', async ({ mount, page }) => {
  const picture = await draw(mount, page, { data: { ...before, after } });

  const words = picture.locator('figure > figcaption');
  await expect(words).toContainText('Before: Rates.cs C# code, lines removed: 3, 4');
  await expect(words).toContainText('After: Rates.cs C# code, lines added: 3, 4');
  await expect(picture.getByRole('figure')).toHaveAccessibleName('Before and after, C# code');
});

const wide = (columns: number, lines = 12) =>
  Array.from({ length: lines }, (_, line) => `${line}`.padEnd(columns, 'ab')).join('\n');

test('code picture draws the most the data allows, 12 lines of 106 characters, whole in the image slot', async ({
  mount,
  page,
}) => {
  const picture = await draw(mount, page, { data: { text: wide(106), language: 'text' } });

  await noError(page);
  expect(
    await picture.getByTestId('code-window').evaluate((el) => getComputedStyle(el).fontSize),
  ).toBe('24px');
});

test('code picture draws before and after with 12 lines of 48 characters a side whole', async ({
  mount,
  page,
}) => {
  const side = { text: wide(48), language: 'text' };
  const picture = await draw(mount, page, { data: { ...side, after: side } });

  await noError(page);
  await expect(picture.getByTestId('code-window')).toHaveCount(2);
});

for (const [script, line] of [
  [
    'German',
    'Donaudampfschifffahrtsgesellschaftskapitaensmuetzenverkaufsstandverwaltung_'.padEnd(106, 'x'),
  ],
  ['Japanese', '宿'.repeat(53)],
  ['Thai', 'ก'.repeat(106)],
] as const) {
  test(`code picture draws a ${script} line of the longest length whole in the image slot`, async ({
    mount,
    page,
  }) => {
    const picture = await draw(mount, page, {
      data: {
        text: `${line}\nshort`,
        language: 'text',
        file: 'f'.repeat(60),
        label: 'l'.repeat(24),
      },
    });

    await noError(page);
    const window = await box(picture.getByTestId('code-window'));
    expect(window.width).toBe(1680 - 48);
  });
}

// The most columns of one line the slots hold at 24 px, 24 px in from each side: measured from the fit rule.
const MOST = { 'image-points': 55, column: 46 } as const;

for (const slot of ['image-points', 'column'] as const) {
  test(`code picture refuses a line one column too wide for the ${slot} slot in the words of check`, async ({
    mount,
    page,
  }) => {
    await draw(mount, page, { slot, data: { text: wide(MOST[slot] + 1, 3), language: 'text' } });

    await expect(page.getByTestId('picture-page')).toHaveAttribute(
      'data-error',
      `Rendering failed: data.text: too much code for this picture: 3 lines, longest ${MOST[slot] + 1} characters`,
    );
  });

  test(`code picture draws a line of the most columns the ${slot} slot holds, at 24 px`, async ({
    mount,
    page,
  }) => {
    const picture = await draw(mount, page, {
      slot,
      data: { text: wide(MOST[slot], 12), language: 'text' },
    });

    await noError(page);
    expect(
      await picture.getByTestId('code-window').evaluate((el) => getComputedStyle(el).fontSize),
    ).toBe('24px');
  });

  test(`code picture draws six short lines whole in the ${slot} slot, 24 px in from each side`, async ({
    mount,
    page,
  }) => {
    const picture = await draw(mount, page, {
      slot,
      data: {
        text: 'var key = Key(id);\nvar quote = Quote(id);\nCache.Set(key, quote);\nreturn quote;',
        language: 'csharp',
      },
    });

    await noError(page);
    const [window, root] = [await box(picture.getByTestId('code-window')), await box(picture)];
    expect(window.x - root.x).toBe(24);
    expect(root.x + root.width - (window.x + window.width)).toBe(24);
    expect(window.y + window.height).toBeLessThanOrEqual(root.y + root.height);
  });
}

test('code picture refuses a before and after side that is one column too wide for the column slot', async ({
  mount,
  page,
}) => {
  const side = (columns: number) => ({ text: wide(columns, 2), language: 'text' });
  await draw(mount, page, { slot: 'column', data: { ...side(10), after: side(19) } });

  await expect(page.getByTestId('picture-page')).toHaveAttribute(
    'data-error',
    'Rendering failed: data.after.text: too much code for this picture: 2 lines, longest 19 characters',
  );
});

// Short enough for the column's before and after: 18 columns a side.
const labelled = {
  text: 'var r = Get(id);\nreturn r;',
  language: 'typescript',
  label: 'Before',
  removed: [1],
};
const labelledAfter = {
  text: 'var r = cache(id);\nreturn r;',
  language: 'typescript',
  label: 'After',
  added: [1],
};

test('code picture in the column leaves the language out of both windows, and keeps the label whole', async ({
  mount,
  page,
}) => {
  const picture = await draw(mount, page, {
    slot: 'column',
    data: { ...labelled, after: labelledAfter },
  });

  await noError(page);
  const windows = picture.getByTestId('code-window');
  await expect(windows).toHaveCount(2);
  for (const index of [0, 1]) {
    await expect(windows.nth(index).locator('.code-window-language')).toHaveCount(0);
    await expect(windows.nth(index)).toHaveAccessibleName(/TypeScript code/);
  }
  await expect(windows.nth(0).locator('.code-window-label')).toHaveText('Before');
  await expect(windows.nth(1).locator('.code-window-label')).toHaveText('After');
  await expect(picture.getByRole('figure')).toHaveAccessibleName(
    'Before and after, TypeScript code',
  );
});

test('code picture hides the language on the side that has room when the other side has none', async ({
  mount,
  page,
}) => {
  const picture = await draw(mount, page, {
    slot: 'column',
    data: { ...labelled, after: { ...labelledAfter, label: undefined } },
  });

  await noError(page);
  await expect(picture.locator('.code-window-language')).toHaveCount(0);
});

test('code picture beside text draws the language in both windows when the label leaves room for it', async ({
  mount,
  page,
}) => {
  const picture = await draw(mount, page, { data: { ...labelled, after: labelledAfter } });

  await noError(page);
  await expect(picture.locator('.code-window-language')).toHaveText(['TypeScript', 'TypeScript']);
  const language = await box(picture.locator('.code-window-language').first());
  const label = await box(picture.locator('.code-window-label').first());
  expect(label.x + label.width).toBeLessThanOrEqual(language.x);
});

test('code picture refuses focus together with after, in the words of the code layout', async ({
  mount,
  page,
}) => {
  await draw(mount, page, { data: { ...before, after, focus: [{ from: 1, to: 2 }] } });

  await expect(page.getByTestId('picture-page')).toHaveAttribute(
    'data-error',
    'data.focus: not allowed with after',
  );
});

test('code picture refuses too much code with its size in the picture words', async ({
  mount,
  page,
}) => {
  await draw(mount, page, { data: { text: wide(107, 3), language: 'text' } });

  await expect(page.getByTestId('picture-page')).toHaveAttribute(
    'data-error',
    'data.text: too much code for this picture: 3 lines, longest 107 characters',
  );
});

test('screenshot: code picture on a light slide', async ({ mount, page }) => {
  const picture = await draw(mount, page);
  await expect(picture).toHaveScreenshot('code-light.png');
});

test('screenshot: code picture on a dark slide', async ({ mount, page }) => {
  const picture = await draw(mount, page, { surface: 'dark' });
  await expect(picture).toHaveScreenshot('code-dark.png');
});

test('screenshot: code picture before and after', async ({ mount, page }) => {
  const picture = await draw(mount, page, { data: { ...before, after } });
  await expect(picture).toHaveScreenshot('code-before-after.png');
});

test('screenshot: code picture before and after in the column', async ({ mount, page }) => {
  const picture = await draw(mount, page, {
    slot: 'column',
    data: { ...labelled, after: labelledAfter },
  });
  await expect(picture).toHaveScreenshot('code-before-after-column.png');
});

test('screenshot: code picture before and after with the language beside the label', async ({
  mount,
  page,
}) => {
  const picture = await draw(mount, page, { data: { ...labelled, after: labelledAfter } });
  await expect(picture).toHaveScreenshot('code-before-after-typescript.png');
});

test('screenshot: code picture in the slot beside the points', async ({ mount, page }) => {
  const picture = await draw(mount, page, {
    slot: 'image-points',
    data: {
      ...sample.data,
      text: 'var key = Key(id);\nvar quote = Quote(id);\nCache.Set(key, quote);\nreturn quote;',
      focus: [{ from: 2, to: 3 }],
    },
  });
  await expect(picture).toHaveScreenshot('code-points.png');
});

test('screenshot: code picture on Midnight with the light surface', async ({ mount, page }) => {
  const picture = await draw(mount, page, { palette: 'midnight' });
  await expect(picture).toHaveScreenshot('code-midnight.png');
});
