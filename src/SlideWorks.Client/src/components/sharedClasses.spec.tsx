import { expect, test } from '@playwright/experimental-ct-react';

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
