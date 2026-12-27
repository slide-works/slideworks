import { test, expect } from '@playwright/experimental-ct-react';
import { presentationState, presenterView } from '../../test-support/fixtures/presenting';
import { expectNoSidewaysScroll, expectTouchSize, PHONE } from '../../test-support/phone';
import { NotesPanel } from './NotesPanel';
import { PresenterTopBar } from './PresenterTopBar';

const LINK = `https://example.com/${'a-very-long-path-segment-with-no-break/'.repeat(8)}${'x'.repeat(200)}`;
const NOTES = `Read this first:\n${LINK}\n- and this: ${LINK}`;

const panel = <NotesPanel notes={NOTES} size={16} onSmaller={() => {}} onLarger={() => {}} />;

for (const width of [360, 1280]) {
  test(`NotesPanel_WhenALinkIsLong_ShouldWrapItInsideTheBox at ${width} px`, async ({
    mount,
    page,
  }) => {
    await page.setViewportSize({ width, height: 740 });
    await mount(panel);

    const body = page.getByTestId('presenter-notes-body');
    await expect(body).toContainText(LINK);
    expect(await body.evaluate((box) => box.scrollWidth - box.clientWidth)).toBe(0);
    await expectNoSidewaysScroll(page);
  });
}

test.describe('on a touch screen', () => {
  test.use(PHONE);

  test('NotesPanel_OnATouchScreen_ShouldMakeTheSizeButtonsEasyToTap', async ({ mount, page }) => {
    await mount(panel);

    await expectTouchSize(page.getByRole('button', { name: 'Smaller notes' }));
    await expectTouchSize(page.getByRole('button', { name: 'Larger notes' }));
  });

  test('PresenterTopBar_OnATouchScreen_ShouldMakeSetLengthEasyToTap', async ({ mount, page }) => {
    await mount(
      <PresenterTopBar
        view={presenterView()}
        state={presentationState({ talkMinutes: null })}
        elapsedMs={0}
        clockMinutes={0}
        onTimer={() => {}}
      />,
    );

    await expectTouchSize(page.getByRole('button', { name: 'Set length of the talk' }));
  });
});
