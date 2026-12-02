import { describe, expect, it } from 'vitest';
import type { KeyValueStore } from '@slideworks/core/platform';
import {
  findMic,
  MIC_CHOICE_KEY,
  readMicChoice,
  toMicInputs,
  writeMicChoice,
  type MicInput,
} from './mics';

function memory(): KeyValueStore {
  const values = new Map<string, string>();
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => void values.set(key, value),
    removeItem: (key) => void values.delete(key),
  };
}

describe('toMicInputs', () => {
  it('names each kind and keeps one row for the phone’s built-in mics', () => {
    expect(
      toMicInputs([
        { uid: '11', name: 'SM-S921B', type: 'MicrophoneBuiltIn' },
        { uid: '12', name: 'SM-S921B', type: 'MicrophoneBuiltIn' },
        { uid: '20', name: 'SM-S921B', type: 'MicrophoneWired' },
        { uid: '31', name: 'Jabra Talk 30', type: 'BluetoothSCO' },
        { uid: '32', name: ' ', type: 'BluetoothLE' },
        { uid: 'usb', name: 'Shure MV7', type: 'USBAudio' },
      ]),
    ).toEqual<MicInput[]>([
      { id: '11', name: 'This phone', kind: 'phone' },
      { id: '20', name: 'Wired headset', kind: 'wired' },
      { id: '31', name: 'Jabra Talk 30', kind: 'bluetooth' },
      { id: '32', name: 'Bluetooth headset', kind: 'bluetooth' },
      { id: 'usb', name: 'Shure MV7', kind: 'usb' },
    ]);
  });

  it('reads iOS port types and leaves out the ones subtitles can’t use', () => {
    expect(
      toMicInputs([
        { uid: 'Built-In Microphone', name: 'iPhone Microphone', type: 'MicrophoneBuiltIn' },
        { uid: 'AA:BB:CC-tsco', name: 'AirPods Pro', type: 'BluetoothHFP' },
        { uid: 'car', name: 'Car', type: 'CarAudio' },
      ]),
    ).toEqual<MicInput[]>([
      { id: 'Built-In Microphone', name: 'This phone', kind: 'phone' },
      { id: 'AA:BB:CC-tsco', name: 'AirPods Pro', kind: 'bluetooth' },
    ]);
  });
});

describe('findMic', () => {
  const inputs: MicInput[] = [
    { id: '11', name: 'This phone', kind: 'phone' },
    { id: '44', name: 'Jabra Talk 30', kind: 'bluetooth' },
  ];

  it('matches by kind and name, whatever id the mic has now', () => {
    expect(findMic({ name: 'Jabra Talk 30', kind: 'bluetooth' }, inputs)?.id).toBe('44');
  });

  it('is null when the chosen mic isn’t connected', () => {
    expect(findMic({ name: 'Rode Wireless GO', kind: 'bluetooth' }, inputs)).toBeNull();
  });
});

describe('the saved choice', () => {
  it('round-trips, and clearing it means the phone picks', () => {
    const kv = memory();
    expect(readMicChoice(kv)).toBeNull();
    writeMicChoice(kv, { name: 'Jabra Talk 30', kind: 'bluetooth' });
    expect(readMicChoice(kv)).toEqual({ name: 'Jabra Talk 30', kind: 'bluetooth' });
    writeMicChoice(kv, null);
    expect(kv.getItem(MIC_CHOICE_KEY)).toBeNull();
  });

  it('ignores a value it can’t read', () => {
    const kv = memory();
    kv.setItem(MIC_CHOICE_KEY, '{"name":"x","kind":"satellite"}');
    expect(readMicChoice(kv)).toBeNull();
    kv.setItem(MIC_CHOICE_KEY, 'not json');
    expect(readMicChoice(kv)).toBeNull();
  });
});
