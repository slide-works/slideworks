import { afterEach, describe, expect, it, vi } from 'vitest';
import captionSegmentJson from '../../../contracts/caption-segment.json';
import captionsUpdateJson from '../../../contracts/captions-update.json';
import hubCaptionsJson from '../../../contracts/hub-captions.json';
import presentationControlJson from '../../../contracts/presentation-control.json';
import speakerViewMessagesJson from '../../../contracts/speaker-view-messages.json';
import captionsJson from '../../../contracts/screens/captions.json';
import pairExchangeJson from '../../../contracts/screens/pair-exchange.json';
import pairingJson from '../../../contracts/screens/pairing.json';
import presentationsJson from '../../../contracts/screens/presentations.json';
import speakerViewTokenJson from '../../../contracts/screens/speaker-view-token.json';
import speechModelsJson from '../../../contracts/screens/speech-models.json';
import { configureTestPlatform, stubFetch } from '../test-support/testPlatform';
import type {
  CaptionLineSummary,
  CaptionSegment,
  CaptionsStateSummary,
  CaptionsUpdate,
} from './captions';
import type { ControlTaken, PresentationControl } from './control';
import { HUB_EVENTS, HUB_METHODS, HUB_REFUSALS } from './hubNames';
import { mintPairing, pairDevice, type PairingView } from './pairing';
import type {
  LivePresentation,
  LivePresentationsView,
  LiveWindow,
  LiveWindowRole,
} from './presentations';
import {
  getSpeakerView,
  type FromPageMessage,
  type SpeakerViewToken,
  type ToPageMessage,
} from './speakerView';
import type { SpeechModelFile, SpeechModelView, SpeechModelsView } from './speechModels';

// A mirror's keys, written once as a Record so tsc fails when a field is added or dropped, and compared to the sample
// at run time so a rename on the server fails too.
const keysOf = <T>(keys: Record<keyof T, true>): string[] => Object.keys(keys).sort();
const sampleKeys = (sample: object): string[] => Object.keys(sample).sort();

afterEach(() => vi.unstubAllGlobals());

