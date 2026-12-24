import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../api/client';
import {
  playbookEditor,
  playbookJoined,
  playbookVisibility,
} from '../test-support/fixtures/playbooks';
import { itemSharing } from '../test-support/fixtures/screens';
import { stubFetch } from '../test-support/stubFetch';
import {
  createPlaybook,
  deletePlaybook,
  dismissPlaybookNotice,
  duplicatePlaybook,
  getJoinedPrompt,
  getPlaybook,
  getSharing,
  listPlaybooks,
  playbookFailure,
  putSharing,
  savePlaybook,
  setPlaybookVisibility,
} from './api';
import type { PlaybookWrite } from './types';

afterEach(() => vi.unstubAllGlobals());

const write: PlaybookWrite = {
  name: 'Sprint review',
  shortName: 'sprint-review',
  purpose: 'The end-of-sprint deck',
  template: null,
  prompt: 'Read the sprint.',
  inputs: [{ name: 'sprint', description: 'The sprint', required: true, example: 'Sprint 10' }],
};

// The one request the last call made: its method, its path and the body it sent.
function sent(fetchMock: ReturnType<typeof stubFetch>) {
  expect(fetchMock).toHaveBeenCalledTimes(1);
  const [url, init] = fetchMock.mock.calls[0] as [RequestInfo | URL, RequestInit];
  return {
    method: init.method ?? 'GET',
    path: new URL(String(url), 'http://localhost').pathname,
    body: typeof init.body === 'string' ? (JSON.parse(init.body) as unknown) : undefined,
  };
}

