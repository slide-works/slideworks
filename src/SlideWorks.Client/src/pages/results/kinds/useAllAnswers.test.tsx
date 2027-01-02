import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ApiError } from '../../../api/client';
import type { AnswerPage } from '../types';
import { useAllAnswers } from './useAllAnswers';

const api = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock('../../../api/client', async (original) => ({
  ...(await original<typeof import('../../../api/client')>()),
  api,
}));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const url = (round: string, after: number) =>
  `/api/decks/d1/results/rounds/${round}/answers?after=${after}`;

const page = (numbers: number[], next: number | null): AnswerPage => ({
  answers: numbers.map((number) => ({ number, text: `Answer ${number}` })),
  total: numbers.length,
  next,
});

// A request that is answered when the test says so.
function held() {
  let answer!: (value: AnswerPage) => void;
  api.get.mockImplementationOnce(() => new Promise<AnswerPage>((resolve) => (answer = resolve)));
  return (value: AnswerPage) => act(async () => answer(value));
}

const answerWith = (value: AnswerPage) =>
  api.get.mockImplementationOnce(() => Promise.resolve(value));
const failWith = (error: Error) => api.get.mockImplementationOnce(() => Promise.reject(error));

let seen: ReturnType<typeof useAllAnswers>;
let root: Root;

function Probe({ round, readAt }: { round: string; readAt: number }) {
  const result = useAllAnswers('d1', round, readAt);
  // eslint-disable-next-line react-hooks/globals
  seen = result;
  return null;
}

const draw = (round = 'r1', readAt = 1) =>
  act(async () => root.render(<Probe round={round} readAt={readAt} />));
const numbers = () => seen.answers?.map((answer) => answer.number) ?? null;

beforeEach(() => {
  api.get.mockReset();
  root = createRoot(document.createElement('div'));
});
afterEach(() => act(() => root.unmount()));

it('asks for nothing until it is shown, then reads a page at a time', async () => {
  await draw();
  expect(api.get).not.toHaveBeenCalled();

  answerWith(page([1, 2], 2));
  await act(async () => seen.show());
  expect(api.get).toHaveBeenLastCalledWith(url('r1', 0));
  expect(seen).toMatchObject({ open: true, hasMore: true, reading: false });

  answerWith(page([4], null));
  await act(async () => seen.more());
  expect(api.get).toHaveBeenLastCalledWith(url('r1', 2));
  expect(numbers()).toEqual([1, 2, 4]);
  expect(seen.hasMore).toBe(false);
  expect(api.get).toHaveBeenCalledTimes(2);

  await act(async () => seen.close());
  expect(seen).toMatchObject({ open: false, answers: null });
});

it('useAllAnswers_WhenTheRoundChanges_ShouldDropALatePage', async () => {
  await draw('r1');
  const late = held();
  await act(async () => seen.show());
  expect(api.get).toHaveBeenLastCalledWith(url('r1', 0));

  await draw('r2');
  expect(seen).toMatchObject({ open: false, answers: null });
  const second = held();
  await act(async () => seen.show());
  await late(page([1], null));
  expect(numbers()).toBeNull();

  await second(page([7], null));
  expect(numbers()).toEqual([7]);
});

it('useAllAnswers_WhenAnAnswerIsHiddenMeanwhile_ShouldDropIt', async () => {
  await draw();
  answerWith(page([1, 2], 2));
  await act(async () => seen.show());
  const late = held();
  await act(async () => seen.more());

  // Answer 2 and the page on its way are from before the refresh.
  const first = held();
  const second = held();
  await draw('r1', 2);
  expect(api.get).toHaveBeenLastCalledWith(url('r1', 0));
  await late(page([3], null));
  expect(numbers()).toEqual([1, 2]);

  await first(page([1], 1));
  // Replaced in one go, when it has been read as far as it was open.
  expect(numbers()).toEqual([1, 2]);
  expect(api.get).toHaveBeenLastCalledWith(url('r1', 1));
  await second(page([3], null));
  expect(numbers()).toEqual([1, 3]);
  expect(seen.open).toBe(true);

  // With nothing on its way, the next refresh reads it again too.
  answerWith(page([3], null));
  await draw('r1', 3);
  expect(numbers()).toEqual([3]);
  expect(seen.open).toBe(true);
});

it('keeps the answers when a page fails, and asks for the same one again', async () => {
  await draw();
  answerWith(page([1], 1));
  await act(async () => seen.show());
  failWith(new TypeError('offline'));
  await act(async () => seen.more());
  expect(numbers()).toEqual([1]);
  expect(seen).toMatchObject({ problem: "Couldn't load the results.", reading: false });

  answerWith(page([2], null));
  await act(async () => seen.retry());
  expect(api.get).toHaveBeenLastCalledWith(url('r1', 1));
  expect(numbers()).toEqual([1, 2]);
  expect(seen.problem).toBeNull();
});

it('takes the answers away when the list is refused', async () => {
  await draw();
  answerWith(page([1], null));
  await act(async () => seen.show());
  failWith(new ApiError('Not yours.', 403));

  await draw('r1', 2);

  expect(seen.answers).toBeNull();
  expect(seen.problem).not.toBeNull();
  expect(api.get).toHaveBeenCalledTimes(2);
});

it('drops the pages read when the list is gone', async () => {
  await draw();
  answerWith(page([1], null));
  await act(async () => seen.show());
  failWith(new ApiError('No such round.', 404));

  await draw('r1', 2);

  expect(seen.answers).toBeNull();
  expect(seen.problem).not.toBeNull();
});

it('is waited for when asked, not on a refresh, and keeps a press made during one', async () => {
  await draw();
  answerWith(page([1], 1));
  await act(async () => seen.show());
  held();
  await draw('r1', 2);
  expect(seen).toMatchObject({ reading: true, waiting: false });

  const first = held();
  const second = held();
  await act(async () => seen.more());
  expect(seen.waiting).toBe(true);
  await first(page([1], 1));
  await second(page([2], null));

  expect(numbers()).toEqual([1, 2]);
  expect(seen).toMatchObject({ reading: false, waiting: false });
});
