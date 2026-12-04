import { describe, expect, it } from 'vitest';
import {
  LISTEN_DEFAULTS,
  LISTEN_KEYS,
  readChoices,
  readVoice,
  writeChoice,
  writeVoice,
  type ChoiceStore,
  type PlaysOn,
} from './listenChoices';

function memoryStore(
  initial: Record<string, string> = {},
): ChoiceStore & { data: Record<string, string> } {
  const data = { ...initial };
  return {
    data,
    getItem: (k) => data[k] ?? null,
    setItem: (k, v) => {
      data[k] = v;
    },
  };
}

describe('listenChoices', () => {
  it('listenChoices_WhenNothingStored_ShouldReadDefaults', () => {
    expect(readChoices(memoryStore())).toEqual(LISTEN_DEFAULTS);
  });

  it('listenChoices_WhenValueUnreadable_ShouldReadDefault', () => {
    const store = memoryStore({
      [LISTEN_KEYS.rate]: 'fast',
      [LISTEN_KEYS.zhHant]: 'zh-CN',
      [LISTEN_KEYS.captionSize]: 'xl',
      [LISTEN_KEYS.captionPlace]: '',
      [LISTEN_KEYS.captionsShown]: 'maybe',
      [LISTEN_KEYS.playsOn]: '{not json',
    });
    expect(readChoices(store)).toEqual(LISTEN_DEFAULTS);
    store.data[LISTEN_KEYS.playsOn] = JSON.stringify({ kind: 'headphones', id: 3 });
    expect(readChoices(store).playsOn).toEqual({ kind: 'automatic' });
    store.data[LISTEN_KEYS.playsOn] = 'null';
    expect(readChoices(store).playsOn).toEqual({ kind: 'automatic' });
    store.data[LISTEN_KEYS.rate] = '2';
    expect(readChoices(store).rate).toBe(1);
  });

  it('listenChoices_WhenStoreThrows_ShouldNotThrow', () => {
    const broken: ChoiceStore = {
      getItem: () => {
        throw new Error('denied');
      },
      setItem: () => {
        throw new Error('full');
      },
    };
    expect(readChoices(broken)).toEqual(LISTEN_DEFAULTS);
    expect(() => writeChoice(broken, 'rate', 1.5)).not.toThrow();
    expect(readVoice(broken, 'th')).toBeNull();
    expect(() => writeVoice(broken, 'th', 'v')).not.toThrow();
  });

  it('writeChoice_WhenEachChoiceWritten_ShouldRoundTrip', () => {
    const store = memoryStore();
    for (const rate of [0.8, 1, 1.25, 1.5] as const) {
      writeChoice(store, 'rate', rate);
      expect(readChoices(store).rate).toBe(rate);
    }
    for (const zhHant of ['zh-HK', 'zh-TW', null] as const) {
      writeChoice(store, 'zhHant', zhHant);
      expect(readChoices(store).zhHant).toBe(zhHant);
    }
    for (const size of ['s', 'm', 'l'] as const) {
      writeChoice(store, 'captionSize', size);
      expect(readChoices(store).captionSize).toBe(size);
    }
    for (const place of ['over', 'below'] as const) {
      writeChoice(store, 'captionPlace', place);
      expect(readChoices(store).captionPlace).toBe(place);
    }
    for (const shown of [false, true]) {
      writeChoice(store, 'captionsShown', shown);
      expect(readChoices(store).captionsShown).toBe(shown);
    }
    const kinds: PlaysOn[] = [
      { kind: 'automatic' },
      { kind: 'loudspeaker' },
      { kind: 'earpiece' },
      { kind: 'headphones', id: 'bt:42', name: "Sam's earbuds" },
    ];
    for (const playsOn of kinds) {
      writeChoice(store, 'playsOn', playsOn);
      expect(readChoices(store).playsOn).toEqual(playsOn);
    }
  });

  it('writeChoice_WhenWritten_ShouldUseTheContractKeys', () => {
    const store = memoryStore();
    writeChoice(store, 'captionSize', 'l');
    writeChoice(store, 'captionsShown', false);
    writeChoice(store, 'playsOn', { kind: 'earpiece' });
    expect(store.data).toEqual({
      'sw.captions.size': 'l',
      'sw.captions.shown': 'false',
      'sw.listen.playsOn': '{"kind":"earpiece"}',
    });
  });

  it('writeVoice_WhenWrittenPerLanguage_ShouldRoundTrip', () => {
    const store = memoryStore();
    expect(readVoice(store, 'th')).toBeNull();
    writeVoice(store, 'th', 'voice-th-1');
    writeVoice(store, 'ja', 'voice-ja-1');
    expect(readVoice(store, 'th')).toBe('voice-th-1');
    expect(readVoice(store, 'ja')).toBe('voice-ja-1');
    expect(readVoice(store, 'es')).toBeNull();
    expect(store.data['sw.listen.voice.th']).toBe('voice-th-1');
  });
});
