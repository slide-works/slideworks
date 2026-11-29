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

// The scheme and host of a URL ("https://host:port"), or null when it has none. Parsed by hand: React Native's URL
// polyfill does not implement `origin`.
export function originOf(url: string | undefined): string | null {
  const match = url === undefined ? null : /^(https?:\/\/[^/?#]+)/i.exec(url);
  return match === null ? null : match[1].toLowerCase();
}

// True when `candidate` is the minted speaker page itself: the same URL, ignoring the #token fragment.
export function isSpeakerPage(candidate: string | undefined, minted: string): boolean {
  return candidate !== undefined && candidate.split('#')[0] === minted.split('#')[0];
}
