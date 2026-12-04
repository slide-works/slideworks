import { describe, expect, test } from 'vitest';
import {
  SWITCH_MAX_SIDE,
  TWO_PANES_MIN_WIDTH,
  UNFOLDED_MIN_SIDE,
} from '@slideworks/core/layout/foldLayout';
import { FULL_SCREEN, SWITCH_SHOWN, TWO_PANES_AUTO, UNFOLDED } from './guestLayout';

// Every number in a C5 query is one of C6's shared sizes (or the 500 px full-screen height C5 owns).
const FULL_SCREEN_MAX_HEIGHT = 500;

describe('guestLayoutQueries', () => {
  test('guestLayoutQueries_WhenRead_ShouldUseTheSharedSizes', () => {
    expect(UNFOLDED).toBe(
      `(min-width: ${UNFOLDED_MIN_SIDE}px) and (min-height: ${UNFOLDED_MIN_SIDE}px)`,
    );
    expect(SWITCH_SHOWN).toBe(
      `(pointer: coarse) and (min-width: ${UNFOLDED_MIN_SIDE}px) and (min-height: ${UNFOLDED_MIN_SIDE}px) and (max-width: ${SWITCH_MAX_SIDE}px) and (max-height: ${SWITCH_MAX_SIDE}px)`,
    );
    expect(TWO_PANES_AUTO).toBe(
      `(orientation: landscape) and (min-width: ${TWO_PANES_MIN_WIDTH}px) and (min-height: ${FULL_SCREEN_MAX_HEIGHT + 1}px)`,
    );
    expect(FULL_SCREEN).toBe(
      `(orientation: landscape) and (max-height: ${FULL_SCREEN_MAX_HEIGHT}px)`,
    );
  });
});
