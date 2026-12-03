import { test, expect } from '@playwright/experimental-ct-react';
import { audienceState } from '../../test-support/fixtures/guestStates';
import { FakeListenProvider } from '../../test-support/listen/fakeListen';
import { PollChip } from './PollChip';
import { OverlayListenButton } from './OverlayListenButton';
import { ListeningRail } from './ListeningRail';

test('ListeningRail_WhenMounted_ShouldRenderNothing', async ({ mount }) => {
  const component = await mount(
    <FakeListenProvider>
      <ListeningRail />
    </FakeListenProvider>,
  );
  await expect(component).toBeEmpty();
});

test('OverlayListenButton_WhenMounted_ShouldRenderNothing', async ({ mount }) => {
  const component = await mount(
    <FakeListenProvider>
      <OverlayListenButton />
    </FakeListenProvider>,
  );
  await expect(component).toBeEmpty();
});

test('PollChip_WhenMounted_ShouldRenderNothing', async ({ mount }) => {
  const component = await mount(
    <FakeListenProvider>
      <PollChip state={audienceState()} />
    </FakeListenProvider>,
  );
  await expect(component).toBeEmpty();
});
