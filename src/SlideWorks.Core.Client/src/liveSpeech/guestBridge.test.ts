import { describe, expect, it } from 'vitest';
import samples from '../../../contracts/screens/audience-events.json';
import {
  GEN_FIRST,
  GEN_RELOADED,
  RELAY_CODE,
  RELAY_TRANSCRIPT,
} from '../test-support/relayTranscript';
import { parseRelayedEvent } from '../realtime/relayedEvent';
import { bridgeAvailable, parseFromApp, parseFromPage, type ListenState } from './guestBridge';

const wire = (m: unknown) => JSON.stringify(m);

describe('parseFromApp', () => {
  it('parseFromApp_WhenListenStateValid_ShouldReturnIt', () => {
    const state: ListenState = {
      type: 'listenState',
      status: 'pausedHeadphones',
      readingSeq: 7,
      nextSeq: null,
      skipped: 2,
      skippedAt: 1_764_543_210_123,
    };
    expect(parseFromApp(wire(state))).toEqual(state);
    expect(parseFromApp(state)).toEqual(state);
  });

  it('parseFromApp_WhenListenStateInvalid_ShouldReturnNull', () => {
    const ok = {
      type: 'listenState',
      status: 'off',
      readingSeq: null,
      nextSeq: null,
      skipped: 0,
      skippedAt: null,
    };
    expect(parseFromApp(wire({ ...ok, status: 'resumable' }))).toBeNull();
    expect(parseFromApp(wire({ ...ok, skipped: '1' }))).toBeNull();
    expect(parseFromApp(wire({ ...ok, readingSeq: undefined }))).toBeNull();
  });

  it('parseFromApp_WhenHubEventCarriesAnUnknownEvent_ShouldReturnNull', () => {
    const message = {
      type: 'hub.event',
      gen: 1,
      method: 'audienceEvent',
      args: [{ type: 'nope' }],
    };
    expect(parseFromApp(wire(message))).toBeNull();
    expect(parseFromApp(wire({ ...message, args: [samples.caption, samples.caption] }))).toBeNull();
    expect(parseFromApp(wire({ ...message, gen: undefined, args: [samples.caption] }))).toBeNull();
  });

  it('parseFromApp_WhenResultFailsWithoutMessage_ShouldReturnNull', () => {
    expect(parseFromApp(wire({ type: 'hub.result', gen: 1, id: 1, ok: false }))).toBeNull();
    expect(parseFromApp(wire({ type: 'hub.result', gen: 1, id: 1 }))).toBeNull();
  });
});

