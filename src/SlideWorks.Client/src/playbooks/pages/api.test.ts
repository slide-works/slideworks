import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../../api/client';
import { pageEditor, pageVisibility } from '../../test-support/fixtures/pages';
import { itemSharing } from '../../test-support/fixtures/screens';
import { stubFetch } from '../../test-support/stubFetch';
import {
  createPage,
  deletePage,
  duplicatePage,
  getPage,
  getSharing,
  listPages,
  pageFailure,
  putSharing,
  savePage,
  setPageVisibility,
} from './api';
import type { PageWrite } from './types';

afterEach(() => vi.unstubAllGlobals());

const write: PageWrite = {
  name: 'ShipLean sprint data',
  shortName: 'shiplean-sprint-data',
  purpose: 'How to read a sprint',
  text: 'Use the ShipLean MCP.',
};

// The one request the last call made: its method, its path with query, and the body it sent.
function sent(fetchMock: ReturnType<typeof stubFetch>) {
  expect(fetchMock).toHaveBeenCalledTimes(1);
  const [url, init] = fetchMock.mock.calls[0] as [RequestInfo | URL, RequestInit];
  const parsed = new URL(String(url), 'http://localhost');
  return {
    method: init.method ?? 'GET',
    path: parsed.pathname,
    query: Object.fromEntries(parsed.searchParams),
    body: typeof init.body === 'string' ? (JSON.parse(init.body) as unknown) : undefined,
  };
}

describe('pages api', () => {
  it('listPages sends scope, q and cursor', async () => {
    const fetchMock = stubFetch(200, { pages: [], nextCursor: null });
    await expect(listPages({ scope: 'public', q: 'sprint data', cursor: 'abc=' })).resolves.toEqual(
      {
        pages: [],
        nextCursor: null,
      },
    );
    expect(sent(fetchMock)).toMatchObject({
      method: 'GET',
      path: '/api/pages',
      query: { scope: 'public', q: 'sprint data', cursor: 'abc=' },
    });
  });

  it('listPages sends nothing it was not given', async () => {
    const fetchMock = stubFetch(200, { pages: [], nextCursor: null });
    await listPages();
    expect(sent(fetchMock)).toMatchObject({ path: '/api/pages', query: {} });
  });

  it('creates with POST /api/pages and the write as the body', async () => {
    const fetchMock = stubFetch(201, pageEditor);
    await createPage(write);
    expect(sent(fetchMock)).toMatchObject({ method: 'POST', path: '/api/pages', body: write });
  });

  it('gets with GET /api/pages/{id}', async () => {
    const fetchMock = stubFetch(200, pageEditor);
    await expect(getPage(pageEditor.id)).resolves.toEqual(pageEditor);
    expect(sent(fetchMock)).toMatchObject({ method: 'GET', path: `/api/pages/${pageEditor.id}` });
  });

  it('saves with PUT and the revision in the body', async () => {
    const fetchMock = stubFetch(200, pageEditor);
    await savePage(pageEditor.id, { ...write, revision: 4 });
    expect(sent(fetchMock)).toMatchObject({
      method: 'PUT',
      path: `/api/pages/${pageEditor.id}`,
      body: { ...write, revision: 4 },
    });
  });

  it('sets visibility with PUT /visibility', async () => {
    const fetchMock = stubFetch(200, pageVisibility);
    await expect(
      setPageVisibility(pageEditor.id, { visibility: 'private', confirm: true }),
    ).resolves.toEqual(pageVisibility);
    expect(sent(fetchMock)).toMatchObject({
      method: 'PUT',
      path: `/api/pages/${pageEditor.id}/visibility`,
      body: { visibility: 'private', confirm: true },
    });
  });

  it('reads the sharing with GET /api/pages/{id}/sharing', async () => {
    const fetchMock = stubFetch(200, itemSharing);
    await expect(getSharing(pageEditor.id)).resolves.toEqual(itemSharing);
    expect(sent(fetchMock)).toMatchObject({
      method: 'GET',
      path: `/api/pages/${pageEditor.id}/sharing`,
    });
  });

  it('writes the sharing with PUT /api/pages/{id}/sharing and the update as the body', async () => {
    const answer = {
      applied: true,
      othersLosing: 0,
      playbooksMadePrivate: [],
      sharing: itemSharing,
    };
    const update = { level: 'named' as const, people: [], teams: [], confirm: true };
    const fetchMock = stubFetch(200, answer);
    await expect(putSharing(pageEditor.id, update)).resolves.toEqual(answer);
    expect(sent(fetchMock)).toMatchObject({
      method: 'PUT',
      path: `/api/pages/${pageEditor.id}/sharing`,
      body: update,
    });
  });

  it('deletes with DELETE and duplicates with POST /duplicate', async () => {
    let fetchMock = stubFetch(204);
    await deletePage(pageEditor.id);
    expect(sent(fetchMock)).toMatchObject({
      method: 'DELETE',
      path: `/api/pages/${pageEditor.id}`,
    });

    fetchMock = stubFetch(201, pageEditor);
    await duplicatePage(pageEditor.id);
    expect(sent(fetchMock)).toMatchObject({
      method: 'POST',
      path: `/api/pages/${pageEditor.id}/duplicate`,
    });
  });
});

describe('pageFailure', () => {
  it("pageFailure keeps the server's field and message", async () => {
    stubFetch(400, {
      error: 'short_name_invalid',
      field: 'shortName',
      message: 'Short names use lowercase letters, digits and hyphens, 2 to 40 characters.',
    });
    const thrown = await createPage(write).catch((e: unknown) => e);
    expect(pageFailure(thrown)).toEqual({
      status: 400,
      error: 'short_name_invalid',
      field: 'shortName',
      message: 'Short names use lowercase letters, digits and hyphens, 2 to 40 characters.',
    });
  });

  it('gives a fixed sentence when the server sent none, and says so when the call never answered', () => {
    expect(pageFailure(new ApiError('Request failed (500)', 500))).toEqual({
      status: 500,
      error: null,
      field: null,
      message: "That didn't work. Try again.",
    });
    expect(pageFailure(new TypeError('Failed to fetch'))).toEqual({
      status: 0,
      error: null,
      field: null,
      message: "Can't reach SlideWorks.",
    });
  });
});
