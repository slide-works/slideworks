import { act, useEffect } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { wheelView } from '../presenterView';
import type { WheelCommand, WheelRequest } from '../types';
import {
  useWheelCommands,
  WHEEL_FAILED,
  wheelButtonId,
  type WheelCommands,
} from './useWheelCommands';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const KEY = 'aaaa';
const spin: WheelRequest = { command: 'spin', key: KEY };
const takeOff = (index: number): WheelRequest => ({ command: 'takeOff', key: KEY, index });

const viewOf = (key: string) =>
  wheelView({
    wheel: { key, total: 2, on: 2, off: [], before: [] },
    entries: ['Ben', 'Noor'],
    spinning: false,
    connected: true,
  });

// Each call waits until the test answers it.
const calls: { resolve: () => void; reject: () => void }[] = [];
const setWheel = vi.fn<(command: WheelCommand, key: string, index?: number) => Promise<void>>(
  () =>
    new Promise((resolve, reject) => {
      calls.push({ resolve, reject: () => reject(new Error('lost')) });
    }),
);

let root: Root;
let commands: WheelCommands;

function Probe({ connected }: { connected: boolean }) {
  const latest = useWheelCommands(setWheel, connected);
  useEffect(() => {
    commands = latest;
  });
  return null;
}

const render = (connected = true) => act(async () => root.render(<Probe connected={connected} />));
const press = (...requests: WheelRequest[]) =>
  act(async () => requests.forEach((request) => commands.send(request)));
const answer = (call: number, how: 'resolve' | 'reject' = 'resolve') =>
  act(async () => calls[call]![how]());

beforeEach(async () => {
  calls.length = 0;
  setWheel.mockClear();
  root = createRoot(document.createElement('div'));
  await render();
});

afterEach(() => act(() => root.unmount()));

test('two quick presses of Spin send one call', async () => {
  await press(spin, spin);
  expect(commands.busy).toEqual([wheelButtonId(spin)]);
  await answer(0);
  expect(setWheel.mock.calls).toEqual([['spin', KEY, undefined]]);
  expect(commands.busy).toEqual([]);

  await press(spin);
  expect(setWheel).toHaveBeenCalledTimes(2);
});

test('different buttons go one after the other', async () => {
  await press(takeOff(0), takeOff(1));
  expect(setWheel.mock.calls).toEqual([['takeOff', KEY, 0]]);
  expect(commands.busy).toEqual([wheelButtonId(takeOff(0)), wheelButtonId(takeOff(1))]);
  await answer(0);
  expect(setWheel.mock.calls[1]).toEqual(['takeOff', KEY, 1]);
});

test('the same button for another slide is another button', async () => {
  const other: WheelRequest = { command: 'spin', key: 'bbbb' };
  await press(spin, other);
  expect(commands.busy).toEqual([wheelButtonId(spin), wheelButtonId(other)]);
  await answer(0);
  expect(setWheel.mock.calls).toEqual([
    ['spin', KEY, undefined],
    ['spin', 'bbbb', undefined],
  ]);
});

test('the Take off button and the tick of the same entry wait apart', async () => {
  const button: WheelRequest = { command: 'takeOff', key: KEY };
  await press(button, takeOff(0));
  expect(commands.busy).toHaveLength(2);
  expect(wheelButtonId(button)).not.toBe(wheelButtonId(takeOff(0)));
});

test('after a failure the message stays until a call works', async () => {
  expect(commands.errorFor(viewOf(KEY))).toBe('');
  await press(spin);
  await answer(0, 'reject');
  expect(commands.errorFor(viewOf(KEY))).toBe(WHEEL_FAILED);
  expect(commands.errorFor(viewOf('bbbb'))).toBe('');

  await press(spin);
  expect(commands.errorFor(viewOf(KEY))).toBe(WHEEL_FAILED);
  await answer(1);
  expect(commands.errorFor(viewOf(KEY))).toBe('');
});

test('a failure drops the presses waiting behind it', async () => {
  await press(takeOff(0), takeOff(1));
  await answer(0, 'reject');
  expect(setWheel).toHaveBeenCalledTimes(1);
  expect(commands.busy).toEqual([]);
});

test('sends nothing while not connected', async () => {
  await render(false);
  await press(spin);
  expect(setWheel).not.toHaveBeenCalled();
  expect(commands.busy).toEqual([]);
});
