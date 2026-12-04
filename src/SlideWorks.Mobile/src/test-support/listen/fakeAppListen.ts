import { createElement, type ReactNode } from 'react';
import { AppListenContext } from '../../listen/useAppListen';
import type { AppListen } from '../../listen/types';

// An AppListen for specs of the sheets, the mini player and the toast: every method records its call.
export type FakeAppListen = AppListen & { readonly calls: { method: string; args: unknown[] }[] };

export function fakeAppListen(overrides: Partial<AppListen> = {}): FakeAppListen {
  const calls: FakeAppListen['calls'] = [];
  const record =
    <R>(method: string, result: R) =>
    (...args: unknown[]): R => {
      calls.push({ method, args });
      return result;
    };
  return {
    calls,
    shown: true,
    status: 'off',
    error: null,
    language: 'th',
    voices: [],
    voice: null,
    rate: 1,
    zhHant: null,
    playsOn: { kind: 'automatic' },
    outputs: [],
    playsOnRefused: null,
    pendingOutput: null,
    earpiece: 'undetermined',
    readingSeq: null,
    nextSeq: null,
    skipped: 0,
    skippedAt: null,
    lastOutput: null,
    sheetOpen: false,
    open: record('open', undefined),
    closeSheet: record('closeSheet', undefined),
    start: record('start', Promise.resolve()),
    stop: record('stop', undefined),
    pause: record('pause', undefined),
    resume: record('resume', undefined),
    previewVoice: record('previewVoice', undefined),
    choose: record('choose', Promise.resolve()),
    askEarpiece: record('askEarpiece', Promise.resolve()),
    showRoutePicker: record('showRoutePicker', undefined),
    openVoiceInstaller: record('openVoiceInstaller', Promise.resolve()),
    ...overrides,
  };
}

export function FakeAppListenProvider({
  value,
  children,
}: {
  value: AppListen;
  children: ReactNode;
}) {
  return createElement(AppListenContext.Provider, { value }, children);
}
