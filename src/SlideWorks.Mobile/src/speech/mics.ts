import type { KeyValueStore } from '@slideworks/core/platform';

// The microphones subtitles can listen through: the phone's own, a wired or USB one, or a Bluetooth headset.
export type MicKind = 'phone' | 'wired' | 'usb' | 'bluetooth';

// `id` is the platform's id for the mic while it stays connected. Android hands a Bluetooth headset a new id each time
// it connects, so a choice is kept and matched by kind and name instead.
export type MicInput = { id: string; name: string; kind: MicKind };
export type MicChoice = { name: string; kind: MicKind };

// What expo-audio's getAudioStreamInputs() returns (patched in src/patches): the iOS port type, or the Android device
// type as expo-audio names it.
export type NativeMicInput = { uid: string; name: string; type: string };

const KINDS: Record<string, MicKind> = {
  MicrophoneBuiltIn: 'phone',
  MicrophoneWired: 'wired',
  LineIn: 'wired',
  USBAudio: 'usb',
  MicrophoneUSB: 'usb',
  BluetoothHFP: 'bluetooth',
  BluetoothSCO: 'bluetooth',
  BluetoothLE: 'bluetooth',
};

export const PHONE_MIC_NAME = 'This phone';

// Android names a wired headset after the phone, so wired mics get a plain name; an unnamed one gets its kind's.
function nameOf(kind: MicKind, name: string): string {
  if (kind === 'phone') return PHONE_MIC_NAME;
  if (kind === 'wired') return 'Wired headset';
  const trimmed = name.trim();
  if (trimmed !== '') return trimmed;
  return kind === 'usb' ? 'USB microphone' : 'Bluetooth headset';
}

// One row per mic: Android lists each of the phone's built-in mics separately, and they are one mic to a speaker.
// Inputs of any other type (car audio, a Mac's mic over Continuity) are left out.
export function toMicInputs(raw: NativeMicInput[]): MicInput[] {
  const inputs: MicInput[] = [];
  for (const { uid, name, type } of raw) {
    const kind = KINDS[type];
    if (kind === undefined) continue;
    const input = { id: uid, name: nameOf(kind, name), kind };
    if (!inputs.some((i) => i.kind === input.kind && i.name === input.name)) inputs.push(input);
  }
  return inputs;
}

export function findMic(choice: MicChoice, inputs: MicInput[]): MicInput | null {
  return inputs.find((i) => i.kind === choice.kind && i.name === choice.name) ?? null;
}

export const MIC_CHOICE_KEY = 'slideworks.microphone';

// The speaker's chosen mic, kept on this phone across talks; null means the phone picks.
export function readMicChoice(kv: KeyValueStore): MicChoice | null {
  const raw = kv.getItem(MIC_CHOICE_KEY);
  if (!raw) return null;
  try {
    const value: unknown = JSON.parse(raw);
    if (typeof value !== 'object' || value === null) return null;
    const { name, kind } = value as Record<string, unknown>;
    if (
      typeof name !== 'string' ||
      typeof kind !== 'string' ||
      !Object.values(KINDS).includes(kind as MicKind)
    )
      return null;
    return { name, kind: kind as MicKind };
  } catch {
    return null;
  }
}

export function writeMicChoice(kv: KeyValueStore, choice: MicChoice | null): void {
  if (choice === null) kv.removeItem(MIC_CHOICE_KEY);
  else kv.setItem(MIC_CHOICE_KEY, JSON.stringify({ name: choice.name, kind: choice.kind }));
}
