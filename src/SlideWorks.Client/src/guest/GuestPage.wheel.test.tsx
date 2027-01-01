import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { audienceState, guestView } from '../test-support/fixtures/guestStates';
import { guestWheel } from '../test-support/fixtures/wheel';
import { GuestPage } from './GuestPage';
import type { GuestView } from './guestView';

// The first read stamps the wheel's spin before the live page gets the view.
const seen = vi.hoisted(() => ({ view: undefined as unknown, get: vi.fn() }));

vi.mock('./GuestLive', () => ({
  GuestLive: ({ view }: { view: unknown }) => {
    seen.view = view;
    return null;
  },
}));
vi.mock('../api/client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../api/client')>()),
  api: { get: seen.get },
}));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;

afterEach(() => act(() => root.unmount()));

describe('GuestPage and the wheel', () => {
  it('stamps the spin of the view it reads', async () => {
    seen.get.mockResolvedValue({
      ...guestView('live'),
      state: audienceState({ wheel: guestWheel() }),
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

    const view = seen.view as GuestView;
    expect(typeof view.state.wheel?.spin?.clock.receivedAt).toBe('number');
  });
});
