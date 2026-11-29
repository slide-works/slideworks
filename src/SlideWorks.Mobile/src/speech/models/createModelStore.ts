import type { SpeechModelView } from '@slideworks/core/liveSpeech/speechModels';
import type { Network, ModelStoreDeps, Transfer } from './ports';
import type { ModelPaths, ModelState, ModelStatus, ModelStore } from './types';

type Entry = { state: ModelState; receivedBytes: number; error: string | null };

type Job = {
  model: SpeechModelView;
  allowMobileData: boolean;
  // Set by cancel(), a refresh that changes or drops the model, or a failed pause/resume. The job then stops quietly.
  cancelled: boolean;
  transfer: Transfer | null;
  // Resolves the wait for a usable network between files.
  wake: (() => void) | null;
  // Pause and resume commands run one after another, so they never overlap or reorder.
  commands: Promise<void>;
  // Settles (never rejects) once nothing of this job is still running.
  done: Promise<void>;
};

const ATTEMPTS = 2; // a checksum mismatch gets one retry

// A manifest id or file name becomes part of a path, so it must stay one path segment.
// Rejects empty, ".", "..", NUL and other control characters, and both slashes.
const isSafeSegment = (value: string) => {
  if (value === '' || value === '.' || value === '..') return false;
  for (const char of value) {
    const code = char.charCodeAt(0);
    if (code < 0x20 || code === 0x7f || char === '/' || char === '\\') return false;
  }
  return true;
};
const isSafeModel = (model: SpeechModelView) =>
  isSafeSegment(model.id) && model.files.every((file) => isSafeSegment(file.name));
const sameFiles = (a: SpeechModelView, b: SpeechModelView) =>
  JSON.stringify(a.files) === JSON.stringify(b.files);
const messageOf = (error: unknown, fallback: string) =>
  error instanceof Error ? error.message : fallback;

