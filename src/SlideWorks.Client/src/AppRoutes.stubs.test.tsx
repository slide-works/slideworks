import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it } from 'vitest';
import { AppRoutes } from './AppRoutes';
import { CAPTIONS_TEST_IDS } from './captions/testIds';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// The two stub routes (SW-884 L7, P1) sit outside the sign-in gates: mounting them needs no session, and each shows only
// its root test id until its task fills it in.
describe('AppRoutes stub routes', () => {
  let root: Root;
  let host: HTMLElement;
  const mountAt = async (path: string) => {
    host = document.createElement('div');
    root = createRoot(host);
    await act(async () =>
      root.render(
        createElement(MemoryRouter, { initialEntries: [path] }, createElement(AppRoutes)),
      ),
    );
  };
  afterEach(() => act(() => root.unmount()));

  it.each([
    ['/render/deck1/speaker', CAPTIONS_TEST_IDS.speakerViewPage],
    ['/app/pair', CAPTIONS_TEST_IDS.appPairPage],
  ])('AppRoutes_When%sMounted_ShouldRenderOnlyItsRootTestId', async (path, testId) => {
    await mountAt(path);
    const ids = [...host.querySelectorAll('[data-testid]')].map((el) =>
      el.getAttribute('data-testid'),
    );
    expect(ids).toEqual([testId]);
  });
});
