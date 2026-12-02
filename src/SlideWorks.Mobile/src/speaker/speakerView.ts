import type { FromPageMessage, ToPageMessage } from '@slideworks/core/liveSpeech/speakerView';

// The speaker page's message protocol (L7; sample speaker-view-messages.json). The app posts JSON strings to the page and
// reads JSON strings from it.
export function showMessage(slide: number, step: number, black: boolean): string {
  const message: ToPageMessage = { type: 'show', slide, step, black };
  return JSON.stringify(message);
}

export function reloadMessage(): string {
  const message: ToPageMessage = { type: 'reload' };
  return JSON.stringify(message);
}

// Null for anything that isn't one of the page's three messages.
export function parseFromPage(data: string): FromPageMessage | null {
  let value: unknown;
  try {
    value = JSON.parse(data);
  } catch {
    return null;
  }
  if (typeof value !== 'object' || value === null) return null;
  const { type } = value as { type?: unknown };
  const fields = value as Record<string, unknown>;
  if (type === 'expired') return { type };
  if (type === 'ready' && typeof fields.slides === 'number') return { type, slides: fields.slides };
  if (type === 'shown' && typeof fields.slide === 'number' && typeof fields.step === 'number')
    return { type, slide: fields.slide, step: fields.step };
  return null;
}

// "scheme://host[:port]" of an http(s) URL, normalised: scheme and host lower-cased, a trailing dot and the scheme's
// default port (:443, :80) dropped. Null for anything else, including a URL with userinfo. Parsed by hand: React
// Native's URL polyfill does not implement `origin`.
export function originOf(url: string | undefined): string | null {
  const match = url === undefined ? null : /^(https?):\/\/([^/?#]*)/i.exec(url);
  if (match === null || match[2].includes('@')) return null;
  const scheme = match[1].toLowerCase();
  const authority = /^(.*?)(?::(\d*))?$/.exec(match[2].toLowerCase());
  const host = authority?.[1].replace(/\.$/, '') ?? '';
  const port = authority?.[2] ?? '';
  if (host === '') return null;
  const isDefault = port === '' || port === (scheme === 'https' ? '443' : '80');
  return isDefault ? `${scheme}://${host}` : `${scheme}://${host}:${port}`;
}

// True when `candidate` is the minted speaker page itself: the same origin, path and query, ignoring the #token
// fragment.
export function isSpeakerPage(candidate: string | undefined, minted: string): boolean {
  const origin = originOf(candidate);
  if (candidate === undefined || origin === null || origin !== originOf(minted)) return false;
  const rest = (url: string) => url.replace(/^https?:\/\/[^/?#]*/i, '').split('#')[0];
  return rest(candidate) === rest(minted);
}
