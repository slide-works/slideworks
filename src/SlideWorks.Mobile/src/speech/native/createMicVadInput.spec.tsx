import type { Phrase } from '../types';
import { createMicVadInput } from './createMicVadInput';
import { concat, hiss, toInt16, tone } from '../../test-support/synthetic';

type AudioMock = {
  __test: { streams: { options: object }[]; emitPcm(samples: number[], rate?: number): void };
};
const audio = jest.requireMock('expo-audio') as AudioMock;
const { AudioModule } = jest.requireMock('expo-audio') as {
  AudioModule: {
    AudioStream: new (o: object) => { start: jest.Mock; stop: jest.Mock; release: jest.Mock };
  };
};

function feed(samples: Float32Array, rate = 16000) {
  const pcm = toInt16(samples);
  for (let at = 0; at < pcm.length; at += 1600)
    audio.__test.emitPcm(pcm.slice(at, at + 1600), rate);
}

describe('createMicVadInput', () => {
  it('MicVadInput_WhenSpeechThenSilence_ShouldEmitGrowingPhraseThenEnd', async () => {
    const phrases: Phrase[] = [];
    const input = createMicVadInput({ vad: '/models/vad/silero.onnx' });
    await input.start((p) => phrases.push(p));
    feed(concat(hiss(500, 0.002), tone(2000), hiss(1200, 0.002, 2)));
    const growing = phrases.filter((p) => p.endedAtMs === null);
    expect(growing.length).toBeGreaterThanOrEqual(3);
    expect(growing[1]!.samples.length).toBeGreaterThan(growing[0]!.samples.length);
    expect(phrases.filter((p) => p.endedAtMs !== null)).toHaveLength(1);
    await input.stop();
  });

  it('MicVadInput_WhenAudioIs48k_ShouldHandThePhraseOverAt16k', async () => {
    const phrases: Phrase[] = [];
    const input = createMicVadInput({});
    await input.start((p) => phrases.push(p));
    // 1 s of 48 kHz speech is 48000 input samples; the phrase should hold about 16000 samples of it.
    const speech = new Float32Array(48000);
    for (let i = 0; i < speech.length; i++)
      speech[i] = 0.2 * Math.sin((2 * Math.PI * 220 * i) / 48000);
    feed(new Float32Array(24000).fill(0), 48000);
    feed(speech, 48000);
    feed(new Float32Array(48000).fill(0), 48000);
    const ended = phrases.find((p) => p.endedAtMs !== null)!;
    expect(ended.samples.length).toBeGreaterThan(16000);
    expect(ended.samples.length).toBeLessThan(16000 * 2);
    await input.stop();
  });

  it('MicVadInput_WhenStopped_ShouldReleaseTheMic', async () => {
    const phrases: Phrase[] = [];
    const input = createMicVadInput({});
    await input.start((p) => phrases.push(p));
    feed(concat(hiss(300, 0.002), tone(900)));
    expect(phrases.some((p) => p.endedAtMs !== null)).toBe(false);
    await input.stop();
    // The open phrase is ended on stop, then the stream is stopped and released, and later audio is ignored.
    expect(phrases.at(-1)!.endedAtMs).not.toBeNull();
    const stream = audio.__test.streams.length;
    const before = phrases.length;
    feed(tone(1000));
    expect(phrases).toHaveLength(before);
    expect(stream).toBe(1);
  });

  it('MicVadInput_WhenAMicIsChosen_ShouldOpenTheStreamOnIt', async () => {
    const input = createMicVadInput({}, 'bt-7');
    await input.start(() => undefined);
    expect(audio.__test.streams[0]).toMatchObject({ options: { inputUid: 'bt-7' } });
    await input.stop();
  });

  it('MicVadInput_WhenNoMicIsChosen_ShouldLetThePhonePick', async () => {
    const input = createMicVadInput({});
    await input.start(() => undefined);
    expect(audio.__test.streams[0]).toMatchObject({ options: {} });
    expect(audio.__test.streams[0]).not.toHaveProperty('options.inputUid');
    await input.stop();
  });

  it('MicVadInput_WhenStopped_ShouldStopAndReleaseTheStream', async () => {
    const opened: { stop: jest.Mock; release: jest.Mock }[] = [];
    const Real = AudioModule.AudioStream;
    AudioModule.AudioStream = class extends Real {
      constructor(options: object) {
        super(options);
        opened.push(this);
      }
    };
    try {
      const input = createMicVadInput({});
      await input.start(() => undefined);
      expect(opened[0]!.stop).not.toHaveBeenCalled();
      await input.stop();
      expect(opened[0]!.stop).toHaveBeenCalledTimes(1);
      expect(opened[0]!.release).toHaveBeenCalledTimes(1);
    } finally {
      AudioModule.AudioStream = Real;
    }
  });
});
