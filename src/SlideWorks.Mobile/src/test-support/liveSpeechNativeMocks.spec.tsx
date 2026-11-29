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
    expect(seen).toEqual([
      { bytesWritten: 5, totalBytes: 10 },
      { bytesWritten: 10, totalBytes: 10 },
    ]);
    expect(task.state).toBe('completed');
  });

  it('DownloadTask_WhenItFails_RejectsAndIsInTheErrorState', async () => {
    const task = File.createDownloadTask('https://x/a', new File('file:///a'));
    const result = task.downloadAsync();
    downloads()[0]!.fail(new Error('offline'));
    await expect(result).rejects.toThrow('offline');
    expect(task.state).toBe('error');
  });

  const start = (options?: { signal?: AbortSignal; onProgress?: (data: unknown) => void }) =>
    File.createDownloadTask('https://x/a', new File('file:///a'), options);

  it('DownloadTask_WhenCancelled_RejectsAndIsInTheCancelledState', async () => {
    const task = start();
    const result = task.downloadAsync();
    task.cancel();
    await expect(result).rejects.toThrow('cancelled');
    expect(task.state).toBe('cancelled');
  });

  it('DownloadTask_WhenPaused_BecomesPausedOnlyWhenThePendingPromiseSettles', async () => {
    const task = start();
    const result = task.downloadAsync();
    downloads()[0]!.progress(4, 10);
    task.pause();
    expect(task.state).toBe('active');
    expect(await result).toBeNull();
    expect(task.state).toBe('paused');
  });

  it('DownloadTask_WhenPausedThenResumed_ContinuesAndCompletes', async () => {
    const seen: unknown[] = [];
    const task = start({ onProgress: (data) => seen.push(data) });
    const first = task.downloadAsync();
    downloads()[0]!.progress(4, 10);
    await task.pauseAsync();
    expect(await first).toBeNull();
    expect(task.state).toBe('paused');
    const second = task.resumeAsync();
    expect(task.state).toBe('active');
    expect(downloads()[1]).toMatchObject({ resumed: true });
    downloads()[1]!.progress(10, 10);
    downloads()[1]!.complete();
    expect(((await second) as File).uri).toBe('file:///a');
    expect(task.state).toBe('completed');
    expect(seen).toEqual([
      { bytesWritten: 4, totalBytes: 10 },
      { bytesWritten: 10, totalBytes: 10 },
      { bytesWritten: 10, totalBytes: 10 },
    ]);
  });

  it('DownloadTask_WhenCalledInTheWrongState_ThrowsOrIgnoresLikeTheRealTask', async () => {
    const idle = start();
    expect(() => idle.pause()).toThrow('Cannot call pause() in state "idle"');
    await expect(idle.resumeAsync()).rejects.toThrow('Cannot call resumeAsync() in state "idle"');

    const active = start();
    const pending = active.downloadAsync();
    await expect(active.downloadAsync()).rejects.toThrow(
      'Cannot call downloadAsync() in state "active"',
    );
    await expect(active.resumeAsync()).rejects.toThrow(
      'Cannot call resumeAsync() in state "active"',
    );
    downloads()[0]!.progress(1, 2);
    await active.pauseAsync();
    await pending;
    expect(() => active.pause()).toThrow('Cannot call pause() in state "paused"');
    await expect(active.downloadAsync()).rejects.toThrow(
      'Cannot call downloadAsync() in state "paused"',
    );
  });

  it('DownloadTask_WhenPausedBeforeAnyData_RejectsResumeForWantOfResumeData', async () => {
    const task = start();
    const first = task.downloadAsync();
    await task.pauseAsync();
    await first;
    await expect(task.resumeAsync()).rejects.toThrow('No resume data available');
  });

  it('DownloadTask_WhenCancelledInATerminalState_IsANoOp', async () => {
    const completed = start();
    const done = completed.downloadAsync();
    downloads()[0]!.complete();
    await done;
    completed.cancel();
    expect(completed.state).toBe('completed');
    const failed = start();
    const result = failed.downloadAsync();
    downloads()[1]!.fail(new Error('offline'));
    await expect(result).rejects.toThrow('offline');
    failed.cancel();
    expect(failed.state).toBe('error');
  });

  it('DownloadTask_WhenTheSignalAborts_RejectsWithAnAbortErrorAndCancels', async () => {
    const controller = new AbortController();
    const task = start({ signal: controller.signal });
    const result = task.downloadAsync();
    controller.abort();
    await expect(result).rejects.toMatchObject({ name: 'AbortError' });
    expect(task.state).toBe('cancelled');
    const already = new AbortController();
    already.abort();
    const refused = start({ signal: already.signal });
    await expect(refused.downloadAsync()).rejects.toMatchObject({ name: 'AbortError' });
    expect(refused.state).toBe('cancelled');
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
