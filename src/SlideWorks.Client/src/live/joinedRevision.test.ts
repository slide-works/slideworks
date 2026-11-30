import { describe, expect, it } from 'vitest';
import { acceptJoinedCount } from './joinedRevision';

describe('acceptJoinedCount', () => {
  it('discards a count whose revision is lower than one already shown', () => {
    expect(acceptJoinedCount(20, { revision: 10 })).toBeNull();
  });

  it('accepts a higher revision and returns it as the new highest', () => {
    expect(acceptJoinedCount(10, { revision: 20 })).toBe(20);
  });

  it('accepts a repeated revision', () => {
    expect(acceptJoinedCount(10, { revision: 10 })).toBe(10);
  });

  it('accepts a count with no revision and keeps the highest', () => {
    expect(acceptJoinedCount(10, {})).toBe(10);
    expect(acceptJoinedCount(10, { revision: null })).toBe(10);
  });
});
