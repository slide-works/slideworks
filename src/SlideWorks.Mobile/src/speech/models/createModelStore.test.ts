import { describe, expect, it } from 'vitest';
import type { SpeechModelView } from '@slideworks/core/liveSpeech/speechModels';
import { createModelStore } from './createModelStore';
import type { Connectivity, ModelFiles, Network, Transfer } from './ports';

const GOOD = 'a'.repeat(64);

function aModel(id: string, files = [{ name: 'a.onnx', sha: GOOD }]): SpeechModelView {
  return {
    id,
    purpose: 'stt',
    engine: 'sherpa-onnx',
    modelType: 'nemo_transducer',
    languages: ['en'],
    bytes: files.length * 100,
    licence: null,
    files: files.map((f) => ({
      role: f.name === 'a.onnx' ? 'encoder' : 'tokens',
      name: f.name,
      url: `https://example.test/${id}/${f.name}`,
      bytes: 100,
      sha256: f.sha,
    })),
  };
}

type Harness = ReturnType<typeof harness>;

function harness(initial: Network = 'wifi', manifest: SpeechModelView[] = [aModel('m1')]) {
  let current = manifest;
  let net = initial;
  const onDisk = new Set<string>();
  const hashes = new Map<string, string>();
  const folders = new Set<string>();
  const removed: string[] = [];
  const transfers: {
    url: string;
    path: string;
    paused: boolean;
    progress(n: number): void;
    finish(hash?: string): void;
    fail(): void;
  }[] = [];
  const listeners = new Set<(n: Network) => void>();
  const files: ModelFiles = {
    root: '/m',
    ensureDirectory: async (p) => void folders.add(p),
    listModelFolders: async () => [...folders].map((p) => p.slice(3)),
    exists: async (p) => onDisk.has(p),
    sha256: async (p) => hashes.get(p) ?? '',
    move: async (from, to) => {
      onDisk.delete(from);
      onDisk.add(to);
    },
    remove: async (p) => {
      removed.push(p);
      for (const f of [...onDisk]) if (f.startsWith(p)) onDisk.delete(f);
      for (const f of [...folders]) if (f.startsWith(p)) folders.delete(f);
    },
    startTransfer: (url, path, onProgress) => {
      let resolve!: () => void;
      let reject!: (e: Error) => void;
      const done = new Promise<void>((res, rej) => {
        resolve = res;
        reject = rej;
      });
      const entry = {
        url,
        path,
        paused: false,
        progress: onProgress,
        finish: (hash = GOOD) => {
          hashes.set(path, hash);
          onDisk.add(path);
          resolve();
        },
        fail: () => reject(new Error('network down')),
      };
      transfers.push(entry);
      const transfer: Transfer = {
        done,
        pause: async () => void (entry.paused = true),
        resume: () => void (entry.paused = false),
        cancel: () => reject(new Error('cancelled')),
      };
      return transfer;
    },
  };
  const connectivity: Connectivity = {
    current: async () => net,
    subscribe: (l) => {
      listeners.add(l);
      return () => void listeners.delete(l);
    },
  };
  const store = createModelStore({ fetchManifest: async () => current, files, connectivity });
  return {
    store,
    transfers,
    removed,
    onDisk,
    folders,
    setManifest: (m: SpeechModelView[]) => void (current = m),
    setNetwork(n: Network) {
      net = n;
      for (const l of [...listeners]) l(n);
    },
  };
}

// Lets the store's pending promise chains run; no timers involved.
async function settle() {
  for (let i = 0; i < 30; i += 1) await Promise.resolve();
}
const state = (h: Harness, id = 'm1') => h.store.statuses().find((s) => s.id === id)?.state;

