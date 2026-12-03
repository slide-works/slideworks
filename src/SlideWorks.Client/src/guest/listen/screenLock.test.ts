import { describe, expect, it } from 'vitest';
import { createWakeLock } from './screenLock';

function sentinel() {
  const listeners = new Set<() => void>();
  return {
    release: () => Promise.resolve(),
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
});
