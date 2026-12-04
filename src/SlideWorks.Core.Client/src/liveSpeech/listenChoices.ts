// Remembered listening choices (contract C5), shared by the web guest page and the app. Every function is synchronous and
// never throws: an unreadable or unknown stored value reads as its default, and a store that refuses a write loses it.

// Where the voice plays (D32). Headphones carry the output's id and name as the native module reports them.
export type PlaysOn =
  | { kind: 'automatic' }
  | { kind: 'loudspeaker' }
  | { kind: 'earpiece' }
  | { kind: 'headphones'; id: string; name: string };

export type ListenRate = 0.8 | 1 | 1.25 | 1.5;
export type ZhHantVoice = 'zh-HK' | 'zh-TW';

export type ListenChoices = {
  rate: ListenRate;
  zhHant: ZhHantVoice | null;
  captionSize: 's' | 'm' | 'l';
  captionPlace: 'over' | 'below';
  captionsShown: boolean;
  playsOn: PlaysOn;
};

// The web's localStorage and the app's kvStore both fit this.
export type ChoiceStore = {
  getItem(k: string): string | null;
  setItem(k: string, v: string): void;
};

export const LISTEN_KEYS = {
  voicePrefix: 'sw.listen.voice.',
  rate: 'sw.listen.rate',
  zhHant: 'sw.listen.zhHant',
  captionSize: 'sw.captions.size',
  captionPlace: 'sw.captions.place',
  captionsShown: 'sw.captions.shown',
  playsOn: 'sw.listen.playsOn',
} as const;

export const LISTEN_DEFAULTS: ListenChoices = {
  rate: 1,
  zhHant: null,
  captionSize: 'm',
  captionPlace: 'over',
  captionsShown: true,
  playsOn: { kind: 'automatic' },
};

const ZH_HANT: readonly ZhHantVoice[] = ['zh-HK', 'zh-TW'];
const RATES: readonly ListenRate[] = [0.8, 1, 1.25, 1.5];

function read(store: ChoiceStore, key: string): string | null {
  try {
    return store.getItem(key);
  } catch {
    return null;
  }
}

function write(store: ChoiceStore, key: string, value: string): void {
  try {
    store.setItem(key, value);
  } catch {
    // A store that refuses the write (private mode, full) loses the choice; the next read gives the default.
  }
}

function parsePlaysOn(raw: string | null): PlaysOn {
  if (raw === null) return LISTEN_DEFAULTS.playsOn;
  try {
    const value: unknown = JSON.parse(raw);
    if (typeof value !== 'object' || value === null) return LISTEN_DEFAULTS.playsOn;
    const { kind, id, name } = value as { kind?: unknown; id?: unknown; name?: unknown };
    if (kind === 'automatic' || kind === 'loudspeaker' || kind === 'earpiece') return { kind };
    if (kind === 'headphones' && typeof id === 'string' && typeof name === 'string') {
      return { kind, id, name };
    }
  } catch {
    // Unreadable: the default below.
  }
  return LISTEN_DEFAULTS.playsOn;
}

function parseOneOf<T extends string>(raw: string | null, allowed: readonly T[], fallback: T): T {
  return allowed.find((candidate) => candidate === raw) ?? fallback;
}

export function readChoices(store: ChoiceStore): ListenChoices {
  const rate = Number(read(store, LISTEN_KEYS.rate));
  const shown = read(store, LISTEN_KEYS.captionsShown);
  return {
    rate: RATES.find((candidate) => candidate === rate) ?? LISTEN_DEFAULTS.rate,
    zhHant: ZH_HANT.find((candidate) => candidate === read(store, LISTEN_KEYS.zhHant)) ?? null,
    captionSize: parseOneOf(
      read(store, LISTEN_KEYS.captionSize),
      ['s', 'm', 'l'],
      LISTEN_DEFAULTS.captionSize,
    ),
    captionPlace: parseOneOf(
      read(store, LISTEN_KEYS.captionPlace),
      ['over', 'below'],
      LISTEN_DEFAULTS.captionPlace,
    ),
    captionsShown:
      shown === 'false' ? false : shown === 'true' ? true : LISTEN_DEFAULTS.captionsShown,
    playsOn: parsePlaysOn(read(store, LISTEN_KEYS.playsOn)),
  };
}

const KEY_OF: { [K in keyof ListenChoices]: string } = {
  rate: LISTEN_KEYS.rate,
  zhHant: LISTEN_KEYS.zhHant,
  captionSize: LISTEN_KEYS.captionSize,
  captionPlace: LISTEN_KEYS.captionPlace,
  captionsShown: LISTEN_KEYS.captionsShown,
  playsOn: LISTEN_KEYS.playsOn,
};

export function writeChoice<K extends keyof ListenChoices>(
  store: ChoiceStore,
  key: K,
  value: ListenChoices[K],
): void {
  // zhHant null is stored as the empty string, which reads back as null (the sheet asks again).
  const text = key === 'playsOn' ? JSON.stringify(value) : value === null ? '' : String(value);
  write(store, KEY_OF[key], text);
}

// The voice picked per guest language, or null to pick by the shared rules (C4).
export function readVoice(store: ChoiceStore, language: string): string | null {
  const raw = read(store, LISTEN_KEYS.voicePrefix + language);
  return raw === null || raw === '' ? null : raw;
}

export function writeVoice(store: ChoiceStore, language: string, voiceId: string): void {
  write(store, LISTEN_KEYS.voicePrefix + language, voiceId);
}