// The model store's rules: the manifest, files kept per model, `.part` files renamed once their SHA-256 matches, waiting
// for Wi-Fi unless mobile data is allowed, and dropping models the manifest no longer lists.
export function createModelStore(deps: ModelStoreDeps): ModelStore {
  const { files, connectivity } = deps;
  let manifest: SpeechModelView[] = [];
  let snapshot: ModelStatus[] = [];
  let network: Network = 'none';
  let networkKnown = false;
  let networkProbe: Promise<void> | null = null;
  let unsubscribeNetwork: (() => void) | null = null;
  // refresh(), download() and cancel() run one after another, so none sees another's half-finished work.
  let queue: Promise<unknown> = Promise.resolve();
  let rejected: SpeechModelView[] = [];
  const entries = new Map<string, Entry>();
  const jobs = new Map<string, Job>();
  const listeners = new Set<() => void>();

  const folder = (id: string) => `${files.root}/${id}`;
  const finalPath = (id: string, name: string) => `${folder(id)}/${name}`;

  function exclusive<T>(operation: () => Promise<T>): Promise<T> {
    const result = queue.then(operation);
    queue = result.catch(() => undefined);
    return result;
  }

  function rebuild() {
    snapshot = [...manifest, ...rejected].map((model) => {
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

  // A cancelled job never touches the model's status again.
  function setFor(job: Job, patch: Partial<Entry>) {
    if (!job.cancelled) set(job.model.id, patch);
  }

  const networkAllows = (job: Job) =>
    network === 'wifi' || (job.allowMobileData && network === 'cellular');

  // Stops the job and shows the failure; used when a transfer command itself fails.
  function failJob(job: Job, error: unknown) {
    if (job.cancelled) return;
    set(job.model.id, { state: 'failed', error: messageOf(error, 'The download failed') });
    job.cancelled = true;
    stopTransfer(job);
    job.wake?.();
  }

  function stopTransfer(job: Job) {
    try {
      job.transfer?.cancel();
    } catch {
      // The transfer is already over.
    }
  }

  function command(job: Job, action: (transfer: Transfer) => Promise<void> | void) {
    job.commands = job.commands.then(async () => {
      const transfer = job.transfer;
      if (!transfer || job.cancelled) return;
      try {
        await action(transfer);
      } catch (error) {
        if (job.transfer === transfer) failJob(job, error);
      }
    });
  }

  function onNetwork(job: Job) {
    const id = job.model.id;
    const state = entries.get(id)?.state;
    if (!networkAllows(job) && state === 'downloading') {
      set(id, { state: 'waitingForWifi' });
      command(job, (transfer) => transfer.pause());
    } else if (networkAllows(job) && state === 'waitingForWifi') {
      set(id, { state: 'downloading' });
      command(job, (transfer) => transfer.resume());
      job.wake?.();
    }
  }

  function watchNetwork() {
    if (unsubscribeNetwork) return;
    unsubscribeNetwork = connectivity.subscribe((next) => {
      network = next;
      networkKnown = true;
      for (const job of [...jobs.values()]) onNetwork(job);
    });
  }

  function unwatchNetworkWhenIdle() {
    if (jobs.size > 0) return;
    unsubscribeNetwork?.();
    unsubscribeNetwork = null;
    networkKnown = false;
  }

  // The first job asks for the current network; a change reported meanwhile wins.
  async function ensureNetwork() {
    if (networkKnown) return;
    networkProbe ??= connectivity
      .current()
      .then((current) => {
        if (!networkKnown) {
          network = current;
          networkKnown = true;
        }
      })
      .finally(() => {
        networkProbe = null;
      });
    await networkProbe;
  }

  async function waitForNetwork(job: Job) {
    while (!networkAllows(job) && !job.cancelled) {
      setFor(job, { state: 'waitingForWifi' });
      await new Promise<void>((resolve) => {
        job.wake = resolve;
      });
      job.wake = null;
    }
  }

  // A final file that fails its checksum (or can't be hashed) is deleted, so it is never reported or kept.
  async function matches(path: string, sha256: string) {
    if (!(await files.exists(path))) return false;
    try {
      if ((await files.sha256(path)) === sha256) return true;
    } catch {
      // Unhashable: treated as a mismatch.
    }
    await files.remove(path);
    return false;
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
      setFor(job, { state: 'downloading' });
      job.transfer = files.startTransfer(file.url, part, (written) =>
        setFor(job, { receivedBytes: doneBytes + written }),
      );
      await job.transfer.done;
      job.transfer = null;
      if (job.cancelled) return true;
      const hash = await files.sha256(part);
      if (job.cancelled) return true;
      if (hash === file.sha256) {
        await files.remove(target);
        if (job.cancelled) return true;
        await files.move(part, target);
        return true;
      }
      await files.remove(part);
    }
    return false;
  }

  async function run(job: Job, after: Promise<void>) {
    const { model } = job;
    const id = model.id;
    try {
      await after;
      await ensureNetwork();
      if (job.cancelled) return;
      await files.ensureDirectory(folder(id));
      let doneBytes = 0;
      for (const file of model.files) {
        if (job.cancelled) return;
        if (!(await matches(finalPath(id, file.name), file.sha256))) {
          if (job.cancelled) return;
          const matched = await fetchFile(job, file, doneBytes);
          if (job.cancelled) return;
          if (!matched) {
            set(id, { state: 'failed', error: `${file.name} did not match its checksum` });
            return;
          }
        }
        doneBytes += file.bytes;
        setFor(job, { receivedBytes: doneBytes });
      }
      setFor(job, { state: 'ready', receivedBytes: model.bytes, error: null });
    } catch (error) {
      setFor(job, { state: 'failed', error: messageOf(error, 'The download failed') });
    } finally {
      if (jobs.get(id) === job) jobs.delete(id);
      unwatchNetworkWhenIdle();
    }
  }

  // Stops the job and waits until nothing of it is still running, so no file lands afterwards.
  async function cancelJob(id: string) {
    const job = jobs.get(id);
    if (!job) return;
    job.cancelled = true;
    stopTransfer(job);
    job.wake?.();
    await job.done;
  }

  async function isComplete(model: SpeechModelView) {
    for (const file of model.files) {
      if (!(await matches(finalPath(model.id, file.name), file.sha256))) return false;
    }
    return true;
  }

  async function applyManifest() {
    const next = await deps.fetchManifest();
    const safe = next.filter(isSafeModel);
    const unsafe = next.filter((model) => !isSafeModel(model));
    const listed = new Set(safe.map((model) => model.id));
    // Jobs of a changed or dropped model go first, and their files are cleaned before any new metadata is published.
    for (const [id, job] of [...jobs]) {
      const current = safe.find((model) => model.id === id);
      if (current && sameFiles(current, job.model)) continue;
      await cancelJob(id);
      entries.delete(id);
      if (isSafeSegment(id)) await files.remove(folder(id));
    }
    const nextEntries = new Map<string, Entry>();
    const changed = new Set(
      safe.filter((model) => {
        const old = manifest.find((m) => m.id === model.id);
        return !old || !sameFiles(old, model);
      }),
    );
    for (const name of await files.listModelFolders()) {
      // Entries from an older manifest may have unsafe names; they are orphans too (never the root itself).
      if (name === '' || name === '.' || name === '..' || name.includes('/') || jobs.has(name))
        continue;
      if (!listed.has(name)) {
        await files.remove(folder(name));
        continue;
      }
      const current = new Set(safe.find((model) => model.id === name)?.files.map((f) => f.name));
      for (const file of await files.listFiles(folder(name))) {
        // A manifest file name such as `tokens.part` is a real model file; its checksum decides, not its suffix.
        if (file.endsWith('.part') && !current.has(file))
          await files.remove(`${folder(name)}/${file}`);
      }
    }
    for (const model of safe) {
      if (jobs.has(model.id)) continue;
      const ready = await isComplete(model);
      const before = entries.get(model.id);
      if (ready)
        nextEntries.set(model.id, { state: 'ready', receivedBytes: model.bytes, error: null });
      else if (before?.state === 'failed' && !changed.has(model)) nextEntries.set(model.id, before);
      else nextEntries.set(model.id, { state: 'missing', receivedBytes: 0, error: null });
    }
    // Publish everything at once.
    for (const id of [...entries.keys()]) if (!listed.has(id) || !jobs.has(id)) entries.delete(id);
    for (const [id, entry] of nextEntries) entries.set(id, entry);
    for (const model of unsafe) {
      entries.set(model.id, {
        state: 'failed',
        receivedBytes: 0,
        error: 'The manifest lists an unsafe file name',
      });
    }
    manifest = safe;
    rejected = unsafe;
    rebuild();
  }

  return {
    refresh: () => exclusive(applyManifest),
    statuses: () => snapshot,
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    // Reserves each job before the first await, so two calls for one model share one transfer.
    download: (ids, { allowMobileData }) =>
      exclusive(async () => {
        for (const id of ids) {
          const model = manifest.find((m) => m.id === id);
          if (!model || !isSafeModel(model)) continue;
          const existing = jobs.get(id);
          if (existing && !existing.cancelled) {
            existing.allowMobileData = allowMobileData;
            onNetwork(existing);
            continue;
          }
          if (entries.get(id)?.state === 'ready') continue;
          const job: Job = {
            model,
            allowMobileData,
            cancelled: false,
            transfer: null,
            wake: null,
            commands: Promise.resolve(),
            done: Promise.resolve(),
          };
          jobs.set(id, job);
          watchNetwork();
          set(id, { state: 'downloading', receivedBytes: 0, error: null });
          job.done = run(job, existing?.done ?? Promise.resolve());
        }
      }),
    cancel: (id) =>
      exclusive(async () => {
        if (!isSafeSegment(id)) return;
        await cancelJob(id);
        // A download started meanwhile owns the folder now.
        if (jobs.has(id)) return;
        await files.remove(folder(id));
        set(id, { state: 'missing', receivedBytes: 0, error: null });
      }),
    pathsFor(id): ModelPaths | null {
      const model = manifest.find((m) => m.id === id);
      if (!model || entries.get(id)?.state !== 'ready') return null;
      return Object.fromEntries(model.files.map((f) => [f.role, finalPath(id, f.name)]));
    },
    manifest: () => manifest,
  };
}
