import { expect, test } from '@playwright/experimental-ct-react';

test('a field turned off for a moment keeps its colour, one that starts off is grey', async ({
  mount,
  page,
}) => {
  await mount(
    <div>
      <input className="field" aria-label="Saving" />
      <input className="field" aria-label="Off" disabled />
    </div>,
  );
  const colour = (name: string) =>
    page.getByLabel(name).evaluate((box) => getComputedStyle(box).backgroundColor);
  const white = await colour('Saving');
  const grey = await colour('Off');
  expect(grey).not.toBe(white);

  await page.getByLabel('Saving').evaluate((box: HTMLInputElement) => (box.disabled = true));
  expect(await colour('Saving')).toBe(white);
  await expect.poll(() => colour('Saving')).toBe(grey);
  await page.getByLabel('Saving').evaluate((box: HTMLInputElement) => (box.disabled = false));
  expect(await colour('Saving')).toBe(white);
});

// The states the shared classes in index.css draw, so every screen shows them the same way.
const states = (
  <div className="grid gap-3 bg-panel p-4">
    <div className="flex gap-3">
      <button type="button" className="btn-primary">
        Save
      </button>
      <button type="button" className="btn-primary" disabled>
        Save off
      </button>
      <button type="button" className="btn-danger">
        Delete
      </button>
      <button type="button" className="btn-danger" disabled>
        Delete off
      </button>
      <button type="button" className="btn-ghost">
        Cancel
      </button>
      <button type="button" className="btn-ghost" aria-disabled="true">
        Cancel off
      </button>
      <button type="button" className="btn-ghost" aria-disabled="false">
        Cancel on
      </button>
    </div>
    <div className="flex gap-3">
      <span className="pill pill-neutral">Draft</span>
      <span className="pill pill-accent">New</span>
      <span className="pill pill-ok">Published</span>
      <span className="pill pill-warn">Check</span>
      <span className="pill pill-bad">2.1:1</span>
    </div>
    <div className="flex gap-3">
      <input className="field" aria-label="Fine" defaultValue="Fine" />
      <input className="field" aria-label="Wrong" aria-invalid="true" defaultValue="Wrong" />
    </div>
  </div>
);

test('a button that is off is pale, has a plain cursor and does not change on hover', async ({
  mount,
  page,
}) => {
  await mount(states);
  for (const name of ['Save off', 'Delete off', 'Cancel off']) {
    const button = page.getByRole('button', { name, exact: true });
    await expect(button).toHaveCSS('opacity', '0.5');
    await expect(button).toHaveCSS('cursor', 'default');
    const look = () =>
      button.evaluate((el) => {
        const { backgroundColor, borderColor, color } = getComputedStyle(el);
        return { backgroundColor, borderColor, color };
      });
    const resting = await look();
    await button.hover({ force: true });
    // Past the colour transition, so a hover change would have landed.
    await page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished)));
    expect(await look()).toEqual(resting);
  }
  await expect(page.getByRole('button', { name: 'Save', exact: true })).toHaveCSS('opacity', '1');
  await expect(page.getByRole('button', { name: 'Cancel on' })).toHaveCSS('opacity', '1');
});

test('the danger button is the bad colour and an invalid field has a bad border', async ({
  mount,
  page,
}) => {
  await mount(states);
  await expect(page.getByRole('button', { name: 'Delete', exact: true })).toHaveCSS(
    'background-color',
    'rgb(192, 54, 44)',
  );
  await expect(page.getByLabel('Wrong')).toHaveCSS('border-top-color', 'rgb(192, 54, 44)');
  await expect(page.getByLabel('Fine')).toHaveCSS('border-top-color', 'rgb(211, 216, 224)');
  await page.getByLabel('Wrong').focus();
  await expect(page.getByLabel('Wrong')).toHaveCSS('border-top-color', 'rgb(192, 54, 44)');
});

test('each pill tone has its own soft fill', async ({ mount, page }) => {
  await mount(states);
  for (const [text, fill] of [
    ['Draft', 'rgb(240, 242, 245)'],
    ['New', 'rgb(230, 236, 253)'],
    ['Published', 'rgb(227, 244, 234)'],
    ['Check', 'rgb(253, 240, 225)'],
    ['2.1:1', 'rgb(251, 231, 229)'],
  ]) {
    await expect(page.getByText(text, { exact: true })).toHaveCSS('background-color', fill);
  }
});