describe('liveSpeech mirrors', () => {
  it('CaptionSegment has the keys of caption-segment.json', () => {
    const keys = keysOf<CaptionSegment>({
      seq: true,
      kind: true,
      lang: true,
      slide: true,
      heardAtMs: true,
      sttMs: true,
      text: true,
      sttModel: true,
      confidence: true,
    });
    expect(sampleKeys(captionSegmentJson.partial)).toEqual(keys);
    expect(sampleKeys(captionSegmentJson.final)).toEqual(keys);
  });

  it('CaptionsUpdate has the keys of captions-update.json', () => {
    const keys = keysOf<CaptionsUpdate>({
      state: true,
      listening: true,
      keepTranscript: true,
      pausedBy: true,
    });
    for (const sample of Object.values(captionsUpdateJson))
      expect(sampleKeys(sample)).toEqual(keys);
  });

  it('CaptionsStateSummary and CaptionLineSummary have the keys of captions.json', () => {
    const state = keysOf<CaptionsStateSummary>({
      type: true,
      state: true,
      pausedBy: true,
      listening: true,
      speakerName: true,
    });
    const line = keysOf<CaptionLineSummary>({
      type: true,
      seq: true,
      kind: true,
      lang: true,
      from: true,
      text: true,
      translated: true,
      slide: true,
      revision: true,
    });
    for (const name of ['pausedLeftApp', 'pausedHandedOver', 'reconnecting'] as const)
      expect(sampleKeys(captionsJson[name])).toEqual(state);
    for (const name of ['partial', 'finalTranslated', 'finalNotTranslated'] as const)
      expect(sampleKeys(captionsJson[name])).toEqual(line);
  });

  it('PresentationControl and ControlTaken have the keys of presentation-control.json', () => {
    expect(sampleKeys(presentationControlJson.presentationControl)).toEqual(
      keysOf<PresentationControl>({ deckId: true, clientId: true, name: true }),
    );
    expect(sampleKeys(presentationControlJson.controlTaken)).toEqual(
      keysOf<ControlTaken>({ control: true, captions: true }),
    );
    expect(sampleKeys(presentationControlJson.controlTaken.captions)).toEqual(
      keysOf<CaptionsStateSummary>({
        type: true,
        state: true,
        pausedBy: true,
        listening: true,
        speakerName: true,
      }),
    );
  });

  it('LivePresentation has the keys of a presentations.json row, inControl included', () => {
    const keys = keysOf<LivePresentation>({
      deckId: true,
      title: true,
      slide: true,
      total: true,
      startedLabel: true,
      windows: true,
      inControl: true,
    });
    for (const row of presentationsJson.presentations) expect(sampleKeys(row)).toEqual(keys);
  });

  it('SpeechModelView and SpeechModelFile have the keys of speech-models.json', () => {
    const model = keysOf<SpeechModelView>({
      id: true,
      purpose: true,
      engine: true,
      modelType: true,
      languages: true,
      files: true,
      bytes: true,
      licence: true,
    });
    const file = keysOf<SpeechModelFile>({
      role: true,
      name: true,
      url: true,
      bytes: true,
      sha256: true,
    });
    for (const m of speechModelsJson.models) {
      expect(sampleKeys(m)).toEqual(model);
      for (const f of m.files) expect(sampleKeys(f)).toEqual(file);
    }
  });

  it('PairingView, PairExchangeView and SpeakerViewToken have the keys of their samples', () => {
    expect(sampleKeys(pairingJson)).toEqual(
      keysOf<PairingView>({ pairUrl: true, expiresInSeconds: true }),
    );
    expect(sampleKeys(speakerViewTokenJson)).toEqual(
      keysOf<SpeakerViewToken>({ url: true, expiresInSeconds: true }),
    );
    expect(sampleKeys(pairExchangeJson)).toEqual(['me', 'secret', 'session']);
    expect(pairingJson.pairUrl).not.toContain('deck=');
  });

  it('LiveWindow and the wrapper views have the keys of their samples', () => {
    expect(sampleKeys(presentationsJson)).toEqual(
      keysOf<LivePresentationsView>({ presentations: true }),
    );
    expect(sampleKeys(speechModelsJson)).toEqual(keysOf<SpeechModelsView>({ models: true }));
    const roles: Record<LiveWindowRole, true> = { presenter: true, audience: true, phone: true };
    for (const row of presentationsJson.presentations)
      for (const window of row.windows) {
        expect(sampleKeys(window)).toEqual(keysOf<LiveWindow>({ role: true, label: true }));
        expect(Object.keys(roles)).toContain(window.role);
      }
  });

  it('every page message variant has the keys of speaker-view-messages.json', () => {
    const show = keysOf<Extract<ToPageMessage, { type: 'show' }>>({
      type: true,
      slide: true,
      step: true,
      black: true,
    });
    const reload = keysOf<Extract<ToPageMessage, { type: 'reload' }>>({ type: true });
    const ready = keysOf<Extract<FromPageMessage, { type: 'ready' }>>({ type: true, slides: true });
    const shown = keysOf<Extract<FromPageMessage, { type: 'shown' }>>({
      type: true,
      slide: true,
      step: true,
    });
    const expired = keysOf<Extract<FromPageMessage, { type: 'expired' }>>({ type: true });
    const { toPage, fromPage } = speakerViewMessagesJson;
    expect(sampleKeys(toPage.show)).toEqual(show);
    expect(sampleKeys(toPage.reload)).toEqual(reload);
    expect(sampleKeys(fromPage.ready)).toEqual(ready);
    expect(sampleKeys(fromPage.shown)).toEqual(shown);
    expect(sampleKeys(fromPage.expired)).toEqual(expired);
  });

  it('the page message samples satisfy ToPageMessage and FromPageMessage', () => {
    const toPage: ToPageMessage[] = [
      speakerViewMessagesJson.toPage.show,
      speakerViewMessagesJson.toPage.reload,
    ] as ToPageMessage[];
    const fromPage: FromPageMessage[] = [
      speakerViewMessagesJson.fromPage.ready,
      speakerViewMessagesJson.fromPage.shown,
      speakerViewMessagesJson.fromPage.expired,
    ] as FromPageMessage[];
    expect(toPage.map((m) => m.type)).toEqual(['show', 'reload']);
    expect(fromPage.map((m) => m.type)).toEqual(['ready', 'shown', 'expired']);
  });
});

describe('liveSpeech hub names', () => {
  it('match hub-captions.json', () => {
    expect(Object.values(HUB_METHODS).sort()).toEqual([...hubCaptionsJson.methods].sort());
    expect(Object.values(HUB_EVENTS).sort()).toEqual([...hubCaptionsJson.events].sort());
    expect(HUB_REFUSALS).toEqual(hubCaptionsJson.refusals);
  });
});

describe('liveSpeech http', () => {
  it('mintPairing posts an empty body and pairDevice posts to the scanned origin', async () => {
    configureTestPlatform({ apiOrigin: () => 'https://mine.example' });
    const fetchMock = stubFetch(200, pairingJson);
    await mintPairing();
    expect(fetchMock).toHaveBeenLastCalledWith(
      'https://mine.example/api/auth/device-sessions/pairings',
      expect.objectContaining({ method: 'POST', body: '{}' }),
    );
    await pairDevice('https://other.example', 'abc', 'Pixel');
    expect(fetchMock).toHaveBeenLastCalledWith(
      'https://other.example/api/auth/device-sessions/pair',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ code: 'abc', deviceName: 'Pixel' }),
      }),
    );
  });

  it('getSpeakerView posts to the deck', async () => {
    configureTestPlatform({ apiOrigin: () => 'https://mine.example' });
    const fetchMock = stubFetch(200, speakerViewTokenJson);
    await getSpeakerView('7Kq2');
    expect(fetchMock).toHaveBeenLastCalledWith(
      'https://mine.example/api/decks/7Kq2/speaker-view',
      expect.objectContaining({ method: 'POST' }),
    );
  });
});
