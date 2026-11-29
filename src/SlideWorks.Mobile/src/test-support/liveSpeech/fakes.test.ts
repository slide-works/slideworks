import { describe, expect, it } from 'vitest';
import { fakeModelStore, fakeSpeakerHubLease } from './fakes';

describe('fakeSpeakerHubLease', () => {
  it('records rejoin calls', async () => {
    const lease = fakeSpeakerHubLease();
    await lease.rejoin();
    await lease.rejoin();
    expect(lease.rejoins).toBe(2);
  });

  it('fires onRejoined when rejoin() is called, like the real lease', async () => {
    const lease = fakeSpeakerHubLease();
    let fired = 0;
    const off = lease.onRejoined(() => (fired += 1));
    await lease.rejoin();
    expect(fired).toBe(1);
    off();
    await lease.rejoin();
    expect(fired).toBe(1);
  });

  it('throws on an invoke with no configured answer', () => {
    const lease = fakeSpeakerHubLease();
    expect(() => lease.invoke('SetCaptions')).toThrow(/no answer configured for SetCaptions/);
    lease.respond('SetCaptions', 1);
    return expect(lease.invoke('SetCaptions')).resolves.toBe(1);
  });
});

describe('fakeModelStore', () => {
  it('can be called with no arguments', () => {
    const store = fakeModelStore();
    expect(store.manifest()).toEqual([]);
    expect(store.statuses()).toEqual([]);
  });
});
