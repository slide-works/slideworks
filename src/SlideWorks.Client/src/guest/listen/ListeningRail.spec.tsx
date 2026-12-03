import { test, expect } from '@playwright/experimental-ct-react';
import { FakeListenProvider } from '../../test-support/listen/fakeListen';
import { ListeningRail } from './ListeningRail';

test('ListeningRail_WhenMounted_ShouldRenderNothing', async ({ mount }) => {
  const component = await mount(
    <FakeListenProvider>
      <ListeningRail />
    </FakeListenProvider>,
  );
  await expect(component).toBeEmpty();
});
