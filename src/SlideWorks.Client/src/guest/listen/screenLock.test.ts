import { describe, expect, it } from 'vitest';
import { createWakeLock } from './screenLock';

function sentinel() {
  const listeners = new Set<() => void>();
  return {
    released: 0,
    release() {
      this.released += 1;
      return Promise.resolve();
    },
    addEventListener: (_t: 'release', cb: () => void) => void listeners.add(cb),
    removeEventListener: (_t: 'release', cb: () => void) => void listeners.delete(cb),
    systemRelease: () => [...listeners].forEach((cb) => cb()),
  };
}

describe('createWakeLock', () => {
  it('createWakeLock_WhenRequestRejected_ShouldAnswerRefused', async () => {
    const lock = createWakeLock({
      wakeLock: { request: () => Promise.reject(new Error('gesture')) },
    });
    expect(await lock.hold()).toBe('refused');
  });

  it('createWakeLock_WhenSystemReleases_ShouldCallOnLost', async () => {
    const s = sentinel();
    const lock = createWakeLock({ wakeLock: { request: () => Promise.resolve(s) } });
    let lost = 0;
    lock.onLost(() => (lost += 1));
    expect(await lock.hold()).toBe('held');
    s.systemRelease();
    expect(lost).toBe(1);
  });

  it('createWakeLock_WhenReleasedByThePage_ShouldNotCallOnLost', async () => {
    const s = sentinel();
    const lock = createWakeLock({ wakeLock: { request: () => Promise.resolve(s) } });
    let lost = 0;
    lock.onLost(() => (lost += 1));
    await lock.hold();
    lock.release();
    s.systemRelease();
    expect(lost).toBe(0);
  });

  it('createWakeLock_WhenNoApi_ShouldAnswerUnsupported', async () => {
    const lock = createWakeLock({});
    expect(lock.supported).toBe(false);
    expect(await lock.hold()).toBe('unsupported');
  });

  it('createWakeLock_WhenReleasedWhileRequestPending_ShouldReleaseLockWhenGranted', async () => {
    const s = sentinel();
    let grant: (value: ReturnType<typeof sentinel>) => void = () => undefined;
    const lock = createWakeLock({
      wakeLock: { request: () => new Promise((resolve) => (grant = resolve)) },
    });
    let lost = 0;
    lock.onLost(() => (lost += 1));
    const held = lock.hold();
    lock.release();
    grant(s);
    expect(await held).toBe('refused');
    expect(s.released).toBe(1);
    s.systemRelease();
    expect(lost).toBe(0);
  });

  it('createWakeLock_WhenNewLockLostWhileOldReleasePending_ShouldCallOnLost', async () => {
    const first = sentinel();
    const second = sentinel();
    let finishFirstRelease: () => void = () => undefined;
    first.release = () => new Promise<void>((resolve) => (finishFirstRelease = resolve));
    const queue = [first, second];
    const lock = createWakeLock({ wakeLock: { request: () => Promise.resolve(queue.shift()!) } });
    let lost = 0;
    lock.onLost(() => (lost += 1));
    await lock.hold();
    lock.release();
    expect(await lock.hold()).toBe('held');
    // The system takes the new lock while the first release has not finished.
    second.systemRelease();
    expect(lost).toBe(1);
    finishFirstRelease();
    first.systemRelease();
    expect(lost).toBe(1);
  });
});
