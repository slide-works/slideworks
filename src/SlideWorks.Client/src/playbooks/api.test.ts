import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../api/client';
import { playbookEditor, playbookSharing } from '../test-support/fixtures/playbooks';
import { stubFetch } from '../test-support/stubFetch';
import {
  createPlaybook,
  deletePlaybook,
  duplicatePlaybook,
  getPlaybook,
  getPlaybookPublic,
  getPlaybookSharing,
  listPlaybooks,
  playbookFailure,
  savePlaybook,
  setPlaybookSharing,
  usePlaybook,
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
    const fetchMock = stubFetch(200, { mine: [], shared: [] });
    await expect(listPlaybooks()).resolves.toEqual({ mine: [], shared: [] });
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

  it('reads sharing with GET and sets it with PUT /api/playbooks/{id}/sharing', async () => {
    let fetchMock = stubFetch(200, playbookSharing);
    await getPlaybookSharing('pbk_7Hq2xVm4Tn8K');
    expect(sent(fetchMock)).toMatchObject({
      method: 'GET',
      path: '/api/playbooks/pbk_7Hq2xVm4Tn8K/sharing',
    });

    fetchMock = stubFetch(200, playbookSharing);
    await setPlaybookSharing('pbk_7Hq2xVm4Tn8K', {
      level: 'named',
      viewers: ['alex@team.example'],
    });
    expect(sent(fetchMock)).toEqual({
      method: 'PUT',
      path: '/api/playbooks/pbk_7Hq2xVm4Tn8K/sharing',
      body: { level: 'named', viewers: ['alex@team.example'] },
    });
  });

  it('reads the link page with GET /api/playbooks/{id}/public', async () => {
    const fetchMock = stubFetch(200, { id: 'pbk_7Hq2xVm4Tn8K' });
    await getPlaybookPublic('pbk_7Hq2xVm4Tn8K');
    expect(sent(fetchMock)).toMatchObject({
      method: 'GET',
      path: '/api/playbooks/pbk_7Hq2xVm4Tn8K/public',
    });
  });

  it('adds to my playbooks with POST /api/playbooks/{id}/use', async () => {
    const fetchMock = stubFetch(204);
    await usePlaybook('pbk_7Hq2xVm4Tn8K');
    expect(sent(fetchMock)).toMatchObject({
      method: 'POST',
      path: '/api/playbooks/pbk_7Hq2xVm4Tn8K/use',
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
    stubFetch(409, { error: 'stale_revision', message: 'Changed while you were editing' });
    const thrown = await savePlaybook('x', { ...write, revision: 1 }).catch((e: unknown) => e);
    expect(playbookFailure(thrown)).toEqual({
      status: 409,
      error: 'stale_revision',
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