describe('parseFromPage', () => {
  it('parseFromPage_WhenTypeUnknown_ShouldReturnNull', () => {
    expect(parseFromPage(wire({ type: 'whatever' }))).toBeNull();
    expect(parseFromPage('not json')).toBeNull();
    expect(parseFromPage(null)).toBeNull();
    expect(parseFromPage(wire([1]))).toBeNull();
    expect(parseFromPage(wire({ type: 'listenState', status: 'off' }))).toBeNull();
  });

  it('parseFromPage_WhenGuestLayoutValid_ShouldReturnIt', () => {
    for (const layout of ['two', 'one', 'full']) {
      expect(parseFromPage(wire({ type: 'guestLayout', layout }))).toEqual({
        type: 'guestLayout',
        layout,
      });
    }
  });

  it('parseFromPage_WhenGuestLayoutUnknown_ShouldReturnNull', () => {
    expect(parseFromPage(wire({ type: 'guestLayout', layout: 'both' }))).toBeNull();
    expect(parseFromPage(wire({ type: 'guestLayout' }))).toBeNull();
    expect(parseFromPage(wire({ type: 'guestLayout', layout: 2 }))).toBeNull();
  });

  it('parseFromPage_WhenHubInvokeMethodNotRelayed_ShouldReturnNull', () => {
    const invoke = { type: 'hub.invoke', gen: 5, id: 1, args: [] };
    expect(parseFromPage(wire({ ...invoke, method: 'SendCaption' }))).toBeNull();
    expect(parseFromPage(wire({ ...invoke, method: 'SetListening' }))).toBeNull();
    expect(
      parseFromPage(wire({ type: 'hub.send', gen: 5, method: 'TakeControl', args: [] })),
    ).toBeNull();
    expect(parseFromPage(wire({ ...invoke, method: 'WatchPoll' }))).not.toBeNull();
  });

  it('parseFromPage_WhenHubSend_ShouldKeepGen', () => {
    const send = { type: 'hub.send', gen: 4_000_000_000, method: 'WatchPoll', args: ['482913'] };
    expect(parseFromPage(wire(send))).toEqual(send);
    expect(parseFromPage(wire({ ...send, gen: undefined }))).toBeNull();
    expect(parseFromPage(wire({ ...send, gen: 1.5 }))).toBeNull();
  });

  it('parseFromPage_WhenListenMessages_ShouldReturnThem', () => {
    const ready = { type: 'guestReady', code: '482913', language: null, showsListen: false };
    expect(parseFromPage(wire(ready))).toEqual(ready);
    expect(parseFromPage(wire({ type: 'language', language: 'th', showsListen: true }))).toEqual({
      type: 'language',
      language: 'th',
      showsListen: true,
    });
    expect(parseFromPage(wire({ type: 'listenTapped', extra: 1 }))).toEqual({
      type: 'listenTapped',
    });
    expect(parseFromPage(wire({ type: 'stopTapped' }))).toEqual({ type: 'stopTapped' });
    expect(parseFromPage(wire({ type: 'language', language: 'th' }))).toBeNull();
  });
});

describe('bridgeAvailable', () => {
  it('bridgeAvailable_WhenFlagAndWebViewBothPresent_ShouldBeTrue', () => {
    expect(bridgeAvailable({ slideWorksApp: { bridge: 1 }, ReactNativeWebView: {} })).toBe(true);
    expect(bridgeAvailable({ slideWorksApp: { bridge: 1 } })).toBe(false);
    expect(bridgeAvailable({ ReactNativeWebView: {} })).toBe(false);
  });
});

