import { act, createElement, useEffect } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { CaptionSource } from '../../captions/captionFeed';
import { useGuestCaptions, type GuestCaptions } from './useGuestCaptions';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const source: CaptionSource = { subscribe: () => () => {}, latestState: null };
let root: Root;
let host: HTMLElement;
const seen: { latest: GuestCaptions | null } = { latest: null };
const latest = () => seen.latest!;

function Probe({ code }: { code: string }) {
  const captions = useGuestCaptions(code, source);
  useEffect(() => {
    seen.latest = captions;
  });
  return null;
}

const mountFor = (code: string) => {
  host = document.createElement('div');
  root = createRoot(host);
  act(() => root.render(createElement(Probe, { code })));
};

beforeEach(() => sessionStorage.clear());
afterEach(() => act(() => root.unmount()));

describe('useGuestCaptions', () => {
  it('useGuestCaptions_WhenHidden_ShouldRememberForJoinCodeOnly', () => {
    mountFor('482913');
    expect(latest().hidden).toBe(false);
    act(() => latest().hide());
    expect(latest().hidden).toBe(true);

    act(() => root.unmount());
    mountFor('482913');
    expect(latest().hidden).toBe(true);

    act(() => root.unmount());
    mountFor('111222');
    expect(latest().hidden).toBe(false);
  });

  it('useGuestCaptions_WhenShownAgain_ShouldForgetTheHide', () => {
    mountFor('482913');
    act(() => latest().hide());
    act(() => latest().show());
    act(() => root.unmount());
    mountFor('482913');
    expect(latest().hidden).toBe(false);
  });
});
