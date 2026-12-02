import type { SpeechModelView } from '@slideworks/core/liveSpeech/speechModels';
import { createSherpaDecoder } from './createSherpaDecoder';

type SttMock = {
  __test: { text: string; created: string[] };
  createSTT: jest.Mock;
};
const stt = jest.requireMock('react-native-sherpa-onnx/stt') as SttMock;

const model = (over: Partial<SpeechModelView> = {}): SpeechModelView => ({
  id: 'parakeet-en',
  purpose: 'stt',
  engine: 'sherpa-onnx',
  modelType: 'nemo_transducer',
  languages: ['en'],
  files: [],
  bytes: 1,
  licence: null,
  ...over,
});
const paths = {
  encoder: '/m/p/encoder.onnx',
  decoder: '/m/p/decoder.onnx',
  joiner: '/m/p/joiner.onnx',
  tokens: '/m/p/tokens.txt',
};

describe('createSherpaDecoder', () => {
  beforeEach(() => {
    stt.createSTT.mockClear();
  });

  it('SherpaDecoder_WhenDecoded_ShouldReturnTextConfidenceAndMs', async () => {
    const decoder = await createSherpaDecoder(model(), paths);
    expect(stt.createSTT).toHaveBeenCalledWith({
      modelPath: { type: 'file', path: '/m/p' },
      modelType: 'nemo_transducer',
      numThreads: 4,
    });
    stt.__test.text = '  hello there  ';
    const engine = await stt.createSTT.mock.results[0]!.value;
    engine.transcribeSamples.mockResolvedValueOnce({
      text: '  hello there  ',
      tokens: ['he', 'llo', 'th', 'ere'],
    });
    const decoded = await decoder.decode(new Float32Array([0.1, -0.1]));
    expect(engine.transcribeSamples).toHaveBeenCalledWith(
      [expect.any(Number), expect.any(Number)],
      16000,
    );
    expect(decoded.text).toBe('hello there');
    expect(decoded.confidence).toBe(1);
    expect(decoded.ms).toBeGreaterThanOrEqual(0);
    expect(decoder.modelId).toBe('parakeet-en');
    expect(decoder.lang).toBe('en');
  });

  it('SherpaDecoder_WhenThaiDecoderHearsLatin_ShouldLowerTheConfidence', async () => {
    const decoder = await createSherpaDecoder(
      model({ id: 'typhoon-th', languages: ['th'] }),
      paths,
    );
    const engine = await stt.createSTT.mock.results[0]!.value;
    engine.transcribeSamples.mockResolvedValueOnce({
      text: 'hello there',
      tokens: ['a', 'b', 'c', 'd'],
    });
    expect((await decoder.decode(new Float32Array(1))).confidence).toBe(0);
  });

  it('SherpaDecoder_WhenReleased_ShouldFreeRecognizer', async () => {
    const decoder = await createSherpaDecoder(model(), paths);
    const engine = await stt.createSTT.mock.results[0]!.value;
    await decoder.release();
    await decoder.release();
    expect(engine.destroy).toHaveBeenCalledTimes(1);
    await expect(decoder.decode(new Float32Array(1))).rejects.toThrow();
  });

  it('SherpaDecoder_WhenReleasedConcurrently_ShouldShareOneDestroy', async () => {
    const decoder = await createSherpaDecoder(model(), paths);
    const engine = await stt.createSTT.mock.results[0]!.value;
    let finish!: () => void;
    engine.destroy.mockReturnValueOnce(new Promise<void>((resolve) => (finish = resolve)));
    let settled = 0;
    const first = decoder.release().then(() => settled++);
    const second = decoder.release().then(() => settled++);
    await Promise.resolve();
    expect(settled).toBe(0);
    finish();
    await Promise.all([first, second]);
    expect(settled).toBe(2);
    expect(engine.destroy).toHaveBeenCalledTimes(1);
  });

  it('SherpaDecoder_WhenDestroyFails_ShouldRetryOnTheNextRelease', async () => {
    const decoder = await createSherpaDecoder(model(), paths);
    const engine = await stt.createSTT.mock.results[0]!.value;
    engine.destroy.mockRejectedValueOnce(new Error('busy'));
    await expect(decoder.release()).rejects.toThrow('busy');
    await expect(decoder.decode(new Float32Array(1))).rejects.toThrow('released');
    await decoder.release();
    expect(engine.destroy).toHaveBeenCalledTimes(2);
  });

  it('SherpaDecoder_WhenAFileRoleIsMissing_ShouldRefuseToLoad', async () => {
    await expect(createSherpaDecoder(model(), { encoder: '/m/p/encoder.onnx' })).rejects.toThrow(
      /decoder/,
    );
    expect(stt.createSTT).not.toHaveBeenCalled();
  });

  it('SherpaDecoder_WhenFilesAreInDifferentFolders_ShouldRefuseToLoad', async () => {
    await expect(
      createSherpaDecoder(model(), { ...paths, tokens: '/other/tokens.txt' }),
    ).rejects.toThrow(/one folder/);
  });
});
