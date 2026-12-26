import { createI18n, type UiLanguage } from '@slideworks/core/i18n';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { I18nextProvider } from 'react-i18next';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GUEST_CLOCK_TEST_IDS } from '../testIds';
import { CardClock } from './CardClock';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;
let page: HTMLDivElement;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
  vi.stubGlobal('matchMedia', () => ({
    matches: false,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
  page = document.createElement('div');
  root = createRoot(page);
});

afterEach(async () => {
  await act(() => root.unmount());
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const said = () =>
  page.querySelector(`[data-testid="${GUEST_CLOCK_TEST_IDS.announce}"]`)!.textContent;

describe('CardClock', () => {
  it('does not say ten seconds left again when the language changes', async () => {
    const clock = { closesAt: 12_000, limitMs: 60_000, now: 0, receivedAt: performance.now() };
    const show = (language: UiLanguage) =>
      act(() =>
        root.render(
          createElement(
            I18nextProvider,
            { i18n: createI18n(language) },
            createElement(CardClock, { clock }),
          ),
        ),
      );
    await show('en');
    await act(() => vi.advanceTimersByTimeAsync(3_000));
    expect(said()).toBe('10 seconds left');

    await show('de');

    // The seconds are in the new language's form, so the switch did happen; the region kept its words.
    expect(page.textContent).toContain('9 s');
    expect(said()).toBe('10 seconds left');
  });
});
