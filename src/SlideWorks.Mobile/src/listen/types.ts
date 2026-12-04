// The app's listening controller (contract C9): what useAppListen() gives the Listen sheet, the mini player and the
// headphones toast. Types only; the controller is built elsewhere.
import type { PlaysOn } from '@slideworks/core/liveSpeech/listenChoices';
import type { AudioOutput, NativeVoice } from '../../modules/live-speech/src/LiveSpeech.types';

export type AppListenStatus = 'off' | 'listening' | 'paused' | 'pausedHeadphones' | 'noVoice';
export type ZhHantChoice = 'zh-HK' | 'zh-TW';

export type AppListen = {
  shown: boolean;
  status: AppListenStatus;
  error: 'couldntStart' | null;
  language: string | null;
  voices: NativeVoice[];
  voice: NativeVoice | null;
  rate: number;
  zhHant: ZhHantChoice | null;
  playsOn: PlaysOn;
  outputs: AudioOutput[];
  playsOnRefused: 'unavailable' | null;
  // The output the guest asked for while the microphone question is open (iOS earpiece, or loudspeaker with headphones).
  pendingOutput: PlaysOn | null;
  earpiece: 'granted' | 'undetermined' | 'denied';
  readingSeq: number | null;
  nextSeq: number | null;
  skipped: number;
  skippedAt: number | null;
  lastOutput: string | null;
  sheetOpen: boolean;
  open(): void;
  closeSheet(): void;
  start(): Promise<void>;
  stop(): void;
  pause(): void;
  resume(): void;
  previewVoice(voiceId: string): void;
  choose(
    p: Partial<{ voiceId: string; rate: number; zhHant: ZhHantChoice; playsOn: PlaysOn }>,
  ): Promise<void>;
  askEarpiece(): Promise<void>;
  showRoutePicker(): void;
  openVoiceInstaller(): Promise<void>;
};
