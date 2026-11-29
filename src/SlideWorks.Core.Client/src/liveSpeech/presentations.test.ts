import { describe, expect, it } from 'vitest';
import presentationsJson from '../../../contracts/screens/presentations.json';
import { configureTestPlatform, stubFetch } from '../test-support/testPlatform';
import { getLivePresentations } from './presentations';

describe('getLivePresentations', () => {
  it('reads GET /api/presentations and returns the view', async () => {
    configureTestPlatform({ apiOrigin: () => 'https://mine.example' });
    const fetchMock = stubFetch(200, presentationsJson);

    const view = await getLivePresentations();

    expect(fetchMock).toHaveBeenLastCalledWith(
      'https://mine.example/api/presentations',
      expect.objectContaining({ method: 'GET' }),
    );
    expect(view).toEqual(presentationsJson);
  });
});
