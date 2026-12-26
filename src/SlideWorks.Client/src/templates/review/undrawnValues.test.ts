import { describe, expect, it } from 'vitest';
import { undrawnValuesOf } from './undrawnValues';

const tone = { type: 'enum' as const, values: ['calm', 'loud'] };

describe('undrawnValuesOf', () => {
  it('looks inside lists, of fields and of scalars', () => {
    const slots = {
      rows: { type: 'list' as const, min: 1, max: 3, of: { tone } },
      marks: { type: 'list' as const, min: 1, max: 3, of: tone },
    };
    expect(undrawnValuesOf(slots, [{ rows: [{ tone: 'calm' }], marks: ['loud'] }])).toEqual([
      'rows.tone: loud',
      'marks: calm',
    ]);
    expect(
      undrawnValuesOf(slots, [
        { rows: [{ tone: 'calm' }], marks: ['loud'] },
        { rows: [{ tone: 'loud' }], marks: ['calm'] },
      ]),
    ).toEqual([]);
  });
});
