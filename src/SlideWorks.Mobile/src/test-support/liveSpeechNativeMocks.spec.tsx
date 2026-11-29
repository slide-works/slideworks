// The Jest fakes for the live-speech native modules (jest.setup.ts) load and expose their test hooks.
import { createRef } from 'react';
import { render } from '@testing-library/react-native';
import { createSTT } from 'react-native-sherpa-onnx/stt';
import { AudioModule } from 'expo-audio';
import { CameraView } from 'expo-camera';
import WebView from 'react-native-webview';
import * as RNFS from '@dr.pogodin/react-native-fs';
import { File, Directory } from 'expo-file-system';
import { activateKeepAwakeAsync, deactivateKeepAwake } from 'expo-keep-awake';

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

  const downloads = () =>
    (
      hooks('expo-file-system') as unknown as {
        downloads: {
          options?: { onProgress?: (data: unknown) => void };
          state(): string;
          progress(bytesWritten: number, totalBytes: number): void;
          complete(): void;
          fail(error?: Error): void;
        }[];
      }
    ).downloads;

  it('DownloadTask_WhenCompleted_ResolvesTheFileAndReportsProgress', async () => {
    const seen: unknown[] = [];
    const task = File.createDownloadTask('https://x/model.onnx', new Directory('file:///m'), {
      onProgress: (data) => seen.push(data),
    });
    expect(task.state).toBe('idle');
    const result = task.downloadAsync();
    expect(task.state).toBe('active');
    downloads()[0]!.progress(5, 10);
    downloads()[0]!.complete();
    const file = (await result) as File;
    expect(file.uri).toBe('file:///m/model.onnx');
    expect(seen).toEqual([{ bytesWritten: 5, totalBytes: 10 }]);
    expect(task.state).toBe('completed');
  });

  it('DownloadTask_WhenItFails_RejectsAndIsInTheErrorState', async () => {
    const task = File.createDownloadTask('https://x/a', new File('file:///a'));
    const result = task.downloadAsync();
    downloads()[0]!.fail(new Error('offline'));
    await expect(result).rejects.toThrow('offline');
    expect(task.state).toBe('error');
  });

  it('DownloadTask_WhenCancelledOrPaused_RejectsOrResolvesNull', async () => {
    const cancelled = File.createDownloadTask('https://x/a', new File('file:///a'));
    const cancelledResult = cancelled.downloadAsync();
    cancelled.cancel();
    await expect(cancelledResult).rejects.toThrow('cancelled');
    expect(cancelled.state).toBe('cancelled');
    const paused = File.createDownloadTask('https://x/b', new File('file:///b'));
    const pausedResult = paused.downloadAsync();
    paused.pause();
    expect(await pausedResult).toBeNull();
    expect(paused.state).toBe('paused');
  });

  it('KeepAwake_WhenActivatedAndDeactivated_RecordsTheCalls', async () => {
    await activateKeepAwakeAsync('talk');
    await deactivateKeepAwake('talk');
    expect(activateKeepAwakeAsync).toHaveBeenCalledWith('talk');
    expect(deactivateKeepAwake).toHaveBeenCalledWith('talk');
  });

  it('WebView_WhenScriptIsInjected_RecordsTheCall', async () => {
    const ref = createRef<{ injectJavaScript(payload: string): void }>();
    await render(<WebView ref={ref as never} />);
    ref.current?.injectJavaScript('true;');
    expect(
      (hooks('react-native-webview').calls as unknown as { method: string; payload: string }[])[0],
    ).toEqual({ method: 'injectJavaScript', payload: 'true;' });
  });

  it('WebView_WhenThePageMessages_CallsOnMessage', async () => {
    const received: string[] = [];
    await render(
      <WebView
        onMessage={(event: { nativeEvent: { data: string } }) =>
          received.push(event.nativeEvent.data)
        }
      />,
    );
    hooks('react-native-webview').emitMessage('{"slide":2}' as never);
    expect(received).toEqual(['{"slide":2}']);
  });

  it('WebView_WhenTwoAreMounted_RoutesMessagesAndCallsPerInstance', async () => {
    const now: string[] = [];
    const next: string[] = [];
    const nowRef = createRef<{ postMessage(payload: string): void }>();
    const nextRef = createRef<{ postMessage(payload: string): void }>();
    await render(
      <>
        <WebView
          ref={nowRef as never}
          testID="now"
          onMessage={(event: { nativeEvent: { data: string } }) => now.push(event.nativeEvent.data)}
        />
        <WebView
          ref={nextRef as never}
          testID="next"
          onMessage={(event: { nativeEvent: { data: string } }) =>
            next.push(event.nativeEvent.data)
          }
        />
      </>,
    );
    const webview = hooks('react-native-webview') as unknown as {
      emitMessage(data: string, target?: string | number): void;
      callsFor(target: string | number): { payload: string }[];
    };
    webview.emitMessage('a', 'now');
    webview.emitMessage('b', 'next');
    webview.emitMessage('c', 1);
    nextRef.current?.postMessage('x');
    expect(now).toEqual(['a']);
    expect(next).toEqual(['b', 'c']);
    expect(webview.callsFor('next')).toEqual([{ method: 'postMessage', payload: 'x' }]);
    expect(webview.callsFor('now')).toEqual([]);
  });

  it('WebView_WhenUnmounted_StopsReceivingMessages', async () => {
    const received: string[] = [];
    const view = await render(
      <WebView
        testID="gone"
        onMessage={(event: { nativeEvent: { data: string } }) =>
          received.push(event.nativeEvent.data)
        }
      />,
    );
    await view.unmount();
    expect(() =>
      hooks('react-native-webview').emitMessage('late' as never, 'gone' as never),
    ).toThrow('No mounted WebView');
    expect(received).toEqual([]);
  });
});
