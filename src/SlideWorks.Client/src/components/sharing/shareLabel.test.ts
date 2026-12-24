import { describe, expect, it } from 'vitest';
import { VISIBILITY_LABEL, shareLabel } from './shareLabel';

const counts = (teams: number, people: number) => ({ teams, people });

describe('shareLabel', () => {
  it.each([
    [{ level: 'private', shared: counts(1, 2) }, 'Private'],
    [{ level: 'link', shared: counts(0, 0) }, 'Anyone with the link'],
    [{ level: 'public', shared: null }, 'Public'],
    [{ level: 'public', shared: null, everyoneCanEdit: true }, 'Public · everyone can edit'],
    [{ level: 'private', shared: null, everyoneCanEdit: true }, 'Private'],
    [{ level: 'named', shared: counts(1, 2) }, '1 team and 2 named viewers'],
    [{ level: 'named', shared: counts(2, 1) }, '2 teams and 1 named viewer'],
    [{ level: 'named', shared: counts(1, 0) }, '1 team'],
    [{ level: 'named', shared: counts(0, 3) }, '3 named viewers'],
    [{ level: 'named', shared: counts(0, 0) }, 'Only you'],
    [{ level: 'named', shared: null }, 'Shared with you'],
  ] as const)('ShareLabel_When%j_ShouldRead%s', (input, label) => {
    expect(shareLabel(input)).toBe(label);
  });

  it('VisibilityLabel_WhenNamed_ShouldReadShared', () => {
    expect(VISIBILITY_LABEL).toEqual({ private: 'Private', public: 'Public', named: 'Shared' });
  });
});
