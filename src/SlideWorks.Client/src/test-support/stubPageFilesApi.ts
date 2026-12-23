import type { Page } from 'playwright/test';
import type { PageFileView } from '../playbooks/pages/types';

// How one upload is answered. Unless a spec says otherwise it succeeds, with the id pf_Upload1, pf_Upload2, …
export type UploadAnswer =
  | 'stored'
  | 'network-down'
  | { status: number; json?: unknown }
  // Stored once the promise resolves.
  | { held: Promise<void> };

export type PageFilesStub = {
  // Answered in order; past the end, 'stored'.
  uploads?: UploadAnswer[];
  // A file's bytes by id; an id that isn't here is 404, as for a file that was taken away.
  contents?: Record<string, string>;
};

// Answers the page file routes at the network boundary. The returned list fills with the names uploaded.
export async function stubPageFilesApi(page: Page, stub: PageFilesStub = {}): Promise<string[]> {
  const uploaded: string[] = [];
  await page.route(/\/api\/page-files(\/|\?|$)/, async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (request.method() !== 'POST') {
      const id = url.pathname.split('/')[3];
      const content = stub.contents?.[id];
      return content === undefined
        ? route.fulfill({ status: 404, json: { error: 'File not found' } })
        : route.fulfill({ body: content, contentType: 'text/plain; charset=utf-8' });
    }
    const name = url.searchParams.get('name') ?? '';
    uploaded.push(name);
    const nth = uploaded.length;
    const answer = stub.uploads?.[nth - 1] ?? 'stored';
    if (answer === 'network-down') return route.abort('connectionrefused');
    if (typeof answer === 'object' && 'status' in answer) {
      return route.fulfill({ status: answer.status, json: answer.json });
    }
    if (typeof answer === 'object') await answer.held;
    const file: PageFileView = {
      id: `pf_Upload${nth}`,
      name,
      bytes: request.postDataBuffer()?.length ?? 0,
      isText: !name.endsWith('.xlsx'),
      sha256: '0'.repeat(64),
      changed: 'just now, Sam Rivera via the web',
    };
    return route.fulfill({ status: 201, json: file });
  });
  return uploaded;
}
