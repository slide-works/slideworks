import { test, expect } from '@playwright/experimental-ct-react';
import { FakeListenProvider } from '../../test-support/listen/fakeListen';
import { ResumeBanner } from './ResumeBanner';
import { ListeningStrip } from './ListeningStrip';

test('ListeningStrip_WhenMounted_ShouldRenderNothing', async ({ mount }) => {
  const component = await mount(
    <FakeListenProvider>
      <ListeningStrip />
    </FakeListenProvider>,
  );
  await expect(component).toBeEmpty();
});

test('ResumeBanner_WhenMounted_ShouldRenderNothing', async ({ mount }) => {
  const component = await mount(
    <FakeListenProvider>
      <ResumeBanner />
    </FakeListenProvider>,
  );
  await expect(component).toBeEmpty();
});
