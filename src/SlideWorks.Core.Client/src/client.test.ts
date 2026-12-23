import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiError, api } from './client';
import { configureTestPlatform, stubFetch } from './test-support/testPlatform';

afterEach(() => vi.unstubAllGlobals());

const failureOf = (promise: Promise<unknown>) => promise.catch((caught: unknown) => caught);

describe('client', () => {
  it('person 401 session_ended calls onUnauthorized with session_ended', async () => {
    const { onUnauthorized } = configureTestPlatform();
    stubFetch(401, { error: 'session_ended' });

    const error = await failureOf(api.get('/api/decks'));

    expect(error).toBeInstanceOf(ApiError);
    expect((error as ApiError).status).toBe(401);
    expect(onUnauthorized).toHaveBeenCalledExactlyOnceWith('session_ended');
  });

  it('person 401 without body calls onUnauthorized with unauthorized', async () => {
    const { onUnauthorized } = configureTestPlatform();
    stubFetch(401);

    const error = await failureOf(api.post('/api/decks', { title: 'X' }));

    expect((error as ApiError).message).toBe('Request failed (401)');
    expect(onUnauthorized).toHaveBeenCalledExactlyOnceWith('unauthorized');
  });

  it('401 on the password sign-in never calls onUnauthorized', async () => {
    const { onUnauthorized } = configureTestPlatform();
    stubFetch(401, { error: 'sign_in_refused', message: 'No match.' });

    const error = await failureOf(api.post('/api/signin/password', { email: 'a', password: 'b' }));

    expect((error as ApiError).status).toBe(401);
    expect((error as ApiError).detail).toBe('No match.');
    expect(onUnauthorized).not.toHaveBeenCalled();
  });

  it('401 on /api/me never calls onUnauthorized', async () => {
    const { onUnauthorized } = configureTestPlatform();
    stubFetch(401, { error: 'session_ended' });

    const error = await failureOf(api.get('/api/me'));

    expect((error as ApiError).status).toBe(401);
    expect(onUnauthorized).not.toHaveBeenCalled();
  });

  it('guest 401 never calls onUnauthorized', async () => {
    const { onUnauthorized } = configureTestPlatform();
    stubFetch(401, { error: 'session_ended' });

    const error = await failureOf(
      api.get('/api/guest/polls', { as: 'guest', origin: 'https://talk.example' }),
    );

    expect((error as ApiError).status).toBe(401);
    expect(onUnauthorized).not.toHaveBeenCalled();
  });

  it('guest 403 pending_approval does not call onPendingApproval', async () => {
    const { onPendingApproval } = configureTestPlatform();
    stubFetch(403, { error: 'pending_approval' });

    const error = await failureOf(
      api.get('/api/guest/polls', { as: 'guest', origin: 'https://talk.example' }),
    );

    expect((error as ApiError).status).toBe(403);
    expect(onPendingApproval).not.toHaveBeenCalled();
  });

  it('a guest request without an origin throws before fetching', async () => {
    configureTestPlatform();
    const fetchMock = stubFetch(200, {});

    // @ts-expect-error a guest request must name its origin
    await expect(api.get('/api/join/1', { as: 'guest' })).rejects.toThrow(/origin/);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('a person request goes to apiOrigin even when an origin is passed', async () => {
    configureTestPlatform();
    const fetchMock = stubFetch(200, {});

    // @ts-expect-error a person request cannot name an origin
    await api.get('/api/decks', { origin: 'https://evil.example' });

    expect(fetchMock.mock.calls[0][0]).toBe('https://signed-in.example/api/decks');
  });

  it('pending 403 calls onPendingApproval', async () => {
    const { onPendingApproval, onUnauthorized } = configureTestPlatform();
    stubFetch(403, { error: 'pending_approval' });

    const error = await failureOf(api.get('/api/decks'));

    expect((error as ApiError).status).toBe(403);
    expect(onPendingApproval).toHaveBeenCalledOnce();
    expect(onUnauthorized).not.toHaveBeenCalled();
  });

  it('other 403 and a 403 on /api/me do not call onPendingApproval', async () => {
    const { onPendingApproval } = configureTestPlatform();
    stubFetch(403, { error: 'Admins only' });
    await failureOf(api.get('/api/admin/users'));
    stubFetch(403, { error: 'pending_approval' });
    await failureOf(api.get('/api/me'));

    expect(onPendingApproval).not.toHaveBeenCalled();
  });

  it('sends authHeaders to apiOrigin for person requests and guestHeaders to the given origin for guest requests', async () => {
    configureTestPlatform();
    const fetchMock = stubFetch(200, {});

    await api.put('/api/decks/d1', { title: 'X' });
    await api.get('/api/join/123456', { as: 'guest', origin: 'https://talk.example' });

    const [[personUrl, person], [guestUrl, guest]] = fetchMock.mock.calls;
    expect(personUrl).toBe('https://signed-in.example/api/decks/d1');
    expect(person.headers).toEqual({
      'Content-Type': 'application/json',
      Authorization: 'Bearer swd_secret',
    });
    expect(person.credentials).toBe('omit');
    expect(guestUrl).toBe('https://talk.example/api/join/123456');
    expect(guest.headers).toEqual({
      'X-SlideWorks-Client': 'app',
      'X-SlideWorks-Guest': 'id-for-https://talk.example',
    });
    expect(guest.credentials).toBe('omit');
  });

  it("keeps a refusal's code, message, path and errors", async () => {
    configureTestPlatform();
    const errors = [{ path: 'deviceName', code: 'too_long', message: 'At most 80 characters.' }];
    stubFetch(400, {
      error: 'invalid_request',
      message: 'deviceName is too long.',
      path: 'deviceName',
      errors,
    });

    const error = (await failureOf(api.post('/api/x', {}))) as ApiError;

    expect(error.message).toBe('invalid_request');
    expect(error.code).toBe('invalid_request');
    expect(error.detail).toBe('deviceName is too long.');
    expect(error.path).toBe('deviceName');
    expect(error.errors).toEqual(errors);
  });

  it("maps a refusal body's field onto path when it has no path", async () => {
    configureTestPlatform();
    stubFetch(400, { error: 'short_name_taken', field: 'shortName', message: 'Taken.' });

    const error = (await failureOf(api.post('/api/x', {}))) as ApiError;

    expect(error.code).toBe('short_name_taken');
    expect(error.path).toBe('shortName');
  });

  it('keeps path over field when a body has both', async () => {
    configureTestPlatform();
    stubFetch(400, { error: 'x', field: 'shortName', path: 'deviceName' });

    const error = (await failureOf(api.post('/api/x', {}))) as ApiError;

    expect(error.path).toBe('deviceName');
  });

  it('sends a JSON DELETE body with person authentication', async () => {
    configureTestPlatform();
    const fetchMock = stubFetch(204);

    await expect(api.del('/api/decks/d1', { body: { confirmed: true } })).resolves.toBeUndefined();

    expect(fetchMock).toHaveBeenCalledExactlyOnceWith('https://signed-in.example/api/decks/d1', {
      method: 'DELETE',
      credentials: 'omit',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer swd_secret',
      },
      body: '{"confirmed":true}',
    });
  });

  it('keeps bodyless DELETE options routing and guest authentication', async () => {
    configureTestPlatform();
    const fetchMock = stubFetch(204);

    await api.del('/api/guest/session', { as: 'guest', origin: 'https://talk.example' });

    expect(fetchMock).toHaveBeenCalledExactlyOnceWith('https://talk.example/api/guest/session', {
      method: 'DELETE',
      credentials: 'omit',
      headers: {
        'X-SlideWorks-Client': 'app',
        'X-SlideWorks-Guest': 'id-for-https://talk.example',
      },
      body: undefined,
    });
  });

  it('resolves a 204 as undefined', async () => {
    configureTestPlatform();
    stubFetch(204);

    await expect(api.del('/api/decks/d1')).resolves.toBeUndefined();
  });
});
