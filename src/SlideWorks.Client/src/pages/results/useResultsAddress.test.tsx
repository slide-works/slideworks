import { act, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { TalkList } from './types';
import { useResultsAddress } from './useResultsAddress';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const talk = (id: string, live = false) => ({ id, startedOn: id, joined: 1, live });
const listOf = (...talks: TalkList['talks']): TalkList => ({
  title: 'Ship smaller',
  talks,
  withoutAnswers: 0,
});
const two = listOf(talk('new'), talk('old'));

let root: Root;
let seen: ReturnType<typeof useResultsAddress>;
let router: ReturnType<typeof createMemoryRouter>;
let changes: string[];
// Reads the list again, where the address is.
let readAgain: (list: TalkList | null) => Promise<void>;

function Probe({ first }: { first: TalkList | null }) {
  const [list, setList] = useState(first);
  const address = useResultsAddress(list);
  // eslint-disable-next-line react-hooks/globals
  seen = address;
  // eslint-disable-next-line react-hooks/globals
  readAgain = (next) => act(async () => setList(next));
  return null;
}

async function show(list: TalkList | null, search = '') {
  router = createMemoryRouter([{ path: '/', element: <Probe first={list} /> }], {
    initialEntries: [`/${search}`],
  });
  router.subscribe((state) => changes.push(state.location.search));
  await act(async () => root.render(<RouterProvider router={router} />));
}

beforeEach(() => {
  changes = [];
  root = createRoot(document.createElement('div'));
});

afterEach(async () => {
  await act(() => root.unmount());
});

describe('useResultsAddress', () => {
  it('useResultsAddress_WhenTheAddressIsUnknown_ShouldGiveTheNewestTalk', async () => {
    await show(two, '?talk=gone&compare=gone');

    expect(seen).toMatchObject({ talk: 'new', compare: null });
    expect(router.state.location.search).toBe('?talk=gone&compare=gone');
    expect(changes).toEqual([]);
  });

  it('useResultsAddress_WhenATalkIsPicked_ShouldClearTheComparison', async () => {
    await show(two, '?talk=new&compare=old');
    expect(seen).toMatchObject({ talk: 'new', compare: 'old' });

    await act(async () => seen.pickTalk('old'));

    expect(seen).toMatchObject({ talk: 'old', compare: null });
    expect(changes).toEqual(['?talk=old']);
  });

  it('gives the picked talk that the address gave the newest for', async () => {
    await show(two, '?talk=x');
    await readAgain(listOf(talk('x'), ...two.talks));
    expect(seen.talk).toBe('new');

    await act(async () => seen.pickTalk('x'));

    expect(seen.talk).toBe('x');
  });

  it('compares with neither the chosen talk nor a running one', async () => {
    await show(listOf(talk('running', true), talk('old')), '?talk=old&compare=old');
    expect(seen.compare).toBeNull();

    await act(async () => seen.pickCompare('running'));

    expect(seen).toMatchObject({ talk: 'old', compare: null });
  });

  it('sets and clears the comparison', async () => {
    await show(two);

    await act(async () => seen.pickCompare('old'));
    expect(seen).toMatchObject({ talk: 'new', compare: 'old' });
    await act(async () => seen.pickCompare(null));

    expect(seen.compare).toBeNull();
    expect(router.state.location.search).toBe('');
  });

  it('keeps the shown talk when the list is read again with a newer one', async () => {
    await show(two);

    await readAgain(listOf(talk('newest'), ...two.talks));

    expect(seen.talk).toBe('new');
  });

  it('brings the last talk and comparison back with the back button', async () => {
    await show(two);
    await act(async () => seen.pickCompare('old'));
    await act(async () => seen.pickTalk('old'));
    await readAgain(listOf(talk('newest'), ...two.talks));

    await act(() => router.navigate(-1));
    expect(seen).toMatchObject({ talk: 'new', compare: 'old' });
    await act(() => router.navigate(-1));

    expect(seen).toMatchObject({ talk: 'new', compare: null });
  });

  it('gives nothing until the list is read', async () => {
    await show(null, '?talk=old');

    expect(seen).toMatchObject({ talk: null, compare: null });
  });
});
