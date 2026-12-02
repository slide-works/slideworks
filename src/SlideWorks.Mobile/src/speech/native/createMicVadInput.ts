import { AudioModule } from 'expo-audio';
import type { ModelPaths } from '../models/types';
import type { SpeechInput } from '../types';
import { createResampler, int16ToMono, type PcmBuffer } from './pcm';
import { createPhraseSegmenter } from './phraseSegmenter';

// The microphone as 16-bit mono PCM, resampled to 16 kHz and cut into phrases by an energy voice detector. Audio stays in
// memory: nothing is written to disk. `micId` is a connected mic's id (listMics); null lets the phone pick.
// TODO: use the Silero model in `vad` once the binding exposes one; it is accepted here and not read yet.
export function createMicVadInput(vad: ModelPaths, micId: string | null = null): SpeechInput {
  void vad;
  let stream: InstanceType<typeof AudioModule.AudioStream> | null = null;
  let subscription: { remove(): void } | null = null;
  let flush: (() => void) | null = null;

  const release = () => {
    subscription?.remove();
    subscription = null;
    if (stream !== null) {
      stream.stop();
      stream.release();
      stream = null;
    }
  };

  return {
    async start(onPhrase) {
      if (stream !== null) throw new Error('The microphone is already on.');
      const opened = new AudioModule.AudioStream({
        sampleRate: 16000,
        channels: 1,
        encoding: 'int16',
        ...(micId === null ? {} : { inputUid: micId }),
      });
      stream = opened;
      const segmenter = createPhraseSegmenter(Date.now(), onPhrase);
      flush = () => segmenter.flush();
      const resamplers = new Map<number, ReturnType<typeof createResampler>>();
      subscription = opened.addListener('audioStreamBuffer', (buffer: PcmBuffer) => {
        // The hardware may not honour the requested rate, so each buffer says its own.
        let resampler = resamplers.get(buffer.sampleRate);
        if (resampler === undefined) {
          resampler = createResampler(buffer.sampleRate);
          resamplers.set(buffer.sampleRate, resampler);
        }
        segmenter.push(resampler.push(int16ToMono(buffer.data, buffer.channels)));
      });
      try {
        await opened.start();
      } catch (error) {
        release();
        throw error;
      }
    },
    async stop() {
      flush?.();
      flush = null;
      release();
    },
  };
}