describe('relayTranscript', () => {
  it('relayTranscript_WhenParsed_ShouldHaveOnlyValidMessages', () => {
    for (const step of RELAY_TRANSCRIPT) {
      if (step.from === 'page')
        expect(parseFromPage(wire(step.message)), step.note).toEqual(step.message);
      if (step.from === 'app' || step.from === 'dropped')
        expect(parseFromApp(wire(step.message)), step.note).toEqual(step.message);
    }
  });

  it('relayTranscript_WhenRead_ShouldCarryGenOnEveryHubMessage', () => {
    const hubMessages = RELAY_TRANSCRIPT.flatMap((step) =>
      step.from !== 'hub' && step.from !== 'local' && step.message.type.startsWith('hub.')
        ? [step.message]
        : [],
    );
    expect(hubMessages.length).toBeGreaterThan(20);
    for (const message of hubMessages) {
      expect(typeof (message as { gen?: unknown }).gen, message.type).toBe('number');
    }
    const types = new Set<string>(hubMessages.map((m) => m.type));
    for (const wanted of [
      'hub.start',
      'hub.started',
      'hub.invoke',
      'hub.result',
      'hub.event',
      'hub.send',
      'hub.reconnecting',
      'hub.reconnected',
      'hub.closed',
      'hub.stop',
    ]) {
      expect(types.has(wanted), wanted).toBe(true);
    }
    expect(new Set(hubMessages.map((m) => (m as { gen: number }).gen)).size).toBe(2);
  });

  it('relayTranscript_WhenRead_ShouldEndEveryJoinWithSetListening', () => {
    const calls = RELAY_TRANSCRIPT.flatMap((step) =>
      step.from === 'hub' ? [step.call.method] : [],
    );
    let run: string[] = [];
    const runs: string[][] = [];
    for (const method of calls) {
      if (method === 'WatchPoll') {
        if (run.length > 0) runs.push(run);
        run = [];
      } else {
        run.push(method);
      }
    }
    if (run.length > 0) runs.push(run);
    // Split each run into joins: a join starts at JoinAudience or at a SetLanguage that follows a SetListening.
    const groups: string[][] = [];
    for (const r of runs) {
      let group: string[] = [];
      for (const method of r) {
        if (group.length > 0 && group[group.length - 1] === 'SetListening') {
          groups.push(group);
          group = [];
        }
        group.push(method);
      }
      groups.push(group);
    }
    const joinGroups = groups.filter((group) =>
      group.some((m) => m === 'JoinAudience' || m === 'SetLanguage'),
    );
    expect(joinGroups.length).toBeGreaterThanOrEqual(3);
    for (const group of joinGroups) expect(group[group.length - 1]).toBe('SetListening');
  });

  it('relayTranscript_WhenResultOfOldGenArrivesLate_ShouldBeDroppedNeverDelivered', () => {
    const reload = RELAY_TRANSCRIPT.findIndex(
      (step) =>
        step.from === 'page' && step.message.type === 'hub.start' && step.message.gen !== GEN_FIRST,
    );
    expect(reload).toBeGreaterThan(0);
    const dropped = RELAY_TRANSCRIPT.flatMap((step, index) =>
      step.from === 'dropped' ? [{ index, message: step.message }] : [],
    );
    expect(dropped).toHaveLength(1);
    expect(dropped[0].index).toBeGreaterThan(reload);
    expect(dropped[0].message).toMatchObject({ type: 'hub.result', gen: GEN_FIRST, id: 6 });
    // The page's invoke it answers was relayed to the hub, with SetListening after it, and no app step delivers it.
    const delivered = RELAY_TRANSCRIPT.filter(
      (step) =>
        step.from === 'app' &&
        step.message.type === 'hub.result' &&
        step.message.gen === GEN_FIRST &&
        step.message.id === 6,
    );
    expect(delivered).toHaveLength(0);
    const calls = RELAY_TRANSCRIPT.slice(0, reload).flatMap((step) =>
      step.from === 'hub' ? [step.call] : [],
    );
    expect(calls.slice(-2)).toEqual([
      { method: 'SetLanguage', args: [RELAY_CODE, 'ja'] },
      { method: 'SetListening', args: [RELAY_CODE, true] },
    ]);
    // After the reload, no app step carries the old gen.
    for (const step of RELAY_TRANSCRIPT.slice(reload))
      if (step.from === 'app') expect((step.message as { gen: number }).gen).toBe(GEN_RELOADED);
  });

  it('relayTranscript_WhenJoinResultRelayed_ShouldKeepEveryAudienceStateField', () => {
    const results = RELAY_TRANSCRIPT.flatMap((step) =>
      step.from === 'app' && step.message.type === 'hub.result' && step.message.ok
        ? [step.message.value]
        : [],
    );
    expect(results.length).toBeGreaterThanOrEqual(3);
    for (const value of results) {
      const relayed = parseFromApp(
        wire({ type: 'hub.result', gen: GEN_FIRST, id: 1, ok: true, value }),
      );
      const state = (relayed as { value: Record<string, unknown> }).value;
      expect(state).toEqual(samples.audienceState);
      for (const key of Object.keys(samples.audienceState))
        expect(state[key], key).toEqual((samples.audienceState as Record<string, unknown>)[key]);
      expect(parseRelayedEvent(state)).not.toBeNull();
    }
  });

  it('relayTranscript_WhenRead_ShouldCoverARefusalAndAGoneRelay', () => {
    const codes = RELAY_TRANSCRIPT.flatMap((step) =>
      step.from === 'local' ? [step.rejects.code] : [],
    );
    expect(codes).toEqual(['relay_refused', 'relay_gone']);
  });
});
