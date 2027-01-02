import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ApiError } from '../../../api/client';
import { talk, talkList } from '../../../test-support/fixtures/talkResults';
import { RESULTS_TEST_IDS as IDS } from '../testIds';
import type { TalkList, TalkView } from '../types';
import { useCompare, type Comparison } from './useCompare';

const api = vi.hoisted(() => ({ get: vi.fn() }));
vi.mock('../../../api/client', async (original) => ({
  ...(await original<typeof import('../../../api/client')>()),
  api,
}));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const [newest, older] = talkList.talks;
const third = { ...older, id: 'third', startedOn: '2026-12-03 09:00 UTC+07' };
const list: TalkList = { ...talkList, talks: [newest, older, third] };
const olderTalk: TalkView = { ...talk, id: older.id, startedOn: older.startedOn };
const [question] = talk.questions;
const legend = () => container.querySelector(`[data-testid="${IDS.compareLegend}"]`);
const resting = () => new ApiError('Failed', 500, { detail: 'The results are resting.' });

let seen: Comparison;

function Probe({ compare }: { compare: string | null }) {
  const comparison = useCompare('d1', list, newest.id, compare);
  // eslint-disable-next-line react-hooks/globals
  seen = comparison;
  return (
    <>
      {comparison.legend}
      {comparison.problem}
    </>
  );
}

let container: HTMLDivElement;
let root: ReturnType<typeof createRoot>;
const show = (compare: string | null) => act(async () => root.render(<Probe compare={compare} />));

beforeEach(() => {
  api.get.mockReset();
  container = document.createElement('div');
  document.body.append(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(() => root.unmount());
  container.remove();
});

it('useCompare_WhenNothingIsCompared_ShouldAskForNothingAndShowNoLegend', async () => {
  await show(null);

  expect(api.get).not.toHaveBeenCalled();
  expect(container.innerHTML).toBe('');
  expect(seen.of(question)).toEqual({});
});

it('useCompare_WhenATalkIsPicked_ShouldNameBothAndGiveTheOthersNewestRound', async () => {
  api.get.mockResolvedValue(olderTalk);

  await show(older.id);

  expect(api.get).toHaveBeenCalledExactlyOnceWith(`/api/decks/d1/results/${older.id}`);
  expect(container.textContent).toBe(
    `${newest.startedOn}${older.startedOn}The last round of each talk`,
  );
  const round = question.rounds[question.rounds.length - 1];
  expect(seen.of(question)).toEqual({
    other: { answers: round.answers, answered: round.answered, label: older.startedOn },
  });
});

it('useCompare_WhenTheOtherTalkHasNoQuestion_ShouldSayNoneWasAsked', async () => {
  api.get.mockResolvedValue({ ...olderTalk, questions: [] });

  await show(older.id);

  expect(talk.questions.map((each) => seen.of(each))).toEqual(
    talk.questions.map(() => ({ note: `Not asked on ${older.startedOn}` })),
  );
});

it('useCompare_WhenTheOtherTalkFails_ShouldGiveNothingAndSayWhy', async () => {
  api.get.mockRejectedValue(resting());

  await show(older.id);

  expect(container.querySelector('[role="alert"]')?.textContent).toBe('The results are resting.');
  expect(legend()).toBeNull();
  expect(seen.of(question)).toEqual({});

  api.get.mockResolvedValue(olderTalk);
  const button = container.querySelector('button')!;
  button.focus();
  await act(async () => button.click());

  expect(container.querySelector('[role="alert"]')).toBeNull();
  expect(seen.of(question).other?.label).toBe(older.startedOn);
  // The button is gone, and the focus is on the legend.
  expect(document.activeElement).toBe(legend());
  expect(legend()?.getAttribute('role')).toBe('group');
  expect(legend()?.getAttribute('aria-label')).toBe('Which bar is which talk');
});

it('useCompare_WhenTriedAgain_ShouldFocusTheLegendWhileItLoadsAndTheButtonIfItFailsAgain', async () => {
  api.get.mockRejectedValue(resting());
  await show(older.id);
  let refuse!: (error: Error) => void;
  api.get.mockImplementation(() => new Promise((_, reject) => (refuse = reject)));
  const button = container.querySelector('button')!;
  button.focus();

  await act(async () => button.click());

  expect(legend()).not.toBeNull();
  expect(document.activeElement).toBe(legend());

  await act(async () => refuse(resting()));

  expect(legend()).toBeNull();
  expect(document.activeElement).toBe(container.querySelector('button'));
});

it('useCompare_WhenAnotherTalkIsPicked_ShouldDropTheLateAnswer', async () => {
  const answers: ((value: TalkView) => void)[] = [];
  api.get.mockImplementation(() => new Promise((resolve) => answers.push(resolve)));
  await show(older.id);
  await show(third.id);
  expect(seen.of(question)).toEqual({});

  await act(async () => answers[1]({ ...olderTalk, id: third.id, startedOn: third.startedOn }));
  await act(async () => answers[0](olderTalk));

  expect(seen.of(question).other?.label).toBe(third.startedOn);
});

it('useCompare_WhenTheNextTalkIsStillLoading_ShouldGiveNothingOfTheLast', async () => {
  api.get.mockResolvedValue(olderTalk);
  await show(older.id);
  api.get.mockImplementation(() => new Promise<never>(() => undefined));

  await show(third.id);

  expect(seen.of(question)).toEqual({});

  await show(null);
  expect(container.innerHTML).toBe('');
});
