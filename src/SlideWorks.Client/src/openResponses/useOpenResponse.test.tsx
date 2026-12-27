import { act, createElement, useEffect } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GuestLanguageContext } from '../guest/language/GuestLanguageContext';
import { ApiError } from '../api/client';
import type { AudienceStatus } from '../guest/useAudience';
import { type OpenResponse, useOpenResponse } from './useOpenResponse';

const api = vi.hoisted(() => ({ get: vi.fn(), put: vi.fn() }));
vi.mock('../api/client', async (original) => ({
  ...(await original<typeof import('../api/client')>()),
  api,
}));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;

function Probe() {
  useOpenResponse('482913', 3, 'live');
  return null;
}

beforeEach(() => {
  api.get.mockReset();
  api.get.mockReturnValue(new Promise(() => undefined));
  root = createRoot(document.createElement('div'));
});

afterEach(async () => {
  await act(() => root.unmount());
});

describe('useOpenResponse language', () => {
  it('reads the response view in the phone language from the context', async () => {
    await act(async () =>
      root.render(createElement(GuestLanguageContext, { value: 'th' }, createElement(Probe))),
    );

    expect(api.get).toHaveBeenCalledExactlyOnceWith('/th/api/join/482913/slides/3/response');
  });

  it('reads the response view without a query when the phone has no language', async () => {
    await act(async () => root.render(createElement(Probe)));

    expect(api.get).toHaveBeenCalledExactlyOnceWith('/api/join/482913/slides/3/response');
  });
});

describe('useOpenResponse error', () => {
  const view = {
    kind: 'open-text',
    phase: 'open',
    round: 'r1',
    question: 'What did you learn?',
    number: 1,
    revision: 1,
    revealed: false,
    guests: 1,
    mineText: '',
  };
  let response: OpenResponse;

  function Card({ status }: { status: AudienceStatus }) {
    const latest = useOpenResponse('482913', 3, status);
    useEffect(() => {
      response = latest;
    });
    return null;
  }

  const show = (status: AudienceStatus) =>
    act(async () => root.render(createElement(Card, { status })));

  it('drops a failed read once a later read puts the card back, keeping the refused send', async () => {
    let failRead!: (cause: unknown) => void;
    api.get.mockResolvedValueOnce(view);
    api.get.mockReturnValueOnce(new Promise((_, reject) => (failRead = reject)));
    api.get.mockResolvedValueOnce(view);
    let refuse!: (cause: unknown) => void;
    api.put.mockReturnValueOnce(new Promise((_, reject) => (refuse = reject)));
    api.put.mockResolvedValueOnce({ text: 'Plenty' });
    await show('live');
    await show('reconnecting');
    await show('live');

    let sent!: Promise<boolean>;
    await act(async () => void (sent = response.sendText('Plenty')));
    await act(async () => failRead(new TypeError('offline')));
    expect(response.view).toBeNull();
    expect(response.error).toEqual({ code: undefined });

    await act(async () => {
      refuse(new ApiError('Conflict', 409, { code: 'stale' }));
      await sent;
    });
    expect(response.view).not.toBeNull();
    expect(response.error).toMatchObject({ code: 'stale' });

    await act(async () => void (await response.sendText('Plenty')));
    expect(response.error).toBeNull();
  });
});
