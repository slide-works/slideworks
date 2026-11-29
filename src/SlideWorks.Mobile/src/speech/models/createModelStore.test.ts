import { describe, expect, it, vi } from 'vitest';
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
    cancelled: boolean;
    progress(n: number): void;
    finish(hash?: string): void;
    fail(): void;
  }[] = [];
  const listeners = new Set<(n: Network) => void>();
  const hooks: {
    pause?: () => Promise<void>;
    current?: () => Promise<Network>;
    move?: () => Promise<void>;
    hash?: (path: string) => Promise<void>;
    fetchManifest?: () => Promise<SpeechModelView[]>;
  } = {};
  const files: ModelFiles = {
    root: '/m',
    ensureDirectory: async (p) => void folders.add(p),
    listModelFolders: async () => [...new Set([...folders].map((p) => p.slice(3)))],
    exists: async (p) => onDisk.has(p),
    listFiles: async (p) =>
      [...onDisk]
        .filter((f) => f.startsWith(`${p}/`) && !f.slice(p.length + 1).includes('/'))
        .map((f) => f.slice(p.length + 1)),
    sha256: async (p) => {
      await hooks.hash?.(p);
      return hashes.get(p) ?? '';
    },
    move: async (from, to) => {
      await hooks.move?.();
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
        cancelled: false,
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
        pause: async () => {
          if (hooks.pause) await hooks.pause();
          entry.paused = true;
        },
        resume: () => void (entry.paused = false),
        cancel: () => {
          entry.cancelled = true;
          reject(new Error('cancelled'));
        },
      };
      return transfer;
    },
  };
  const connectivity: Connectivity = {
    current: async () => (hooks.current ? hooks.current() : net),
    subscribe: (l) => {
      listeners.add(l);
      return () => void listeners.delete(l);
    },
  };
  const store = createModelStore({
    fetchManifest: async () => (hooks.fetchManifest ? hooks.fetchManifest() : current),
    files,
    connectivity,
  });
  return {
    store,
    transfers,
    removed,
    hooks,
    hashes,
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
    await settle();
    expect(h.transfers[0].paused).toBe(true);
    h.setNetwork('wifi');
    expect(state(h)).toBe('downloading');
    await settle();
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
    h.hashes.set('/m/old/a.onnx', GOOD);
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
    h.hashes.set('/m/m1/a.onnx', GOOD);
    await h.store.refresh();
    expect(state(h)).toBe('ready');
  });

  it('ModelStore_WhenAnExistingFileFailsItsHash_ShouldNotBeReady', async () => {
    const h = harness();
    h.onDisk.add('/m/m1/a.onnx');
    h.hashes.set('/m/m1/a.onnx', 'b'.repeat(64));
    await h.store.refresh();
    expect(state(h)).toBe('missing');
    expect(h.store.pathsFor('m1')).toBeNull();
    expect(h.onDisk.has('/m/m1/a.onnx')).toBe(false);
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

  it('ModelStore_WhenDownloadCalledTwiceInOneTick_ShouldShareOneTransfer', async () => {
    const h = harness();
    await h.store.refresh();
    const first = h.store.download(['m1'], { allowMobileData: false });
    const second = h.store.download(['m1', 'm1'], { allowMobileData: true });
    await Promise.all([first, second]);
    await settle();
    expect(h.transfers).toHaveLength(1);
  });

  it('ModelStore_WhenRefreshChangesAModelMidDownload_ShouldCancelItsJobBeforeApplyingTheManifest', async () => {
    const h = harness();
    await h.store.refresh();
    await h.store.download(['m1'], { allowMobileData: false });
    await settle();
    h.setManifest([aModel('m1', [{ name: 'b.onnx', sha: GOOD }])]);
    await h.store.refresh();
    expect(h.transfers[0].cancelled).toBe(true);
    expect(state(h)).toBe('missing');
    expect(h.store.pathsFor('m1')).toBeNull();
    await settle();
    expect(h.transfers).toHaveLength(1);
  });

  it('ModelStore_WhenRefreshDropsAModelMidDownload_ShouldCancelAndRemoveIt', async () => {
    const h = harness('wifi', [aModel('m1'), aModel('m2')]);
    await h.store.refresh();
    await h.store.download(['m2'], { allowMobileData: false });
    await settle();
    h.setManifest([aModel('m1')]);
    await h.store.refresh();
    expect(h.transfers[0].cancelled).toBe(true);
    expect(h.folders.has('/m/m2')).toBe(false);
  });

  it('ModelStore_WhenCancelledBetweenHashAndMove_ShouldNotMoveAndShouldWaitForTheJob', async () => {
    const h = harness();
    await h.store.refresh();
    let releaseMove!: () => void;
    h.hooks.move = () => new Promise<void>((resolve) => (releaseMove = resolve));
    await h.store.download(['m1'], { allowMobileData: false });
    await settle();
    h.transfers[0].finish();
    await settle();
    let cancelled = false;
    const cancel = h.store.cancel('m1').then(() => (cancelled = true));
    await settle();
    expect(cancelled).toBe(false); // the move is still running, so cleanup waits for it
    releaseMove();
    await cancel;
    expect(cancelled).toBe(true);
    expect(h.onDisk.has('/m/m1/a.onnx')).toBe(false);
    expect(h.folders.has('/m/m1')).toBe(false);
    expect(state(h)).toBe('missing');
  });

  it('ModelStore_WhenCancelledWhileHashing_ShouldNotMoveAndShouldWaitForTheHash', async () => {
    const h = harness();
    await h.store.refresh();
    let releaseHash!: () => void;
    h.hooks.hash = () => new Promise<void>((resolve) => (releaseHash = resolve));
    await h.store.download(['m1'], { allowMobileData: false });
    await settle();
    h.transfers[0].finish();
    await settle();
    expect(releaseHash).toBeDefined(); // the part is being hashed right now
    let cancelled = false;
    const cancel = h.store.cancel('m1').then(() => (cancelled = true));
    await settle();
    expect(cancelled).toBe(false);
    releaseHash();
    await cancel;
    expect(h.onDisk.has('/m/m1/a.onnx')).toBe(false);
    expect(h.folders.has('/m/m1')).toBe(false);
    expect(state(h)).toBe('missing');
  });

  it('ModelStore_WhenPauseFails_ShouldMarkFailedWithoutAnUnhandledRejection', async () => {
    const unhandled = vi.fn();
    process.on('unhandledRejection', unhandled);
    const h = harness();
    await h.store.refresh();
    await h.store.download(['m1'], { allowMobileData: false });
    await settle();
    h.hooks.pause = async () => {
      throw new Error('cannot pause');
    };
    h.setNetwork('none');
    await settle();
    expect(state(h)).toBe('failed');
    expect(h.store.statuses()[0].error).toBe('cannot pause');
    expect(h.transfers[0].cancelled).toBe(true);
    await settle();
    process.off('unhandledRejection', unhandled);
    expect(unhandled).not.toHaveBeenCalled();
  });

  it('ModelStore_WhenNetworkFlapsDuringASlowPause_ShouldResumeOnlyAfterThePauseSettled', async () => {
    const h = harness();
    await h.store.refresh();
    await h.store.download(['m1'], { allowMobileData: false });
    await settle();
    let releasePause!: () => void;
    h.hooks.pause = () => new Promise<void>((resolve) => (releasePause = resolve));
    h.setNetwork('none');
    h.setNetwork('wifi');
    await settle();
    expect(h.transfers[0].paused).toBe(false);
    releasePause();
    await settle();
    // The pause landed first, then the resume undid it.
    expect(h.transfers[0].paused).toBe(false);
    expect(state(h)).toBe('downloading');
  });

  it('ModelStore_WhenConnectivityRejects_ShouldMarkFailed', async () => {
    const h = harness();
    h.hooks.current = async () => {
      throw new Error('no netinfo');
    };
    await h.store.refresh();
    await h.store.download(['m1'], { allowMobileData: false });
    await settle();
    expect(state(h)).toBe('failed');
    expect(h.store.statuses()[0].error).toBe('no netinfo');
  });

  it('ModelStore_WhenManifestHasUnsafePaths_ShouldMarkFailedAndNeverDownload', async () => {
    const h = harness('wifi', [
      aModel('../evil'),
      aModel('ok', [{ name: '../a.onnx', sha: GOOD }]),
    ]);
    await h.store.refresh();
    await h.store.download(['../evil', 'ok'], { allowMobileData: false });
    await settle();
    expect(h.transfers).toHaveLength(0);
    expect(h.store.statuses().map((s) => s.state)).toEqual(['failed', 'failed']);
    expect(h.store.manifest()).toEqual([]);
  });

  it.each(['.', '..', '', 'a\0b', 'a\nb', 'a/b', 'a\\b'])(
    'ModelStore_WhenSegmentIs%j_ShouldRejectItAndNeverTouchTheRoot',
    async (bad) => {
      const h = harness('wifi', [aModel(bad), aModel('ok', [{ name: bad, sha: GOOD }])]);
      await h.store.refresh();
      await h.store.download([bad, 'ok'], { allowMobileData: false });
      await h.store.cancel(bad);
      await settle();
      expect(h.transfers).toHaveLength(0);
      expect(h.removed).not.toContain('/m/');
      expect(h.removed).not.toContain('/m');
      expect(h.store.statuses().map((s) => s.state)).toEqual(['failed', 'failed']);
    },
  );

  it('ModelStore_WhenRefreshIsFetching_ShouldQueueDownloadBehindIt', async () => {
    const h = harness();
    await h.store.refresh();
    let release!: () => void;
    h.hooks.fetchManifest = () =>
      new Promise((resolve) => {
        release = () => resolve([aModel('m1', [{ name: 'b.onnx', sha: GOOD }])]);
      });
    const refresh = h.store.refresh();
    const download = h.store.download(['m1'], { allowMobileData: false });
    await settle();
    expect(h.transfers).toHaveLength(0);
    release();
    await refresh;
    await download;
    await settle();
    expect(h.transfers).toHaveLength(1);
    expect(h.transfers[0].url).toMatch(/b\.onnx$/);
  });

  it('ModelStore_WhenRefreshChangesAModelMidDownload_ShouldPublishTheNewManifestOnlyAfterTheJobIsGone', async () => {
    const h = harness();
    await h.store.refresh();
    let releaseHash!: () => void;
    h.hooks.hash = () => new Promise<void>((resolve) => (releaseHash = resolve));
    await h.store.download(['m1'], { allowMobileData: false });
    await settle();
    h.transfers[0].finish(); // the job is now hashing, held open
    await settle();
    h.setManifest([aModel('m1', [{ name: 'b.onnx', sha: GOOD }])]);
    const refresh = h.store.refresh();
    await settle();
    expect(h.store.manifest()[0].files[0].name).toBe('a.onnx');
    expect(h.store.pathsFor('m1')).toBeNull();
    releaseHash();
    await refresh;
    expect(h.store.manifest()[0].files[0].name).toBe('b.onnx');
    expect(h.store.pathsFor('m1')).toBeNull();
    expect(h.onDisk.has('/m/m1/a.onnx')).toBe(false);
  });

  it('ModelStore_WhenRefreshing_ShouldDeleteStalePartFiles', async () => {
    const h = harness();
    h.onDisk.add('/m/m1/a.onnx.part');
    h.folders.add('/m/m1');
    await h.store.refresh();
    expect(h.onDisk.has('/m/m1/a.onnx.part')).toBe(false);
  });

  it('ModelStore_WhenRefreshing_ShouldDeleteEveryPartUnderModelFoldersAndDropFoldersNotInTheManifest', async () => {
    const h = harness();
    h.onDisk.add('/m/m1/old-name.onnx.part');
    h.onDisk.add('/m/m1/a.onnx.part');
    h.onDisk.add('/m/gone/x.onnx.part');
    h.folders.add('/m/m1');
    h.folders.add('/m/gone');
    await h.store.refresh();
    expect(h.onDisk.has('/m/m1/old-name.onnx.part')).toBe(false);
    expect(h.onDisk.has('/m/m1/a.onnx.part')).toBe(false);
    expect(h.onDisk.has('/m/gone/x.onnx.part')).toBe(false);
  });

  it('ModelStore_WhenAnExistingFileCannotBeHashed_ShouldRemoveItAndReportMissing', async () => {
    const h = harness();
    h.onDisk.add('/m/m1/a.onnx');
    h.hooks.hash = async () => {
      throw new Error('native hash failed');
    };
    await h.store.refresh();
    expect(h.onDisk.has('/m/m1/a.onnx')).toBe(false);
    expect(state(h)).toBe('missing');
  });

  it('ModelStore_WhenAManifestFileIsNamedLikeAPart_ShouldKeepItWhenItsHashMatches', async () => {
    const h = harness('wifi', [aModel('m1', [{ name: 'tokens.part', sha: GOOD }])]);
    h.onDisk.add('/m/m1/tokens.part');
    h.hashes.set('/m/m1/tokens.part', GOOD);
    h.folders.add('/m/m1');
    await h.store.refresh();
    expect(h.onDisk.has('/m/m1/tokens.part')).toBe(true);
    expect(state(h)).toBe('ready');
  });

  it('ModelStore_WhenAnOlderManifestLeftAnUnsafeFolder_ShouldRemoveIt', async () => {
    const h = harness();
    h.folders.add('/m/bad\u0001name');
    await h.store.refresh();
    expect(h.removed).toContain('/m/bad\u0001name');
  });
});
