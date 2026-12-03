import { test, expect } from '@playwright/experimental-ct-react';
import { FakeListenProvider } from '../../test-support/listen/fakeListen';
import { CaptionsMenu } from './CaptionsMenu';

test('CaptionsMenu_WhenMounted_ShouldRenderNothing', async ({ mount }) => {
  const component = await mount(
    <FakeListenProvider>
      <CaptionsMenu />
    </FakeListenProvider>,
  );
  await expect(component).toBeEmpty();
});
