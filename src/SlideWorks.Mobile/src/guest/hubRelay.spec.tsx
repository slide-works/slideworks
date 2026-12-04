import type { AppToGuest, RelayMethod } from '@slideworks/core/liveSpeech/guestBridge';
import {
  GEN_FIRST,
  GEN_RELOADED,
  JOINED_STATE,
  RELAY_CODE,
  RELAY_TRANSCRIPT,
} from '@slideworks/core/test-support/relayTranscript';
import { act } from '@testing-library/react-native';
import { fakeHub } from '../test-support/fakeHub';
import { createGuestConnection } from './guestConnection';
import { createHubRelay, RELAY_CLOSED_MESSAGE } from './hubRelay';

const deferred = () => {
  let resolve: (value: unknown) => void = () => undefined;
  const promise = new Promise((done) => (resolve = done));
  return { promise, resolve };
};
const flush = () => act(async () => undefined);

// A real connection over the fake hub, listening, with the relay on top.
function setup() {
  const hub = fakeHub();
  hub.respond('JoinAudience', JOINED_STATE);
  hub.respond('SetLanguage', JOINED_STATE);
  hub.respond('SetListening', undefined);
  hub.respond('WatchPoll', undefined);
  const connection = createGuestConnection({ origin: 'https://talk.example', guestId: () => null });
  const posted: AppToGuest[] = [];
  const relay = createHubRelay(connection, (message) => posted.push(message));
  return { hub, connection, relay, posted };
}

describe('hubRelay', () => {
  it('hubRelay_WhenTranscriptReplayed_ShouldMatchEveryStep', async () => {
    const { hub, connection, relay, posted } = setup();
    // The late result of the old gen is held at the hub until the reload has happened.
    const late = deferred();
    hub.respond('SetLanguage', (_code: unknown, language: unknown) =>
      language === 'ja' ? late.promise : JOINED_STATE,
    );
    // The pending invoke on the new gen never answers: the connection closes first.
    hub.respond('WatchPoll', () => new Promise(() => undefined));
    connection.setListening(true).catch(() => undefined);

    for (const step of RELAY_TRANSCRIPT) {
      if (step.from === 'page') {
        relay.handle(step.message as Parameters<typeof relay.handle>[0]);
        await flush();
      } else if (step.from === 'app' && step.message.type === 'hub.event') {
        hub.emit('audienceEvent', step.message.args[0]);
      } else if (step.from === 'app' && step.message.type === 'hub.reconnecting') hub.drop();
      else if (step.from === 'app' && step.message.type === 'hub.reconnected') hub.restore();
      else if (step.from === 'app' && step.message.type === 'hub.closed' && step.message.message)
        connection.stop();
      else if (step.from === 'dropped') late.resolve(JOINED_STATE);
      await flush();
    }

    const expectedApp = RELAY_TRANSCRIPT.flatMap((step) =>
      step.from === 'app' ? [step.message] : [],
    );
    expect(posted).toEqual(expectedApp);

    const expectedHub = RELAY_TRANSCRIPT.flatMap((step) =>
      step.from === 'hub' ? [step.call] : [],
    );
    // The invoke the page made on the new gen reached the hub last and is still pending there.
    expect(hub.invokes).toEqual([...expectedHub, { method: 'WatchPoll', args: [RELAY_CODE] }]);
    relay.dispose();
  });

  it('hubRelay_WhenPageInvokesUnknownMethod_ShouldAnswerRelayRefused', async () => {
    const { hub, relay, posted } = setup();
    relay.handle({ type: 'hub.start', gen: 7, id: 1 });
    relay.handle({
      type: 'hub.invoke',
      gen: 7,
      id: 4,
      method: 'SendCaption' as RelayMethod,
      args: ['hello'],
    });
    await flush();
    expect(posted.at(-1)).toEqual({
      type: 'hub.result',
      gen: 7,
      id: 4,
      ok: false,
      message: 'relay_refused',
    });
    expect(hub.invokes).toEqual([]);
  });

  it('hubRelay_WhenNativeConnectionCloses_ShouldTellThePageClosed', async () => {
    const { relay, connection, posted } = setup();
    relay.handle({ type: 'hub.start', gen: 7, id: 1 });
    connection.stop();
    expect(posted).toEqual([
      { type: 'hub.started', gen: 7, id: 1 },
      { type: 'hub.closed', gen: 7, message: RELAY_CLOSED_MESSAGE },
    ]);
  });

  it('hubRelay_WhenResultForOldGen_ShouldDropIt', async () => {
    const { hub, relay, posted } = setup();
    const answer = deferred();
    hub.respond('JoinAudience', () => answer.promise);
    relay.handle({ type: 'hub.start', gen: GEN_FIRST, id: 1 });
    relay.handle({
      type: 'hub.invoke',
      gen: GEN_FIRST,
      id: 2,
      method: 'JoinAudience',
      args: [RELAY_CODE],
    });
    await flush();
    relay.handle({ type: 'hub.start', gen: GEN_RELOADED, id: 1 });
    await act(async () => answer.resolve(JOINED_STATE));
    expect(posted.filter((message) => message.type === 'hub.result')).toEqual([]);
  });

  it('hubRelay_WhenPageStops_ShouldKeepTheNativeConnection', async () => {
    const { hub, relay, connection, posted } = setup();
    relay.handle({ type: 'hub.start', gen: 7, id: 1 });
    relay.handle({ type: 'hub.invoke', gen: 7, id: 2, method: 'JoinAudience', args: [RELAY_CODE] });
    await flush();
    relay.handle({ type: 'hub.stop', gen: 7 });
    expect(posted.at(-1)).toEqual({ type: 'hub.closed', gen: 7, message: null });
    expect(connection.status).toBe('live');
    expect(hub.state).toBe('Connected');
    // Events after the stop have no page to go to.
    const count = posted.length;
    hub.emit('audienceEvent', JOINED_STATE);
    expect(posted).toHaveLength(count);
  });

  it('hubRelay_WhenSendRelayed_ShouldSendWithoutAnswer', async () => {
    const { hub, relay, posted } = setup();
    relay.handle({ type: 'hub.start', gen: 7, id: 1 });
    relay.handle({ type: 'hub.send', gen: 7, method: 'WatchPoll', args: [RELAY_CODE] });
    await flush();
    expect(hub.invokes).toEqual([{ method: 'WatchPoll', args: [RELAY_CODE] }]);
    expect(posted).toEqual([{ type: 'hub.started', gen: 7, id: 1 }]);
  });
});
