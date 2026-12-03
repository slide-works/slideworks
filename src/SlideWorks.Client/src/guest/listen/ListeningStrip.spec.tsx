import { test, expect } from '@playwright/experimental-ct-react';
import type { CaptionFeed } from '../../captions/captionFeed';
import { captionLine, captionsState } from '../../test-support/fixtures/captions';
import { installAppBridge, appPosts } from '../../test-support/listen/appBridge';
import { FakeListenProvider } from '../../test-support/listen/fakeListen';
import {
  GuestFollowingHarness,
  type GuestFollowingTestHandle,
} from '../../test-support/listen/GuestFollowingHarness';
import { guestView } from '../../test-support/fixtures/guestStates';
import { GuestLanguageContext } from '../language/GuestLanguageContext';
import { CAPTIONS_TEST_IDS } from '../../captions/testIds';
import { SubtitleStrip } from '../captions/SubtitleStrip';
import { GUEST_TEST_IDS } from '../testIds';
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
  await expect(page.getByTestId(IDS.readingLine)).toHaveText(LONG + LONG);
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
  const reading = page.getByTestId(IDS.readingLine);
  const next = page.getByTestId(IDS.nextLine);
  await expect(reading).toHaveText('อ่านอยู่');
  await expect(reading).toHaveCSS('border-left-width', '2px');
  await expect(next).toHaveText('บรรทัดถัดไป');
  await expect(next).toHaveCSS('border-left-width', '0px');
  await expect(page.getByTestId(IDS.stripHeader)).toHaveText('Listening · ไทย');
});

test('ListeningStrip_WhenListenerLagsTwoLines_ShouldKeepTheReadingAndNextLines', async ({
  mount,
  page,
}) => {
  await page.setViewportSize(PORTRAIT);
  const overrides = { ...listening, readingSeq: 1, nextSeq: 2 };
  const component = await mount(
    <FakeListenProvider overrides={overrides}>
      <ListeningStrip feed={feedOf(line(1, 'หนึ่ง'))} />
    </FakeListenProvider>,
  );
  await component.update(
    <FakeListenProvider overrides={overrides}>
      <ListeningStrip feed={feedOf(line(1, 'หนึ่ง'), line(2, 'สอง'))} />
    </FakeListenProvider>,
  );
  await component.update(
    <FakeListenProvider overrides={overrides}>
      <ListeningStrip feed={feedOf(line(2, 'สอง'), line(3, 'สาม'))} />
    </FakeListenProvider>,
  );
  await expect(page.getByTestId(IDS.readingLine)).toHaveText('หนึ่ง');
  await expect(page.getByTestId(IDS.nextLine)).toHaveText('สอง');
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
  await expect(page.getByTestId(IDS.readingLine)).toHaveCount(0);
  await expect(page.getByTestId(IDS.nextLine)).toHaveText('บรรทัดถัดไป');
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
  await expect(page.getByTestId(IDS.readingLine)).toHaveText('อ่านอยู่');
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
  await expect(page.getByTestId(CAPTIONS_TEST_IDS.guestPaused)).toHaveText(
    'Sam Rivera paused subtitles',
  );
  await expect(page.getByTestId(IDS.stripHeader)).toHaveText('Listening · ไทย');
  await expect(page.getByTestId(IDS.stop)).toBeVisible();
});

test('ListeningStrip_WhenAppPaused_ShouldShowPausedWithResume', async ({ mount, page }) => {
  await page.setViewportSize(PORTRAIT);
  await mount(
    <FakeListenProvider overrides={{ status: 'paused', language: 'th', readingSeq: 1 }}>
      <ListeningStrip feed={feedOf(line(1, 'อ่านอยู่'))} />
    </FakeListenProvider>,
  );
  await expect(page.getByTestId(IDS.stripHeader)).toHaveText('Paused · ไทย');
  await expect(page.getByTestId(IDS.resume)).toHaveText('Resume');
  await expect(page.getByTestId(IDS.stop)).toHaveCount(0);
});

const stripOf = (feed: CaptionFeed) => (
  <div className="w-[366px] bg-(--sw-night) p-3">
    <SubtitleStrip feed={feed} hidden={false} onHide={() => undefined} onShow={() => undefined} />
  </div>
);

test('screenshot: ListeningStrip_WhenListening_ShouldMatchScreenshot', async ({ mount, page }) => {
  await page.setViewportSize(PORTRAIT);
  await mount(
    <FakeListenProvider overrides={{ ...listening, readingSeq: 1, nextSeq: 2 }}>
      {stripOf(feedOf(line(1, LONG), line(2, LONG)))}
    </FakeListenProvider>,
  );
  await expect(page.getByTestId(CAPTIONS_TEST_IDS.guestStrip)).toHaveScreenshot(
    'listening-strip-390.png',
  );
});

test('screenshot: ListeningStrip_WhenSkipped_ShouldMatchScreenshot', async ({ mount, page }) => {
  await page.setViewportSize(PORTRAIT);
  await page.clock.install({ time: 0 });
  await mount(
    <FakeListenProvider
      overrides={{ ...listening, readingSeq: 2, nextSeq: null, skipped: 2, skippedAt: 0 }}
    >
      {stripOf(feedOf(line(2, LONG)))}
    </FakeListenProvider>,
  );
  await expect(page.getByTestId(IDS.skipNote)).toBeVisible();
  await expect(page.getByTestId(CAPTIONS_TEST_IDS.guestStrip)).toHaveScreenshot(
    'listening-strip-skipped-390.png',
  );
});

