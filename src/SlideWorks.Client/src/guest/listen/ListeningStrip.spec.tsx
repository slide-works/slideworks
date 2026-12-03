import { test, expect } from '@playwright/experimental-ct-react';
import type { CaptionFeed } from '../../captions/captionFeed';
import { captionLine, captionsState } from '../../test-support/fixtures/captions';
import { installAppBridge, appPosts } from '../../test-support/listen/appBridge';
import { FakeListenProvider } from '../../test-support/listen/fakeListen';
import { GuestFollowingHarness } from '../../test-support/listen/GuestFollowingHarness';
import { guestView } from '../../test-support/fixtures/guestStates';
import { GuestLanguageContext } from '../language/GuestLanguageContext';
import { LISTEN_TEST_IDS as IDS } from './testIds';
import { ListeningStrip } from './ListeningStrip';
import { ResumeBanner } from './ResumeBanner';

const PORTRAIT = { width: 390, height: 844 };
const LIVE = { state: 'live', pausedBy: null } as const;
const LONG =
  'การเปลี่ยนแปลงที่เล็กลงได้รับการรีวิวภายในวันเดียวกัน และเมื่อมีอะไรพัง ก็มีสิ่งที่ต้องย้อนกลับน้อยกว่ามาก และสิ่งสำคัญที่สุด ผู้ใช้ได้เห็นงานเร็วขึ้นและบอกเรา';

const line = (seq: number, text: string) => captionLine('finalTranslated', { seq, text });
const feedOf = (...lines: ReturnType<typeof line>[]): CaptionFeed => ({
  state: captionsState('pausedLeftApp', LIVE),
  lines,
  partial: null,
});
const listening = { status: 'listening', language: 'th' } as const;

test('ListeningStrip_WhenLinesArrive_ShouldKeepItsHeight', async ({ mount, page }) => {
  await page.setViewportSize(PORTRAIT);
  const component = await mount(
    <FakeListenProvider overrides={{ ...listening, readingSeq: 1, nextSeq: null }}>
      <ListeningStrip feed={feedOf(line(1, 'สั้น'))} />
    </FakeListenProvider>,
  );
  const strip = page.getByTestId(IDS.strip);
  const before = await strip.boundingBox();
  await component.update(
    <FakeListenProvider overrides={{ ...listening, readingSeq: 2, nextSeq: 3 }}>
      <ListeningStrip feed={feedOf(line(2, LONG + LONG), line(3, LONG))} />
    </FakeListenProvider>,
  );
  await expect(page.getByText(LONG + LONG)).toBeVisible();
  const after = await strip.boundingBox();
  expect(after?.height).toBe(before?.height);
  await component.update(
    <FakeListenProvider overrides={{ ...listening, readingSeq: 3, nextSeq: null }}>
      <ListeningStrip feed={feedOf(line(3, LONG))} />
    </FakeListenProvider>,
  );
  expect((await strip.boundingBox())?.height).toBe(before?.height);
});

test('ListeningStrip_WhenReading_ShouldMarkTheLineBeingReadAndDimTheNext', async ({
  mount,
  page,
}) => {
  await page.setViewportSize(PORTRAIT);
  await mount(
    <FakeListenProvider overrides={{ ...listening, readingSeq: 1, nextSeq: 2 }}>
      <ListeningStrip feed={feedOf(line(1, 'อ่านอยู่'), line(2, 'บรรทัดถัดไป'))} />
    </FakeListenProvider>,
  );
  const reading = page.getByText('อ่านอยู่');
  const next = page.getByText('บรรทัดถัดไป');
  await expect(reading).toHaveAttribute('data-line', 'reading');
  await expect(reading).toHaveCSS('border-left-width', '2px');
  await expect(next).toHaveAttribute('data-line', 'next');
  await expect(next).toHaveCSS('border-left-width', '0px');
  await expect(page.getByText('Listening · ไทย')).toBeVisible();
});

test('ListeningStrip_WhenReadingLineLeftTheFeed_ShouldShowNothingForIt', async ({
  mount,
  page,
}) => {
  await page.setViewportSize(PORTRAIT);
  await mount(
    <FakeListenProvider overrides={{ ...listening, readingSeq: 9, nextSeq: 2 }}>
      <ListeningStrip feed={feedOf(line(2, 'บรรทัดถัดไป'))} />
    </FakeListenProvider>,
  );
  await expect(page.locator('[data-line="reading"]')).toHaveCount(0);
  await expect(page.getByText('บรรทัดถัดไป')).toBeVisible();
});

test('ListeningStrip_WhenSkipped_ShouldShowSkipNoteInReservedRow', async ({ mount, page }) => {
  await page.setViewportSize(PORTRAIT);
  await page.clock.install({ time: 0 });
  await mount(
    <FakeListenProvider
      overrides={{ ...listening, readingSeq: 1, nextSeq: null, skipped: 2, skippedAt: 0 }}
    >
      <ListeningStrip feed={feedOf(line(1, 'อ่านอยู่'))} />
    </FakeListenProvider>,
  );
  const strip = page.getByTestId(IDS.strip);
  const note = page.getByTestId(IDS.skipNote);
  await expect(note).toHaveText('Skipped 2 lines to stay live');
  const withNote = await strip.boundingBox();
  // The note goes after 6 seconds and the strip does not move.
  await page.clock.runFor(6500);
  await expect(note).toHaveCount(0);
  expect((await strip.boundingBox())?.height).toBe(withNote?.height);
});