describe('createModelStore', () => {
  it('ModelStore_WhenShaMismatchTwice_ShouldMarkFailed', async () => {
    const h = harness();
    await h.store.refresh();
    await h.store.download(['m1'], { allowMobileData: false });
    await settle();
    h.transfers[0].finish('b'.repeat(64));
    await settle();
    expect(state(h)).toBe('downloading');
    h.transfers[1].finish('c'.repeat(64));
    await settle();
    expect(state(h)).toBe('failed');
    expect(h.store.pathsFor('m1')).toBeNull();
    expect(h.onDisk.size).toBe(0);
  });

  it('ModelStore_WhenShaMatchesOnRetry_ShouldBeReady', async () => {
    const h = harness();
    await h.store.refresh();
    await h.store.download(['m1'], { allowMobileData: false });
    await settle();
    h.transfers[0].finish('b'.repeat(64));
    await settle();
    h.transfers[1].finish();
    await settle();
    expect(state(h)).toBe('ready');
    expect(h.store.pathsFor('m1')).toEqual({ encoder: '/m/m1/a.onnx' });
  });

  it('ModelStore_WhenOnCellularAndNotAllowed_ShouldWaitForWifi', async () => {
    const h = harness('cellular');
    await h.store.refresh();
    await h.store.download(['m1'], { allowMobileData: false });
    await settle();
    expect(state(h)).toBe('waitingForWifi');
    expect(h.transfers).toHaveLength(0);
    h.setNetwork('wifi');
    await settle();
    expect(state(h)).toBe('downloading');
    expect(h.transfers).toHaveLength(1);
  });

  it('ModelStore_WhenOnCellularAndAllowed_ShouldDownload', async () => {
    const h = harness('cellular');
    await h.store.refresh();
    await h.store.download(['m1'], { allowMobileData: true });
    await settle();
    expect(h.transfers).toHaveLength(1);
  });

  it('ModelStore_WhenWifiDropsMidDownload_ShouldPauseAndResumeOnReturn', async () => {
    const h = harness();
    await h.store.refresh();
    await h.store.download(['m1'], { allowMobileData: false });
    await settle();
    h.transfers[0].progress(40);
    expect(h.store.statuses()[0].receivedBytes).toBe(40);
    h.setNetwork('none');
    expect(state(h)).toBe('waitingForWifi');
    expect(h.transfers[0].paused).toBe(true);
    h.setNetwork('wifi');
    expect(state(h)).toBe('downloading');
    expect(h.transfers[0].paused).toBe(false);
  });

  it('ModelStore_WhenTransferFails_ShouldMarkFailed', async () => {
    const h = harness();
    await h.store.refresh();
    await h.store.download(['m1'], { allowMobileData: false });
    await settle();
    h.transfers[0].fail();
    await settle();
    expect(state(h)).toBe('failed');
    expect(h.store.statuses()[0].error).toBe('network down');
  });

  it('ModelStore_WhenManifestDropsAModel_ShouldDeleteItsFiles', async () => {
    const h = harness('wifi', [aModel('m1'), aModel('old')]);
    h.onDisk.add('/m/old/a.onnx');
    h.folders.add('/m/old');
    await h.store.refresh();
    expect(h.store.statuses().find((s) => s.id === 'old')?.state).toBe('ready');
    h.setManifest([aModel('m1')]);
    await h.store.refresh();
    expect(h.onDisk.has('/m/old/a.onnx')).toBe(false);
    expect(h.store.statuses().map((s) => s.id)).toEqual(['m1']);
  });

  it('ModelStore_WhenFilesAreOnDisk_ShouldReportReadyAfterRefresh', async () => {
    const h = harness();
    h.onDisk.add('/m/m1/a.onnx');
    await h.store.refresh();
    expect(state(h)).toBe('ready');
  });

  it('ModelStore_WhenCancelled_ShouldGoBackToMissing', async () => {
    const h = harness();
    await h.store.refresh();
    await h.store.download(['m1'], { allowMobileData: false });
    await settle();
    await h.store.cancel('m1');
    await settle();
    expect(state(h)).toBe('missing');
  });

  it('ModelStore_WhenModelHasSeveralFiles_ShouldKeepThemInOneFolderUnderTheirManifestNames', async () => {
    const files = [
      { name: 'a.onnx', sha: GOOD },
      { name: 'tokens.txt', sha: GOOD },
    ];
    const h = harness('wifi', [aModel('m1', files)]);
    await h.store.refresh();
    await h.store.download(['m1'], { allowMobileData: false });
    await settle();
    h.transfers[0].finish();
    await settle();
    h.transfers[1].finish();
    await settle();
    expect(h.store.pathsFor('m1')).toEqual({
      encoder: '/m/m1/a.onnx',
      tokens: '/m/m1/tokens.txt',
    });
  });
});
