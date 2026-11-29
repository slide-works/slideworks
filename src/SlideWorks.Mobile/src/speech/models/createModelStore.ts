import type { SpeechModelView } from '@slideworks/core/liveSpeech/speechModels';
import type { Network, ModelStoreDeps, Transfer } from './ports';
import type { ModelPaths, ModelState, ModelStatus, ModelStore } from './types';

type Entry = { state: ModelState; receivedBytes: number; error: string | null };

type Job = {
  model: SpeechModelView;
  allowMobileData: boolean;
  cancelled: boolean;
  transfer: Transfer | null;
  // Resolves the wait for a usable network between files.
  wake: (() => void) | null;
};

const ATTEMPTS = 2; // a checksum mismatch gets one retry

// The model store's rules: the manifest, files kept per model, `.part` files renamed once their SHA-256 matches, waiting
// for Wi-Fi unless mobile data is allowed, and dropping models the manifest no longer lists.
export function createModelStore(deps: ModelStoreDeps): ModelStore {
  const { files, connectivity } = deps;
  let manifest: SpeechModelView[] = [];
  let snapshot: ModelStatus[] = [];
  let network: Network = 'none';
  let unsubscribeNetwork: (() => void) | null = null;
  const entries = new Map<string, Entry>();
  const jobs = new Map<string, Job>();
  const listeners = new Set<() => void>();

  const folder = (id: string) => `${files.root}/${id}`;
  const finalPath = (id: string, name: string) => `${folder(id)}/${name}`;

  function rebuild() {
    snapshot = manifest.map((model) => {
      const entry = entries.get(model.id) ?? { state: 'missing', receivedBytes: 0, error: null };
      return {
        id: model.id,
        purpose: model.purpose,
        lang: model.languages[0] ?? null,
        state: entry.state,
        bytes: model.bytes,
        receivedBytes: entry.receivedBytes,
        error: entry.error,
      };
    });
    for (const listener of [...listeners]) listener();
  }

  function set(id: string, patch: Partial<Entry>) {
    const entry = entries.get(id) ?? { state: 'missing', receivedBytes: 0, error: null };
    entries.set(id, { ...entry, ...patch });
    rebuild();
  }

  const networkAllows = (job: Job) =>
    network === 'wifi' || (job.allowMobileData && network === 'cellular');

  function onNetwork(job: Job) {
    const id = job.model.id;
    const state = entries.get(id)?.state;
    if (!networkAllows(job) && state === 'downloading') {
      set(id, { state: 'waitingForWifi' });
      void job.transfer?.pause();
    } else if (networkAllows(job) && state === 'waitingForWifi') {
      set(id, { state: 'downloading' });
      job.transfer?.resume();
      job.wake?.();
    }
  }

  function watchNetwork() {
    if (unsubscribeNetwork) return;
    unsubscribeNetwork = connectivity.subscribe((next) => {
      network = next;
      for (const job of [...jobs.values()]) onNetwork(job);
    });
  }

  function unwatchNetworkWhenIdle() {
    if (jobs.size > 0) return;
    unsubscribeNetwork?.();
    unsubscribeNetwork = null;
  }

  async function waitForNetwork(job: Job) {
    while (!networkAllows(job) && !job.cancelled) {
      set(job.model.id, { state: 'waitingForWifi' });
      await new Promise<void>((resolve) => {
        job.wake = resolve;
      });
      job.wake = null;
    }
  }

  // Downloads one file into a `.part`, checks it, and renames it. Returns false when the checksum never matched.
  async function fetchFile(job: Job, file: SpeechModelView['files'][number], doneBytes: number) {
    const id = job.model.id;
    const target = finalPath(id, file.name);
    const part = `${target}.part`;
    for (let attempt = 0; attempt < ATTEMPTS; attempt += 1) {
      await waitForNetwork(job);
      if (job.cancelled) return true;
      await files.remove(part);
      set(id, { state: 'downloading' });
      job.transfer = files.startTransfer(file.url, part, (written) =>
        set(id, { receivedBytes: doneBytes + written }),
      );
      await job.transfer.done;
      job.transfer = null;
      if ((await files.sha256(part)) === file.sha256) {
        await files.move(part, target);
        return true;
      }
      await files.remove(part);
    }
    return false;
  }

  async function run(job: Job) {
    const { model } = job;
    const id = model.id;
    try {
      await files.ensureDirectory(folder(id));
      let doneBytes = 0;
      for (const file of model.files) {
        if (!(await files.exists(finalPath(id, file.name)))) {
          const matched = await fetchFile(job, file, doneBytes);
          if (job.cancelled) return;
          if (!matched) {
            set(id, { state: 'failed', error: `${file.name} did not match its checksum` });
            return;
          }
        }
        doneBytes += file.bytes;
        set(id, { receivedBytes: doneBytes });
      }
      set(id, { state: 'ready', receivedBytes: model.bytes, error: null });
    } catch (error) {
      if (job.cancelled) return;
      set(id, {
        state: 'failed',
        error: error instanceof Error ? error.message : 'The download failed',
      });
    } finally {
      if (jobs.get(id) === job) jobs.delete(id);
      unwatchNetworkWhenIdle();
    }
  }

  async function cancelJob(id: string) {
    const job = jobs.get(id);
    if (!job) return;
    job.cancelled = true;
    job.transfer?.cancel();
    job.wake?.();
    jobs.delete(id);
    unwatchNetworkWhenIdle();
  }

  async function isComplete(model: SpeechModelView) {
    for (const file of model.files) {
      if (!(await files.exists(finalPath(model.id, file.name)))) return false;
    }
    return true;
  }

  return {
    async refresh() {
      manifest = await deps.fetchManifest();
      const listed = new Set(manifest.map((model) => model.id));
      for (const id of [...jobs.keys()]) if (!listed.has(id)) await cancelJob(id);
      for (const id of [...entries.keys()]) if (!listed.has(id)) entries.delete(id);
      for (const name of await files.listModelFolders()) {
        if (!listed.has(name)) await files.remove(folder(name));
      }
      for (const model of manifest) {
        if (jobs.has(model.id)) continue;
        const ready = await isComplete(model);
        const previous = entries.get(model.id);
        if (ready)
          entries.set(model.id, { state: 'ready', receivedBytes: model.bytes, error: null });
        else if (previous?.state !== 'failed') {
          entries.set(model.id, { state: 'missing', receivedBytes: 0, error: null });
        }
      }
      rebuild();
    },
    statuses: () => snapshot,
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    async download(ids, { allowMobileData }) {
      const started: Job[] = [];
      for (const id of ids) {
        const model = manifest.find((m) => m.id === id);
        if (!model) continue;
        const existing = jobs.get(id);
        if (existing) {
          existing.allowMobileData = allowMobileData;
          onNetwork(existing);
          continue;
        }
        if (entries.get(id)?.state === 'ready') continue;
        started.push({ model, allowMobileData, cancelled: false, transfer: null, wake: null });
      }
      if (started.length === 0) return;
      network = await connectivity.current();
      watchNetwork();
      for (const job of started) {
        jobs.set(job.model.id, job);
        set(job.model.id, { state: 'downloading', receivedBytes: 0, error: null });
        void run(job);
      }
    },
    async cancel(id) {
      await cancelJob(id);
      await files.remove(folder(id));
      set(id, { state: 'missing', receivedBytes: 0, error: null });
    },
    pathsFor(id): ModelPaths | null {
      const model = manifest.find((m) => m.id === id);
      if (!model || entries.get(id)?.state !== 'ready') return null;
      return Object.fromEntries(model.files.map((f) => [f.role, finalPath(id, f.name)]));
    },
    manifest: () => manifest,
  };
}
