import { describe, expect, test } from 'vitest';
import { stepWords, wheelView, type WheelViewInput } from './presenterView';
import type { Wheel, WheelCommand } from './types';

const KEY = 'aaaa';
const NAMES = ['Ben', 'Noor', 'Ploy', 'Mateo'];

const wheel = (over: Partial<Wheel> = {}): Wheel => ({
  key: KEY,
  total: 4,
  on: 4,
  off: [],
  picked: [],
  stays: false,
  canSpin: true,
  before: [],
  ...over,
});
const noor = { index: 1, name: 'Noor' };
// Ploy came off by being picked and Noor has just landed.
const landed = wheel({ on: 3, off: [2], picked: [2], last: noor, before: ['Ploy'] });

const view = (over: Partial<WheelViewInput> = {}) =>
  wheelView({ wheel: wheel(), entries: NAMES, spinning: false, connected: true, ...over });

const button = (command: WheelCommand, label: string, enabled = true, index?: number) => ({
  command,
  key: KEY,
  label,
  enabled,
  ...(index !== undefined && { index }),
});
const spin = button('spin', 'Spin');
const spinOff = button('spin', 'Spin', false);
const again = button('spin', 'Spin again');
const putAllBack = button('reset', 'Put all back');

const words = ({ chip, count, big, strip, note, buttons }: ReturnType<typeof view>) => ({
  chip,
  count,
  big,
  strip,
  note,
  buttons,
});

describe('each row of the table', () => {
  test('ready', () => {
    expect(words(view())).toEqual({
      chip: 'Ready',
      count: '4 of 4 on the wheel',
      big: 'Not spun yet',
      strip: 'Wheel · 4 on it',
      note: 'W spins',
      buttons: [spin],
    });
  });

  test('ready with one switched off can put all back', () => {
    const shown = view({ wheel: wheel({ on: 3, off: [3] }) });
    expect(shown.count).toBe('3 of 4 on the wheel');
    expect(shown.buttons).toEqual([spin, putAllBack]);
  });

  test('spinning', () => {
    expect(words(view({ wheel: landed, spinning: true }))).toEqual({
      chip: 'Spinning',
      count: '3 of 4 on the wheel',
      big: '…',
      strip: 'Wheel · Spinning',
      note: 'You see the name when the room does',
      buttons: [spinOff],
    });
  });

  test('landed', () => {
    expect(words(view({ wheel: landed }))).toEqual({
      chip: 'Landed',
      count: '3 of 4 on the wheel',
      big: 'Noor',
      strip: 'Wheel · Noor',
      note: 'W spins · Noor comes off at the next spin',
      buttons: [again, button('keepIn', 'Keep Noor in', true, 1), putAllBack],
    });
  });

  test('landed, stays', () => {
    const shown = view({ wheel: { ...landed, stays: true } });
    expect(shown.chip).toBe('Landed');
    expect(shown.note).toBe('W spins · Noor stays on the wheel');
    expect(shown.buttons).toEqual([again, button('takeOff', 'Take Noor off'), putAllBack]);
  });

  const alone = wheel({ on: 1, off: [0, 1, 3], canSpin: false });

  test('one on that cannot spin', () => {
    expect(words(view({ wheel: alone }))).toEqual({
      chip: 'One left',
      count: '1 of 4 on the wheel',
      big: 'Not spun yet',
      strip: 'Wheel · 1 on it',
      note: 'Only Ploy is left, so there is nothing to spin',
      buttons: [spinOff, putAllBack],
    });
  });

  test('one on that cannot spin keeps the last pick on show', () => {
    const shown = view({ wheel: { ...alone, off: [0, 2, 3], last: noor } });
    expect(shown.big).toBe('Noor');
    expect(shown.strip).toBe('Wheel · Noor');
    expect(shown.note).toBe('Only Noor is left, so there is nothing to spin');
    expect(shown.buttons).toEqual([spinOff, putAllBack]);
  });

  test('one left that the shorter list no longer has', () => {
    const shown = view({ wheel: alone, entries: ['Ben', 'Noor'] });
    expect(shown.chip).toBe('One left');
    expect(shown.note).toBe('Put some back to spin');
  });

  test('one left with no entries loaded', () => {
    expect(view({ wheel: alone, entries: [] }).note).toBe('Put some back to spin');
  });

  test('one left, the last pick renamed since: the note and the big line agree', () => {
    const shown = view({
      wheel: { ...alone, off: [0, 2, 3], last: noor },
      entries: ['Ben', 'Nour', 'Ploy', 'Mateo'],
    });
    expect(shown.big).toBe('Noor');
    expect(shown.note).toBe('Only Noor is left, so there is nothing to spin');
  });

  test('none on', () => {
    const none = wheel({ on: 0, off: [0, 1, 2, 3], canSpin: false });
    expect(words(view({ wheel: none }))).toEqual({
      chip: 'Ready',
      count: '0 of 4 on the wheel',
      big: 'Not spun yet',
      strip: 'Wheel · 0 on it',
      note: 'Put some back to spin',
      buttons: [spinOff, putAllBack],
    });
  });

  test('not connected keeps the words and turns everything off', () => {
    const shown = view({ wheel: landed, connected: false });
    expect(words(shown)).toEqual({
      chip: 'Offline',
      count: '3 of 4 on the wheel',
      big: 'Noor',
      strip: 'Wheel · Noor',
      note: 'Reconnecting. Spin waits until it is back.',
      buttons: [
        { ...again, enabled: false },
        button('keepIn', 'Keep Noor in', false, 1),
        { ...putAllBack, enabled: false },
      ],
    });
    expect(shown.ticks.map((tick) => tick.enabled)).toEqual([false, false, false, false]);
  });

  test('not joined yet is ready from the entries, with everything off', () => {
    const shown = view({ wheel: undefined });
    expect(words(shown)).toEqual({
      chip: 'Ready',
      count: '4 of 4 on the wheel',
      big: 'Not spun yet',
      strip: 'Wheel · 4 on it',
      note: 'W spins',
      buttons: [{ ...spinOff, key: '' }],
    });
    expect(shown.ticks.map((tick) => [tick.label, tick.enabled])).toEqual(
      NAMES.map((name) => [`✓ ${name}`, false]),
    );
  });
});

