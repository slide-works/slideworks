import { act } from '@testing-library/react-native';
import { fakeHub } from '../test-support/fakeHub';
import { anAudienceState } from '../test-support/builders';
import { createGuestConnection } from './guestConnection';

const deferred = () => {
  let resolve: (value: unknown) => void = () => undefined;
  const promise = new Promise((done) => (resolve = done));
  return { promise, resolve };
};

describe('guestConnection', () => {
  it('guestConnection_WhenTwoInvokesQueued_ShouldRunThemInOrder', async () => {
    const hub = fakeHub();
    const first = deferred();
    hub.respond('SetLanguage', () => first.promise);
    hub.respond('WatchPoll', 'watched');
    const connection = createGuestConnection({
      origin: 'https://talk.example',
      guestId: () => null,
    });

    const one = connection.invoke('SetLanguage', ['th']);
    const two = connection.invoke('WatchPoll', [3]);
    await act(async () => undefined);
    // The second call waits for the first, whatever the hub could do with it.
    expect(hub.invokes.map((invoke) => invoke.method)).toEqual(['SetLanguage']);

    await act(async () => first.resolve('set'));
    expect(await one).toBe('set');
    expect(await two).toBe('watched');
    expect(hub.invokes).toEqual([
      { method: 'SetLanguage', args: ['th'] },
      { method: 'WatchPoll', args: [3] },
    ]);
    expect(hub.builds).toBe(1);
  });

  it('keeps going after a call fails', async () => {
    const hub = fakeHub();
    hub.respond('SetLanguage', () => {
      throw new Error('HubException: no_guest');
    });
    hub.respond('WatchPoll', 'ok');
    const connection = createGuestConnection({
      origin: 'https://talk.example',
      guestId: () => null,
    });

    const failed = connection.invoke('SetLanguage', ['th']);
    const next = connection.invoke('WatchPoll', [1]);
    await expect(failed).rejects.toThrow('no_guest');
    expect(await next).toBe('ok');
  });

  it('builds its hub on the first join, once', async () => {
    const hub = fakeHub();
    hub.respond('JoinAudience', anAudienceState());
    const connection = createGuestConnection({
      origin: 'https://talk.example',
      guestId: () => null,
    });
    expect(hub.builds).toBe(0);
    await connection.join('123456');
    await connection.join('123456');
    expect(hub.builds).toBe(1);
    expect(connection.status).toBe('live');
  });

  const newConnection = () =>
    createGuestConnection({ origin: 'https://talk.example', guestId: () => null });

  it('puts the joined code first in SetLanguage and SetListening', async () => {
    const hub = fakeHub();
    hub.respond('JoinAudience', anAudienceState());
    hub.respond('SetLanguage', anAudienceState());
    hub.respond('SetListening', undefined);
    const connection = newConnection();
    await connection.join('123456');
    await connection.setLanguage('th');
    await connection.setListening(true);
    expect(hub.invokes).toEqual([
      { method: 'JoinAudience', args: ['123456'] },
      { method: 'SetLanguage', args: ['123456', 'th'] },
      { method: 'SetListening', args: ['123456', true] },
    ]);
  });

  it('does not build a hub for a queued call when stopped before it ran', async () => {
    const hub = fakeHub();
    const first = deferred();
    hub.respond('SetLanguage', () => first.promise);
    hub.respond('WatchPoll', 'watched');
    const connection = newConnection();
    const one = connection.invoke('SetLanguage', ['th']);
    const two = connection.invoke('WatchPoll', [3]);
    const twoFailed = expect(two).rejects.toThrow('stopped');
    await act(async () => undefined);

    connection.stop();
    await act(async () => first.resolve('set'));
    expect(await one).toBe('set');
    await twoFailed;
    expect(hub.builds).toBe(1);
    expect(hub.invokes.map((invoke) => invoke.method)).toEqual(['SetLanguage']);
    expect(connection.status).toBe('closed');
  });

  it('stays closed when stopped while the hub is starting', async () => {
    const hub = fakeHub();
    const starting = deferred();
    hub.holdStart(starting.promise);
    hub.respond('JoinAudience', anAudienceState());
    const connection = newConnection();
    const joined = expect(connection.join('123456')).rejects.toThrow('stopped');
    await act(async () => undefined);
    expect(connection.status).toBe('connecting');

    connection.stop();
    await act(async () => starting.resolve(undefined));
    await joined;
    expect(connection.status).toBe('closed');
    expect(hub.invokes).toEqual([]);
  });

  it('sends the latest listening choice last when it changes during a join', async () => {
    const hub = fakeHub();
    const joining = deferred();
    hub.respond('JoinAudience', () => joining.promise);
    hub.respond('SetListening', undefined);
    const connection = newConnection();
    const joined = connection.join('123456');
    await act(async () => undefined);
    void connection.setListening(true);
    void connection.setListening(false);

    await act(async () => joining.resolve(anAudienceState()));
    await joined;
    await act(async () => undefined);
    const listening = hub.invokes.filter((invoke) => invoke.method === 'SetListening');
    expect(listening.at(-1)).toEqual({ method: 'SetListening', args: ['123456', false] });
    expect(hub.invokes.map((invoke) => invoke.method)[0]).toBe('JoinAudience');
  });

  const listeningJoined = async () => {
    const hub = fakeHub();
    hub.respond('JoinAudience', anAudienceState());
    hub.respond('SetLanguage', anAudienceState());
    hub.respond('SetListening', undefined);
    const connection = newConnection();
    await connection.join('123456');
    await connection.setLanguage('th');
    await connection.setListening(true);
    await act(async () => undefined);
    hub.invokes.length = 0;
    return { hub, connection };
  };
  const methods = (hub: ReturnType<typeof fakeHub>) => hub.invokes.map((invoke) => invoke.method);

  it('guestConnection_WhenReconnected_ShouldRejoinThenSetLanguageThenSetListening', async () => {
    const { hub, connection } = await listeningJoined();
    await act(async () => hub.drop());
    expect(connection.status).toBe('reconnecting');
    await act(async () => hub.restore());
    expect(hub.invokes).toEqual([
      { method: 'JoinAudience', args: ['123456'] },
      { method: 'SetLanguage', args: ['123456', 'th'] },
      { method: 'SetListening', args: ['123456', true] },
    ]);
    expect(connection.status).toBe('live');
  });

  it('guestConnection_WhenReconnected_ShouldGoLiveOnlyAfterTheRestore', async () => {
    const { hub, connection } = await listeningJoined();
    const joining = deferred();
    hub.respond('JoinAudience', () => joining.promise);
    await act(async () => hub.drop());
    await act(async () => hub.restore());
    expect(connection.status).toBe('reconnecting');
    await act(async () => joining.resolve(anAudienceState()));
    expect(connection.status).toBe('live');
  });

  it('guestConnection_WhenPageRelaysJoinWhileListening_ShouldSendSetListeningAgain', async () => {
    const { hub, connection } = await listeningJoined();
    await connection.join('123456');
    await act(async () => undefined);
    expect(methods(hub)).toEqual(['JoinAudience', 'SetListening']);
    await connection.setLanguage('ja');
    await act(async () => undefined);
    expect(methods(hub)).toEqual(['JoinAudience', 'SetListening', 'SetLanguage', 'SetListening']);
  });

  it('guestConnection_WhenReconnectedThenPageRejoins_ShouldEndWithSetListening', async () => {
    const { hub, connection } = await listeningJoined();
    await act(async () => hub.drop());
    await act(async () => hub.restore());
    await connection.join('123456');
    await act(async () => undefined);
    expect(methods(hub).at(-1)).toBe('SetListening');
    expect(hub.invokes.at(-1)).toEqual({ method: 'SetListening', args: ['123456', true] });
  });

  it('guestConnection_WhenWebViewSuspended_ShouldKeepDeliveringCaptions', async () => {
    const { hub, connection } = await listeningJoined();
    const heard: unknown[] = [];
    connection.onEvent((event) => heard.push(event));
    // No page is attached: the connection alone delivers, before and after a reconnect.
    await act(async () => hub.emit('audienceEvent', { type: 'caption', text: 'one' }));
    await act(async () => hub.drop());
    await act(async () => hub.restore());
    await act(async () => hub.emit('audienceEvent', { type: 'caption', text: 'two' }));
    expect(heard).toHaveLength(2);
  });

  it('guestConnection_WhenLanguageRelayedMidRestore_ShouldRestoreOldThenSendNew', async () => {
    const { hub, connection } = await listeningJoined();
    const joining = deferred();
    hub.respond('JoinAudience', () => joining.promise);
    await act(async () => hub.drop());
    await act(async () => hub.restore());
    const relayed = connection.setLanguage('ja');
    await act(async () => joining.resolve(anAudienceState()));
    await relayed;
    await act(async () => undefined);
    expect(hub.invokes).toEqual([
      { method: 'JoinAudience', args: ['123456'] },
      { method: 'SetLanguage', args: ['123456', 'th'] },
      { method: 'SetListening', args: ['123456', true] },
      { method: 'SetLanguage', args: ['123456', 'ja'] },
      { method: 'SetListening', args: ['123456', true] },
    ]);
  });

  it('guestConnection_WhenRestoreRefused_ShouldStopRestoringAndGoLive', async () => {
    const { hub, connection } = await listeningJoined();
    hub.respond('JoinAudience', () => {
      throw new Error('HubException: not_joined');
    });
    await act(async () => hub.drop());
    await act(async () => hub.restore());
    expect(methods(hub)).toEqual(['JoinAudience']);
    expect(connection.status).toBe('live');
  });

  it('guestConnection_WhenPageReloadsTwiceAfterReconnect_ShouldRestoreOnce', async () => {
    const { hub, connection } = await listeningJoined();
    await act(async () => hub.drop());
    await act(async () => hub.restore());
    await connection.join('123456');
    await connection.join('123456');
    await act(async () => undefined);
    expect(methods(hub)).toEqual([
      'JoinAudience',
      'SetLanguage',
      'SetListening',
      'JoinAudience',
      'SetListening',
      'JoinAudience',
      'SetListening',
    ]);
  });

  it('guestConnection_WhenClosedDuringRestore_ShouldStayClosed', async () => {
    const { hub, connection } = await listeningJoined();
    const joining = deferred();
    hub.respond('JoinAudience', () => joining.promise);
    await act(async () => hub.drop());
    await act(async () => hub.restore());
    await act(async () => hub.close());
    expect(connection.status).toBe('closed');
    await act(async () => joining.resolve(anAudienceState()));
    expect(connection.status).toBe('closed');
  });

  it('guestConnection_WhenRestoreAnswers_ShouldTellOnRestoredListeners', async () => {
    const { hub, connection } = await listeningJoined();
    const answer = anAudienceState({ seq: 77 });
    hub.respond('JoinAudience', answer);
    const heard: unknown[] = [];
    const events: unknown[] = [];
    connection.onRestored((state) => heard.push(state));
    connection.onEvent((event) => events.push(event));
    await act(async () => hub.drop());
    await act(async () => hub.restore());
    expect(heard).toEqual([answer]);
    expect(events).toEqual([]);
  });

  it('guestConnection_WhenRelayedJoinResolves_ShouldHaveSentSetListeningFirst', async () => {
    const { hub, connection } = await listeningJoined();
    await connection.join('123456');
    expect(methods(hub)).toEqual(['JoinAudience', 'SetListening']);
  });

  it('guestConnection_WhenSetListeningRefusedAfterJoin_ShouldStillResolveTheJoin', async () => {
    const { hub, connection } = await listeningJoined();
    hub.respond('SetListening', () => {
      throw new Error('HubException: not_joined');
    });
    await expect(connection.join('123456')).resolves.toBeDefined();
  });

  it('guestConnection_WhenLanguageFailsInOutage_ShouldRestoreThatLanguage', async () => {
    const { hub, connection } = await listeningJoined();
    hub.respond('SetLanguage', () => {
      throw new Error('Connection lost');
    });
    await act(async () => hub.drop());
    await expect(connection.setLanguage('ja')).rejects.toThrow('Connection lost');
    hub.respond('SetLanguage', anAudienceState());
    hub.invokes.length = 0;
    await act(async () => hub.restore());
    expect(hub.invokes).toEqual([
      { method: 'JoinAudience', args: ['123456'] },
      { method: 'SetLanguage', args: ['123456', 'ja'] },
      { method: 'SetListening', args: ['123456', true] },
    ]);
  });
});