test('ListeningStrip_WhenOneSkipped_ShouldSaySkipped1Line', async ({ mount, page }) => {
  await page.clock.install({ time: 0 });
  await mount(
    <FakeListenProvider overrides={{ ...listening, skipped: 1, skippedAt: 0 }}>
      <ListeningStrip feed={feedOf()} />
    </FakeListenProvider>,
  );
  await expect(page.getByTestId(IDS.skipNote)).toHaveText('Skipped 1 line to stay live');
});

test('ListeningStrip_WhenSkippedLongAgo_ShouldShowNoNote', async ({ mount, page }) => {
  await page.clock.install({ time: 0 });
  await page.clock.fastForward(10_000);
  await mount(
    <FakeListenProvider overrides={{ ...listening, skipped: 3, skippedAt: 1000 }}>
      <ListeningStrip feed={feedOf()} />
    </FakeListenProvider>,
  );
  await expect(page.getByTestId(IDS.strip)).toBeVisible();
  await page.clock.runFor(1);
  await expect(page.getByTestId(IDS.skipNote)).toHaveCount(0);
});

test('ListeningStrip_WhenStopTapped_ShouldStop', async ({ mount, page }) => {
  await page.setViewportSize(PORTRAIT);
  await installAppBridge(page);
  await mount(
    <GuestLanguageContext value="th">
      <GuestFollowingHarness
        view={guestView('live')}
        status="live"
        captionsState={captionsState('pausedLeftApp', LIVE)}
        lines={[line(1, 'อ่านอยู่')]}
      />
    </GuestLanguageContext>,
  );
  await page.evaluate(() => {
    window.dispatchEvent(
      new MessageEvent('message', {
        data: JSON.stringify({
          type: 'listenState',
          status: 'listening',
          readingSeq: 1,
          nextSeq: null,
          skipped: 0,
          skippedAt: null,
        }),
      }),
    );
  });
  await expect(page.getByText('อ่านอยู่')).toHaveAttribute('data-line', 'reading');
  await page.getByTestId(IDS.stop).click();
  expect(await appPosts(page)).toContainEqual({ type: 'stopTapped' });
});

test('ResumeBanner_WhenResumable_ShouldOfferResume', async ({ mount, page }) => {
  await page.setViewportSize(PORTRAIT);
  await mount(
    <FakeListenProvider overrides={{ status: 'resumable', language: 'th' }}>
      <ResumeBanner />
    </FakeListenProvider>,
  );
  const banner = page.getByTestId(IDS.resumeBanner);
  await expect(banner).toContainText('Listening stopped when your screen locked.');
  await expect(banner.getByTestId(IDS.resume)).toHaveText('Resume');
});

test('ResumeBanner_WhenNotResumable_ShouldRenderNothing', async ({ mount }) => {
  const component = await mount(
    <FakeListenProvider overrides={{ status: 'listening', language: 'th' }}>
      <ResumeBanner />
    </FakeListenProvider>,
  );
  await expect(component).toBeEmpty();
});

test('ListeningStrip_WhenSpeakerPaused_ShouldShowBuiltStatusLine', async ({ mount, page }) => {
  await page.setViewportSize(PORTRAIT);
  await mount(
    <FakeListenProvider overrides={{ ...listening, readingSeq: 1, nextSeq: null }}>
      <ListeningStrip
        feed={{
          state: captionsState('pausedLeftApp', {
            state: 'paused',
            pausedBy: 'speaker',
            speakerName: 'Sam Rivera',
          }),
          lines: [line(1, 'อ่านอยู่')],
          partial: null,
        }}
      />
    </FakeListenProvider>,
  );
  await expect(page.getByText('Sam Rivera paused subtitles')).toBeVisible();
  await expect(page.getByText('Listening · ไทย')).toBeVisible();
  await expect(page.getByTestId(IDS.stop)).toBeVisible();
});

test('ListeningStrip_WhenAppPaused_ShouldShowPausedWithResume', async ({ mount, page }) => {
  await page.setViewportSize(PORTRAIT);
  await mount(
    <FakeListenProvider overrides={{ status: 'paused', language: 'th', readingSeq: 1 }}>
      <ListeningStrip feed={feedOf(line(1, 'อ่านอยู่'))} />
    </FakeListenProvider>,
  );
  await expect(page.getByText('Paused · ไทย')).toBeVisible();
  await expect(page.getByTestId(IDS.resume)).toHaveText('Resume');
  await expect(page.getByTestId(IDS.stop)).toHaveCount(0);
});

test('screenshot: ListeningStrip_WhenListening_ShouldMatchScreenshot', async ({ mount, page }) => {
  await page.setViewportSize(PORTRAIT);
  await mount(
    <div className="w-[366px] bg-(--sw-night) p-3">
      <FakeListenProvider overrides={{ ...listening, readingSeq: 1, nextSeq: 2 }}>
        <ListeningStrip feed={feedOf(line(1, LONG), line(2, LONG))} />
      </FakeListenProvider>
    </div>,
  );
  await expect(page.getByTestId(IDS.strip)).toHaveScreenshot('listening-strip-390.png');
});

test('screenshot: ListeningStrip_WhenSkipped_ShouldMatchScreenshot', async ({ mount, page }) => {
  await page.setViewportSize(PORTRAIT);
  await page.clock.install({ time: 0 });
  await mount(
    <div className="w-[366px] bg-(--sw-night) p-3">
      <FakeListenProvider
        overrides={{ ...listening, readingSeq: 2, nextSeq: null, skipped: 2, skippedAt: 0 }}
      >
        <ListeningStrip feed={feedOf(line(2, LONG))} />
      </FakeListenProvider>
    </div>,
  );
  await expect(page.getByTestId(IDS.skipNote)).toBeVisible();
  await expect(page.getByTestId(IDS.strip)).toHaveScreenshot('listening-strip-skipped-390.png');
});