describe('a button names the entry', () => {
  const twenty = 'Abcdefghij Klmnopqrs';
  const labels = (name: string, stays: boolean) =>
    view({ wheel: { ...landed, stays, last: { index: 1, name } } }).buttons[1]?.label;

  test('in full up to 20 characters', () => {
    expect(twenty).toHaveLength(20);
    expect(labels(twenty, false)).toBe(`Keep ${twenty} in`);
    expect(labels(twenty, true)).toBe(`Take ${twenty} off`);
  });

  test('as it above 20', () => {
    expect(labels(`${twenty}t`, false)).toBe('Keep it in');
    expect(labels(`${twenty}t`, true)).toBe('Take it off');
    const long = { index: 1, name: `${twenty}t` };
    expect(view({ wheel: { ...landed, stays: true, last: long } }).buttons[1]).toEqual(
      button('takeOff', 'Take it off'),
    );
  });
});

describe('ticks', () => {
  test('on, just picked, picked and taken off', () => {
    const shown = view({ wheel: { ...landed, on: 2, off: [2, 3] } });
    expect(shown.ticks).toEqual([
      {
        index: 0,
        label: '✓ Ben',
        state: 'on',
        enabled: true,
        press: { command: 'takeOff', key: KEY, index: 0 },
      },
      { index: 1, label: 'Noor · just picked', state: 'justPicked', enabled: false },
      {
        index: 2,
        label: 'Ploy · picked',
        state: 'picked',
        enabled: true,
        press: { command: 'putBack', key: KEY, index: 2 },
      },
      {
        index: 3,
        label: 'Mateo',
        state: 'off',
        enabled: true,
        press: { command: 'putBack', key: KEY, index: 3 },
      },
    ]);
  });

  test('the same name twice, one of them off', () => {
    const shown = view({ entries: ['Ben', 'Ben'], wheel: wheel({ total: 2, on: 1, off: [1] }) });
    expect(shown.ticks.map((tick) => [tick.label, tick.press])).toEqual([
      ['✓ Ben', { command: 'takeOff', key: KEY, index: 0 }],
      ['Ben', { command: 'putBack', key: KEY, index: 1 }],
    ]);
  });
});

test('spinning, nothing tells which entry is being picked', () => {
  const picking = (index: number) =>
    view({ wheel: { ...landed, last: { index, name: NAMES[index]! } }, spinning: true });
  const shown = picking(1);
  expect(shown.ticks.map((tick) => tick.label)).toEqual([
    '✓ Ben',
    '✓ Noor',
    'Ploy · picked',
    '✓ Mateo',
  ]);
  expect(shown.ticks.map((tick) => tick.enabled)).toEqual([false, false, false, false]);
  expect(picking(3)).toEqual(shown);
});

test('an entry renamed since the spin: the big line keeps the name that was picked', () => {
  const shown = view({ wheel: landed, entries: ['Ben', 'Nour', 'Ploy', 'Mateo'] });
  expect(shown.big).toBe('Noor');
  expect(shown.strip).toBe('Wheel · Noor');
});

test('two on, one of them the last pick: Spin again is on', () => {
  const two = wheel({ on: 2, off: [2, 3], last: noor });
  expect(view({ wheel: two }).buttons[0]).toEqual(again);
});

test('thousands are separated', () => {
  const shown = view({ wheel: wheel({ total: 5000, on: 4997, off: [0, 1, 2] }) });
  expect(shown.count).toBe('4,997 of 5,000 on the wheel');
  expect(shown.strip).toBe('Wheel · 4,997 on it');
});

describe("the words for a slide's next step", () => {
  const wheelSlide = { steps: 1, wheel: { key: KEY } };

  test.each([
    ['nothing picked', wheel(), 'spin the wheel'],
    ['no state yet', null, 'spin the wheel'],
    ['a pick to show again', landed, 'show the result'],
    ['no pick and one on', wheel({ on: 1, off: [1, 2, 3], canSpin: false }), 'nothing to spin'],
    ['no pick and none on', wheel({ on: 0, off: [0, 1, 2, 3], canSpin: false }), 'nothing to spin'],
    ['a pick that is the only one left', { ...landed, canSpin: false }, 'show the result'],
  ])('a wheel with %s', (_, state, words) => {
    expect(stepWords(wheelSlide, 1, state)).toBe(words);
  });

  // A template's own layout named `wheel` has no key, so it arrives like any other slide.
  test('a slide without a wheel counts its reveals, whatever the state holds', () => {
    expect(stepWords({ steps: 4 }, 2, null)).toBe('reveal 2 of 4');
    expect(stepWords({ steps: 1 }, 1, landed)).toBe('reveal 1 of 1');
    expect(stepWords(undefined, 2, null)).toBe('reveal 2 of 2');
  });
});
