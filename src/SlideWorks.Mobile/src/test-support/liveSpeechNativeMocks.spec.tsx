// The Jest fakes for the live-speech native modules (jest.setup.ts) load and expose their test hooks.
import { createRef } from 'react';
import { render } from '@testing-library/react-native';
import { createSTT } from 'react-native-sherpa-onnx/stt';
import { AudioModule } from 'expo-audio';
import { CameraView } from 'expo-camera';
import WebView from 'react-native-webview';
import * as RNFS from '@dr.pogodin/react-native-fs';

type Hooks = Record<string, (...args: never[]) => unknown> & Record<string, unknown>;
const hooks = (module: string): Hooks => (jest.requireMock(module) as { __test: Hooks }).__test;

describe('live-speech native mocks', () => {
  it('createSTT_WhenTranscribing_ReturnsTheText', async () => {
    (hooks('react-native-sherpa-onnx/stt') as unknown as { text: string }).text = 'hello';
    const stt = await createSTT({ modelPath: { type: 'file', path: '/models/x' } } as never);
    const result = await stt.transcribeSamples([0, 0], 16000);
    expect(result.text).toBe('hello');
  });

  it('AudioStream_WhenPcmIsEmitted_DeliversItToListeners', () => {
    const stream = new AudioModule.AudioStream({
      sampleRate: 16000,
      channels: 1,
      encoding: 'int16',
    });
    const received: number[] = [];
    stream.addListener('audioStreamBuffer', (buffer) =>
      received.push(new Int16Array(buffer.data).length),
    );
    hooks('expo-audio').emitPcm([1, 2, 3] as never);
    expect(received).toEqual([3]);
  });

  it('hash_WhenAHashIsSeeded_ReturnsIt', async () => {
    (hooks('@dr.pogodin/react-native-fs').hashes as unknown as Map<string, string>).set(
      '/a',
      'abc',
    );
    expect(await RNFS.hash('/a', 'sha256')).toBe('abc');
  });

  it('CameraView_WhenAScanIsEmitted_CallsOnBarcodeScanned', async () => {
    const scans: string[] = [];
    await render(<CameraView onBarcodeScanned={(result) => scans.push(result.data)} />);
    hooks('expo-camera').emitScan('slideworks://pair' as never);
    expect(scans).toEqual(['slideworks://pair']);
  });

  it('WebView_WhenMessaged_RecordsTheCall', async () => {
    const ref = createRef<{ postMessage(payload: string): void }>();
    await render(<WebView ref={ref as never} />);
    ref.current?.postMessage('go');
    expect(
      (hooks('react-native-webview').calls as unknown as { method: string; payload: string }[])[0],
    ).toEqual({ method: 'postMessage', payload: 'go' });
  });
});