describe('playbooks api', () => {
  it('lists with GET /api/playbooks', async () => {
    const fetchMock = stubFetch(200, { mine: [], public: [], notice: null });
    await expect(listPlaybooks()).resolves.toEqual({ mine: [], public: [], notice: null });
    expect(sent(fetchMock)).toMatchObject({ method: 'GET', path: '/api/playbooks' });
  });

  it('creates with POST /api/playbooks and the write as the body', async () => {
    const fetchMock = stubFetch(201, playbookEditor);
    await createPlaybook(write);
    expect(sent(fetchMock)).toEqual({ method: 'POST', path: '/api/playbooks', body: write });
  });

  it('gets with GET /api/playbooks/{id}', async () => {
    const fetchMock = stubFetch(200, playbookEditor);
    await expect(getPlaybook('pbk_7Hq2xVm4Tn8K')).resolves.toEqual(playbookEditor);
    expect(sent(fetchMock)).toMatchObject({
      method: 'GET',
      path: '/api/playbooks/pbk_7Hq2xVm4Tn8K',
    });
  });

  it('saves with PUT /api/playbooks/{id}, the write and the revision it read', async () => {
    const fetchMock = stubFetch(200, playbookEditor);
    await savePlaybook('pbk_7Hq2xVm4Tn8K', { ...write, revision: 7 });
    expect(sent(fetchMock)).toEqual({
      method: 'PUT',
      path: '/api/playbooks/pbk_7Hq2xVm4Tn8K',
      body: { ...write, revision: 7 },
    });
  });

  it('reads the sharing with GET /api/playbooks/{id}/sharing', async () => {
    const fetchMock = stubFetch(200, itemSharing);
    await expect(getSharing('pbk_7Hq2xVm4Tn8K')).resolves.toEqual(itemSharing);
    expect(sent(fetchMock)).toMatchObject({
      method: 'GET',
      path: '/api/playbooks/pbk_7Hq2xVm4Tn8K/sharing',
    });
  });

  it('writes the sharing with PUT /api/playbooks/{id}/sharing and the update as the body', async () => {
    const answer = {
      applied: true,
      othersLosing: 0,
      playbooksMadePrivate: [],
      sharing: itemSharing,
    };
    const update = { level: 'public' as const, everyone: 'write' as const, people: [] };
    const fetchMock = stubFetch(200, answer);
    await expect(putSharing('pbk_7Hq2xVm4Tn8K', update)).resolves.toEqual(answer);
    expect(sent(fetchMock)).toEqual({
      method: 'PUT',
      path: '/api/playbooks/pbk_7Hq2xVm4Tn8K/sharing',
      body: update,
    });
  });

  it('deletes with DELETE /api/playbooks/{id}', async () => {
    const fetchMock = stubFetch(204);
    await deletePlaybook('pbk_7Hq2xVm4Tn8K');
    expect(sent(fetchMock)).toMatchObject({
      method: 'DELETE',
      path: '/api/playbooks/pbk_7Hq2xVm4Tn8K',
    });
  });

  it('duplicates with POST /api/playbooks/{id}/duplicate', async () => {
    const fetchMock = stubFetch(201, playbookEditor);
    await duplicatePlaybook('pbk_7Hq2xVm4Tn8K');
    expect(sent(fetchMock)).toMatchObject({
      method: 'POST',
      path: '/api/playbooks/pbk_7Hq2xVm4Tn8K/duplicate',
    });
  });

  it('creates and saves with the parts and makePagesPublic in the body', async () => {
    const parts = [
      { kind: 'page' as const, pageId: 'pg_K3m9QaV2xR8t' },
      { kind: 'prompt' as const },
    ];
    const created = stubFetch(201, playbookEditor);
    await createPlaybook({ ...write, parts, makePagesPublic: true });
    expect(sent(created).body).toEqual({ ...write, parts, makePagesPublic: true });
    const fetchMock = stubFetch(200, playbookEditor);
    await savePlaybook('pbk_7Hq2xVm4Tn8K', { ...write, parts, revision: 7 });
    expect(sent(fetchMock).body).toEqual({ ...write, parts, revision: 7 });
  });

  it('sets visibility with PUT /api/playbooks/{id}/visibility', async () => {
    const fetchMock = stubFetch(200, playbookVisibility);
    await expect(setPlaybookVisibility('pbk_7Hq2xVm4Tn8K', 'public', true)).resolves.toEqual(
      playbookVisibility,
    );
    expect(sent(fetchMock)).toEqual({
      method: 'PUT',
      path: '/api/playbooks/pbk_7Hq2xVm4Tn8K/visibility',
      body: { visibility: 'public', makePagesPublic: true },
    });
    const again = stubFetch(200, playbookVisibility);
    await setPlaybookVisibility('pbk_7Hq2xVm4Tn8K', 'private');
    expect(sent(again).body).toEqual({ visibility: 'private', makePagesPublic: false });
  });

  it('reads what the agent reads with GET /api/playbooks/{id}/joined', async () => {
    const fetchMock = stubFetch(200, playbookJoined);
    await expect(getJoinedPrompt('pbk_7Hq2xVm4Tn8K')).resolves.toEqual(playbookJoined);
    expect(sent(fetchMock)).toMatchObject({
      method: 'GET',
      path: '/api/playbooks/pbk_7Hq2xVm4Tn8K/joined',
    });
  });

  it('dismisses the notice with POST /api/playbooks/notice/dismiss', async () => {
    const fetchMock = stubFetch(204);
    await dismissPlaybookNotice();
    expect(sent(fetchMock)).toMatchObject({
      method: 'POST',
      path: '/api/playbooks/notice/dismiss',
    });
  });

  it('encodes the id in the path', async () => {
    const fetchMock = stubFetch(200, playbookEditor);
    await getPlaybook('a/b');
    expect(sent(fetchMock).path).toBe('/api/playbooks/a%2Fb');
  });
});

describe('playbookFailure', () => {
  it("hands over a refusal's status, code and sentence", async () => {
    stubFetch(409, { error: 'revision_stale', message: 'Changed while you were editing' });
    const thrown = await savePlaybook('x', { ...write, revision: 1 }).catch((e: unknown) => e);
    expect(playbookFailure(thrown)).toEqual({
      status: 409,
      error: 'revision_stale',
      field: null,
      message: 'Changed while you were editing',
    });
  });

  it('gives a fixed sentence when the server sent none, and says so when the call never answered', () => {
    expect(playbookFailure(new ApiError('Request failed (500)', 500))).toEqual({
      status: 500,
      error: null,
      field: null,
      message: "That didn't work. Try again.",
    });
    expect(playbookFailure(new TypeError('Failed to fetch'))).toEqual({
      status: 0,
      error: null,
      field: null,
      message: "Can't reach SlideWorks.",
    });
  });
});
