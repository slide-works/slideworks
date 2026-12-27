import { expect, test } from '@playwright/experimental-ct-react';
import type { LooksView } from '../api/types';
import { NewDeckDialog } from '../look/NewDeckDialog';
import {
  PALETTES,
  TEMPLATES,
  looksPaletteOf,
  looksTemplateOf,
} from '../test-support/fixtures/lookViewOf';
import {
  PHONE,
  SIDEWAYS,
  SMALL_PHONE,
  expectDialogFits,
  expectTouchSize,
} from '../test-support/phone';
import { stubApi } from '../test-support/stubApi';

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

const sizes = (
  <div className="grid justify-items-start gap-3 bg-panel p-4">
    <button type="button" className="btn-primary">
      Save
    </button>
    <button type="button" className="btn-danger">
      Delete
    </button>
    <button type="button" className="btn-ghost">
      Cancel
    </button>
    <input className="field" aria-label="Name" />
    <select className="field" aria-label="Kind">
      <option>Talk</option>
    </select>
    <textarea className="field" aria-label="Notes" />
    <p className="text-meta">
      <a className="tap" href="#back">
        Up
      </a>
    </p>
  </div>
);
const BUTTONS = ['Save', 'Delete', 'Cancel'];
const FIELDS = ['Name', 'Kind', 'Notes'];

test('SharedButtons_WithAMouse_ShouldKeepTheirSize', async ({ mount, page }) => {
  await mount(sizes);
  for (const name of BUTTONS) {
    const box = await page.getByRole('button', { name }).boundingBox();
    expect(box!.height).toBeLessThan(36);
  }
  for (const name of FIELDS) {
    await expect(page.getByLabel(name)).toHaveCSS('font-size', '13px');
  }
  await expect(page.getByRole('link', { name: 'Up' })).toHaveCSS('display', 'inline');
});

test.describe('on a touch screen', () => {
  test.use(PHONE);

  test('PhoneOptions_OnAComponentPage_ShouldBeATouchScreen360PxWide', async ({ mount, page }) => {
    await mount(sizes);

    expect(
      await page.evaluate(() => ({
        coarse: matchMedia('(pointer: coarse)').matches,
        window: innerWidth,
        document: document.documentElement.scrollWidth,
      })),
    ).toEqual({ coarse: true, window: 360, document: 360 });
  });

  test('SharedButtons_OnATouchScreen_ShouldBeAtLeast44PxHigh', async ({ mount, page }) => {
    await mount(sizes);
    for (const name of BUTTONS) await expectTouchSize(page.getByRole('button', { name }));
  });

  test('Field_OnATouchScreen_ShouldBe16Px', async ({ mount, page }) => {
    await mount(sizes);
    for (const name of FIELDS) {
      await expect(page.getByLabel(name)).toHaveCSS('font-size', '16px');
    }
  });

  test('TapUtility_OnATouchScreen_ShouldGiveATextLinkA44PxBox', async ({ mount, page }) => {
    await mount(sizes);
    const link = page.getByRole('link', { name: 'Up' });
    await expectTouchSize(link);
    await expect(link).toHaveCSS('align-items', 'center');
    await expect(link).toHaveCSS('justify-content', 'center');
  });

  test('DialogFoot_WhenTheDialogScrolls_ShouldStayInView', async ({ mount, page }) => {
    const looks: LooksView = {
      templates: TEMPLATES.map(looksTemplateOf),
      palettes: PALETTES.map(looksPaletteOf),
    };
    await page.setViewportSize(SMALL_PHONE.viewport);
    await stubApi(page, { '/api/looks': { json: looks } });
    await mount(<NewDeckDialog open onClose={() => {}} onCreated={() => {}} />);
    const dialog = page.getByTestId('new-deck-dialog');
    const create = page.getByTestId('new-deck-create');
    await expect(page.getByTestId('new-deck-palette')).toBeVisible();

    for (const { viewport } of [SMALL_PHONE, SIDEWAYS]) {
      await page.setViewportSize(viewport);
      await expectDialogFits(dialog, create);
      // It does scroll at this size, and the foot holds from the top to the end.
      const scrolled = await dialog.evaluate((root) => {
        const box = [root, ...root.querySelectorAll('*')].find(
          (el) =>
            el.scrollHeight > el.clientHeight && /auto|scroll/.test(getComputedStyle(el).overflowY),
        )!;
        box.scrollTop = box.scrollHeight;
        return box.scrollTop;
      });
      expect(scrolled).toBeGreaterThan(0);
      await expect(create).toBeInViewport({ ratio: 1 });
      await dialog.evaluate((root) => {
        for (const el of [root, ...root.querySelectorAll('*')]) el.scrollTop = 0;
      });
    }
  });

  // Hidden text in a list that does not hold it (relative) stretches the dialog instead.
  test('DialogHelper_WhenAListScrollsIntoBlankSpace_ShouldFail', async ({ mount, page }) => {
    await mount(
      <div role="dialog" aria-label="Changes" className="relative h-80 overflow-y-auto">
        <button type="button" className="btn-ghost">
          Close
        </button>
        <ul className="h-40 overflow-y-auto">
          {Array.from({ length: 40 }, (_, row) => (
            <li key={row} className="h-10">
              Change {row}
              <span className="sr-only">by you</span>
            </li>
          ))}
        </ul>
      </div>,
    );
    const dialog = page.getByRole('dialog');
    const close = page.getByRole('button', { name: 'Close' });

    await expect(expectDialogFits(dialog, close)).rejects.toThrow('blank space');

    await page.locator('ul').evaluate((list) => (list.style.position = 'relative'));
    await expectDialogFits(dialog, close);
  });

  test('DialogHelper_WhenABoxCutsOffAButton_ShouldFail', async ({ mount, page }) => {
    await mount(
      <div role="dialog" aria-label="Changes" style={{ width: 320 }}>
        <button type="button" className="btn-ghost">
          Close
        </button>
        <div data-testid="box" style={{ overflow: 'hidden' }}>
          <button type="button" className="btn-ghost" style={{ width: 160, marginLeft: 240 }}>
            Save
          </button>
        </div>
      </div>,
    );
    const dialog = page.getByRole('dialog');
    const close = page.getByRole('button', { name: 'Close' });

    await expect(expectDialogFits(dialog, close)).rejects.toThrow('cut off sideways');

    await page
      .getByRole('button', { name: 'Save' })
      .evaluate((button) => (button.style.marginLeft = '0'));
    await expectDialogFits(dialog, close);
  });
});