test('ListeningStrip_WhenListening_ShouldTurnTheStripItselfViolet', async ({ mount, page }) => {
  await page.setViewportSize(PORTRAIT);
  await mount(
    <FakeListenProvider overrides={{ ...listening, readingSeq: 1, nextSeq: null }}>
      {stripOf(feedOf(line(1, 'อ่านอยู่')))}
    </FakeListenProvider>,
  );
  const outer = page.getByTestId(CAPTIONS_TEST_IDS.guestStrip);
  await expect(outer).toHaveCSS(
    'border-top-color',
    /^oklab\(0\.70\d* 0\.07\d* -0\.16\d* \/ 0\.4\)$/,
  );
  // The listening content is not a second card: no border or padding of its own.
  await expect(page.getByTestId(IDS.strip)).toHaveCSS('border-top-width', '0px');
  await expect(page.getByTestId(IDS.strip)).toHaveCSS('padding-top', '0px');
});

test('ListeningStrip_WhenSkipAlreadyExpired_ShouldNeverPaintTheNote', async ({ mount, page }) => {
  await page.clock.install({ time: 0 });
  await page.clock.pauseAt(10_000);
  await mount(
    <FakeListenProvider overrides={{ ...listening, skipped: 3, skippedAt: 1000 }}>
      <ListeningStrip feed={feedOf()} />
    </FakeListenProvider>,
  );
  // No timer has run (the clock is frozen), so only the first render decided this.
  await expect(page.getByTestId(IDS.strip)).toBeVisible();
  await expect(page.getByTestId(IDS.skipNote)).toHaveCount(0);
});

for (const room of ['qa-off', 'qa-on'] as const) {
  test(`ResumeBanner_WhenItAppearsWith_${room}_ShouldSitInsideTheSlideAndNotMoveIt`, async ({
    mount,
    page,
  }) => {
    await page.setViewportSize(PORTRAIT);
    await mount(
      <GuestLanguageContext value="th">
        <GuestFollowingHarness
          view={room === 'qa-off' ? guestView('live', { room: null }) : guestView('live')}
          status="live"
          captionsState={captionsState('pausedLeftApp', { ...LIVE, listening: ['en'] })}
          lines={[line(1, 'อ่านอยู่')]}
        />
      </GuestLanguageContext>,
    );
    const slide = page.getByTestId(GUEST_TEST_IDS.slide);
    await expect(slide).toBeVisible();
    await page.getByTestId(IDS.listenButton).click();
    await page.getByTestId(IDS.start).click();
    await expect(page.getByTestId(IDS.stop)).toBeVisible();
    const before = await slide.boundingBox();
    // The browser refuses to speak: the real controller goes resumable and the banner appears.
    await page.evaluate(
      (next) => {
        const handle = (window as unknown as { __guestFollowingTest: GuestFollowingTestHandle })
          .__guestFollowingTest;
        handle.emit(next);
      },
      line(2, 'บรรทัดถัดไป'),
    );
    await expect
      .poll(() =>
        page.evaluate(
          () =>
            (window as unknown as { __guestFollowingTest: GuestFollowingTestHandle })
              .__guestFollowingTest.engine.spoken.length,
        ),
      )
      .toBeGreaterThan(0);
    await page.evaluate(() => {
      const handle = (window as unknown as { __guestFollowingTest: GuestFollowingTestHandle })
        .__guestFollowingTest;
      handle.engine.spoken.at(-1)!.on.fail('notAllowed');
    });
    const banner = page.getByTestId(IDS.resumeBanner);
    await expect(banner).toBeVisible();
    const box = await banner.boundingBox();
    expect(box!.y).toBeGreaterThanOrEqual(before!.y);
    expect(box!.y + box!.height).toBeLessThanOrEqual(before!.y + before!.height);
    expect(await slide.boundingBox()).toEqual(before);
  });
}

test('ListeningStrip_WhenTheSpeakerPauses_ShouldKeepItsHeight', async ({ mount, page }) => {
  await page.setViewportSize(PORTRAIT);
  const feed = (state: CaptionFeed['state']): CaptionFeed => ({
    state,
    lines: [line(1, LONG), line(2, LONG)],
    partial: null,
  });
  const overrides = { ...listening, readingSeq: 1, nextSeq: 2 };
  const component = await mount(
    <FakeListenProvider overrides={overrides}>
      <ListeningStrip feed={feed(captionsState('pausedLeftApp', LIVE))} />
    </FakeListenProvider>,
  );
  const strip = page.getByTestId(IDS.strip);
  await expect(page.getByTestId(IDS.readingLine)).toBeVisible();
  const before = await strip.boundingBox();
  await component.update(
    <FakeListenProvider overrides={overrides}>
      <ListeningStrip
        feed={feed(
          captionsState('pausedLeftApp', {
            state: 'paused',
            pausedBy: 'speaker',
            speakerName: 'Sam Rivera',
          }),
        )}
      />
    </FakeListenProvider>,
  );
  await expect(page.getByTestId(CAPTIONS_TEST_IDS.guestPaused)).toBeVisible();
  expect((await strip.boundingBox())?.height).toBe(before?.height);
});
