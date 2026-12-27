import { test, expect } from '@playwright/experimental-ct-react';
import { editorTabProps, templateEditor } from '../../test-support/fixtures/templates';
import { openRoute } from '../../test-support/phoneRoutes';
import { TEMPLATES_TEST_IDS } from '../testIds';
import { BasicsTab } from './tabs/BasicsTab';
import { LogoArtTab } from './tabs/LogoArtTab';

// SW-1858: what the Basics and the Logo and art tabs show.
test('the dark logo sits on the night colour, and the dots show their colours', async ({
  mount,
  page,
}) => {
  const draft = {
    ...templateEditor,
    manifest: {
      ...templateEditor.manifest,
      palette: { ...templateEditor.manifest.palette!, night: '#102030', accent: '#aa0000' },
    },
  };
  await mount(<LogoArtTab {...editorTabProps({ draft })} />);
  await expect(page.getByTestId('logo-preview-dark')).toHaveCSS(
    'background-color',
    'rgb(16, 32, 48)',
  );
  await expect(page.getByTestId('ornament-swatch').first()).toHaveCSS(
    'background-color',
    'rgb(170, 0, 0)',
  );
  await expect(page.getByText('SVG, PNG or WebP, up to 10 MB.')).toHaveCount(2);
  await expect(page.getByText(/own logo replaces the template’s/)).toBeVisible();
  await expect(page.getByText(/Up to six\./)).toBeVisible();
});

test('Basics says who reads the purpose, and its shape segments work by key', async ({
  mount,
  page,
}) => {
  const patches: unknown[] = [];
  await mount(
    <BasicsTab
      {...editorTabProps({
        change: (patch) => {
          patches.push(patch);
          // A save that does not answer, so the choice stays on screen.
          return new Promise(() => undefined);
        },
      })}
    />,
  );
  await expect(page.getByLabel('What it is for')).toHaveAccessibleDescription(
    'Agents read this in list_templates to pick a template.',
  );
  const shape = page.getByRole('group', { name: 'Shape' });
  await expect(shape.getByRole('radio', { name: '8 px' })).toBeChecked();
  await shape.getByRole('radio', { name: '8 px' }).focus();
  await page.keyboard.press('ArrowRight');
  await expect.poll(() => patches.length).toBe(1);
  await expect(shape.getByRole('radio', { name: '16 px' })).toBeChecked();
});

for (const width of [320, 360]) {
  test(`the shape segments wrap on a ${width} px screen at 200% text`, async ({ mount, page }) => {
    await page.setViewportSize({ width, height: 800 });
    await mount(<BasicsTab {...editorTabProps()} />);
    await page.addStyleTag({ content: 'html { font-size: 200% }' });
    const group = page.getByRole('group', { name: 'Shape' });
    const box = (await group.boundingBox())!;
    for (const label of await group.locator('label').all()) {
      const segment = (await label.boundingBox())!;
      expect(segment.x).toBeGreaterThanOrEqual(box.x);
      expect(segment.x + segment.width).toBeLessThanOrEqual(Math.min(box.x + box.width, width));
    }
  });
}

test('TemplateEditor_OnAComputer_ShouldKeepThreeColumns', async ({ mount, page }) => {
  await openRoute(mount, page, `/templates/${templateEditor.id}/edit`, 1280);
  const box = async (id: string) => (await page.getByTestId(id).boundingBox())!;
  const tabs = await box(TEMPLATES_TEST_IDS.editorTabs);
  const panel = await box(TEMPLATES_TEST_IDS.editorPanel);
  const preview = await box(TEMPLATES_TEST_IDS.preview);
  const checklist = await box(TEMPLATES_TEST_IDS.checklist);

  expect(tabs.x + tabs.width).toBeLessThan(panel.x);
  expect(panel.x + panel.width).toBeLessThan(preview.x);
  expect(panel.y).toBe(tabs.y);
  expect(preview.y).toBe(tabs.y);
  expect(checklist.x).toBe(preview.x);
  // Right under the preview, however tall the tab's panel is.
  expect(checklist.y - preview.y - preview.height).toBeCloseTo(20, 0);
  await expect(page.getByText('This editor is easier to use on a computer.')).toBeHidden();
});
