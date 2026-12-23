import { test, expect } from '@playwright/experimental-ct-react';
import { BoundaryProbe } from '../test-support/BoundaryProbe';

for (const [what, reported] of [
  ['string', 'Rendering failed: the diagram has no nodes'],
  ['nothing', 'Rendering failed: undefined'],
  ['error', 'Rendering failed: the diagram has no edges'],
] as const) {
  test(`a drawing that throws ${what} ends with its reason and does not take the page down`, async ({
    mount,
  }) => {
    const component = await mount(<BoundaryProbe what={what} />);

    await expect(component).toHaveAttribute('data-result', reported);
  });
}
