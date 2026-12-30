import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { runningHere } from '../test-support/fixtures/countdown';
import { audienceState, guestView } from '../test-support/fixtures/guestStates';
import { GuestPage } from './GuestPage';
import type { GuestView } from './guestView';

// What the page hands GuestLive from its one read of the view.
const fake = vi.hoisted(() => ({ get: vi.fn(), views: [] as unknown[] }));

vi.mock('./GuestLive', () => ({
  GuestLive: ({ view }: { view: unknown }) => {
    fake.views.push(view);
    return null;
  },
}));
vi.mock('../api/client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../api/client')>()),
  api: { get: fake.get },
}));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;
afterEach(() => act(() => root.unmount()));

describe('GuestPage countdown', () => {
  it('stamps the countdown of the first read', async () => {
    fake.get.mockResolvedValue({
      ...guestView('live'),
      state: audienceState({ countdown: runningHere() }),
    });
    root = createRoot(document.createElement('div'));

    await act(async () =>
      root.render(
        createElement(
          MemoryRouter,
          { initialEntries: ['/j/482913'] },
          createElement(
            Routes,
            null,
            createElement(Route, { path: '/j/:code', element: createElement(GuestPage) }),
          ),
        ),
      ),
    );

    const view = fake.views.at(-1) as GuestView;
    expect(view.state.countdown?.clock?.receivedAt).toEqual(expect.any(Number));
  });
});
