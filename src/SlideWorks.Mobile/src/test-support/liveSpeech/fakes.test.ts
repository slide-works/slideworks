import { describe, expect, it } from 'vitest';
import { fakeModelStore, fakeSpeakerHubLease } from './fakes';

describe('fakeSpeakerHubLease', () => {
  it('records rejoin calls', async () => {
    const lease = fakeSpeakerHubLease();
    await lease.rejoin();
    await lease.rejoin();
    expect(lease.rejoins).toBe(2);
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
