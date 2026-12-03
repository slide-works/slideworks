import { test, expect } from '@playwright/experimental-ct-react';
import { FakeListenProvider } from '../../test-support/listen/fakeListen';
import { ListenSheet } from './ListenSheet';

test('ListenSheet_WhenMounted_ShouldRenderNothing', async ({ mount }) => {
  const component = await mount(
    <FakeListenProvider>
      <ListenSheet placement="bottom" />
    </FakeListenProvider>,
  );
  await expect(component).toBeEmpty();
});
