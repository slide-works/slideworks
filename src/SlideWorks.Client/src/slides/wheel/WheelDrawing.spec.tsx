import { test, expect } from '@playwright/experimental-ct-react';
import { lookViewOf } from '../../test-support/fixtures/lookViewOf';
import { readyWheel, WHEEL_KEY } from '../../test-support/fixtures/wheel';
import { fontsLoaded } from '../../test-support/phone';
import { WheelSourceProvider } from '../../wheel/WheelSource';
import { SlideRenderer } from '../SlideRenderer';
import { SLIDE_WHEEL_TEST_IDS as IDS } from './testIds';

test.use({ viewport: { width: 1920, height: 1080 } });

// The entries that are hardest to set: Thai, forty wide capitals, no space, and an emoji.
const ENTRIES = [
  'Supercalifragilisticexpialidocious-names',
  'W'.repeat(40),
  'ใครจะเป็นคนเริ่มตรวจสอบงานของเราก่อน',
  '🎉 Party planning',
  'Sam Rivera',
  'Alex Chen',
];

test('screenshot: Thai, wide and unbroken entries', async ({ mount, page }) => {
  const wheel = {
    ...readyWheel(),
    total: ENTRIES.length,
    on: ENTRIES.length,
    last: { index: 2, name: ENTRIES[2]! },
    before: [ENTRIES[1]!],
  };
  await mount(
    <div style={{ width: 1920, height: 1080 }}>
      <WheelSourceProvider source={{ wheel }}>
        <SlideRenderer
          slide={{
            number: 3,
            layout: 'wheel',
            part: null,
            deepDive: false,
            wheel: { key: WHEEL_KEY },
            slots: { headline: 'Who shares their check first?', entries: ENTRIES },
          }}
          deck={{
            title: 'Guardrails workshop',
            author: 'Sam Rivera',
            parts: [],
            look: lookViewOf('talk', 'cobalt'),
            deepDives: [],
          }}
          total={5}
          step={0}
        />
      </WheelSourceProvider>
    </div>,
  );
  await fontsLoaded(page);
  await expect(page.getByTestId(IDS.picked)).toHaveText(ENTRIES[2]!);
  await expect(page).toHaveScreenshot('wheel-awkward.png');
});
