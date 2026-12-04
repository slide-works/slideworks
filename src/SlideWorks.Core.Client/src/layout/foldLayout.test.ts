import { describe, expect, it } from 'vitest';
import * as foldLayout from './foldLayout';

describe('foldLayout', () => {
  it('foldLayout_WhenRead_ShouldHoldTheDesignSizes', () => {
    expect({ ...foldLayout }).toEqual({
      UNFOLDED_MIN_SIDE: 600,
      SHORT_MAX_HEIGHT: 800,
      COLUMN_MAX_WIDTH: 440,
      SIDE_SHEET_WIDTH: 340,
      GUEST_RIGHT_PANE_WIDTH: 320,
      TWO_PANES_MIN_WIDTH: 800,
      SWITCH_MAX_SIDE: 1100,
      KEYPAD_KEY_COMPACT: 44,
    });
  });
});
