import { afterEach, describe, expect, it, vi } from 'vitest';
import { playbookEditor } from '../../test-support/fixtures/playbooks';
import type { PlaybookWrite } from '../types';
import { runSave } from './usePlaybookSave';

afterEach(() => vi.unstubAllGlobals());

const write: PlaybookWrite = {
  name: 'Sprint review',
  shortName: 'sprint-review',
  purpose: 'A deck',
  template: null,
  prompt: 'Do it.',
  inputs: [],
};

// Answers each request in turn with [status, body]; returns what was sent.
function answers(...list: [number, unknown?][]) {
  const mock = vi.fn();
  for (const [status, body] of list) {
    mock.mockResolvedValueOnce(
      new Response(body === undefined ? null : JSON.stringify(body), { status }),
    );
  }
  vi.stubGlobal('fetch', mock);
  return () =>
    (mock.mock.calls as [string, RequestInit][]).map(([url, init]) => ({
      method: init.method ?? 'GET',
      path: new URL(url, 'http://x').pathname,
      body:
        typeof init.body === 'string'
          ? (JSON.parse(init.body) as Record<string, unknown>)
          : undefined,
    }));
}

describe('runSave', () => {
  it('POSTs a new playbook without a revision', async () => {
    const sent = answers([201, playbookEditor]);
    const outcome = await runSave(null, 0, write);
    expect(outcome).toEqual({ kind: 'saved', view: playbookEditor });
    expect(sent()).toEqual([{ method: 'POST', path: '/api/playbooks', body: write }]);
  });

  it('PUTs with the revision the form loaded', async () => {
    const sent = answers([200, playbookEditor]);
    await runSave('pbk_1', 7, write);
    expect(sent()).toEqual([
      { method: 'PUT', path: '/api/playbooks/pbk_1', body: { ...write, revision: 7 } },
    ]);
  });

  it('re-reads the playbook on 409 and hands it back as the conflict', async () => {
    const fresh = { ...playbookEditor, revision: 8 };
    const sent = answers([409, { error: 'revision_stale', message: 'stale' }], [200, fresh]);
    const outcome = await runSave('pbk_1', 7, write);
    expect(outcome).toEqual({ kind: 'conflict', fresh });
    expect(sent().map((call) => call.method)).toEqual(['PUT', 'GET']);
  });

  it('hands over a 400 with its field', async () => {
    answers([400, { error: 'short_name_taken', field: 'shortName', message: 'Taken.' }]);
    const outcome = await runSave('pbk_1', 7, write);
    expect(outcome).toEqual({
      kind: 'failed',
      failure: { status: 400, error: 'short_name_taken', field: 'shortName', message: 'Taken.' },
    });
  });
});
