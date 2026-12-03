import { LiveSpeech } from '../../../modules/live-speech';
import type { SpokenLine } from '../../../modules/live-speech';
import { createFakeLiveSpeech, fakeLiveSpeech } from './FakeLiveSpeech';

const line = (id: string): SpokenLine => ({
  id,
  text: `line ${id}`,
  locale: 'th-TH',
  voiceId: null,
  rate: 1,
});

const meta = { title: 'Deck', artist: 'Sam · ไทย · LIVE', artworkUri: null };

describe('FakeLiveSpeech', () => {
  it('FakeLiveSpeech_WhenEnqueuedWithReplace_ShouldDropQueued', async () => {
    const speech = createFakeLiveSpeech();
    await speech.startSession(meta);
    speech.enqueue(line('a'), false);
    speech.enqueue(line('b'), false);
    speech.enqueue(line('c'), false);

    speech.enqueue(line('d'), true);

    const { state } = speech.__test;
    expect(state.current?.id).toBe('a');
    expect(state.queued.map((l) => l.id)).toEqual(['d']);
  });

  it('FakeLiveSpeech_WhenListenerRemoved_ShouldStopDelivering', async () => {
    const speech = createFakeLiveSpeech();
    await speech.startSession(meta);
    const started: string[] = [];
    const subscription = speech.addListener('utteranceStart', ({ id }) => started.push(id));
    speech.enqueue(line('a'), false);
    speech.enqueue(line('b'), false);

    subscription.remove();
    speech.__test.finishCurrent();

    expect(started).toEqual(['a']);
    expect(speech.__test.listenerCount('utteranceStart')).toBe(0);
  });

  it('FakeLiveSpeech_WhenEnqueuedBeforeStartSession_ShouldHaveNoEffect', () => {
    const speech = createFakeLiveSpeech();

    speech.enqueue(line('a'), false);

    expect(speech.__test.state.current).toBeNull();
    expect(speech.__test.state.queued).toEqual([]);
  });

  it('FakeLiveSpeech_WhenEndedBeforeStartSession_ShouldEmitNothing', async () => {
    const speech = createFakeLiveSpeech();
    const ended: unknown[] = [];
    speech.addListener('sessionEnded', (payload) => ended.push(payload));

    await speech.endSession();

    expect(ended).toEqual([]);
  });

  it('FakeLiveSpeech_WhenPlaysOnIsSetBeforeStartSession_ShouldKeepTheChoiceUnchanged', async () => {
    const speech = createFakeLiveSpeech();

    const result = await speech.setPlaysOn({ kind: 'loudspeaker' });

    expect(result).toBe('unavailable');
    expect(speech.__test.state.playsOn).toEqual({ kind: 'automatic' });
  });

  it('FakeLiveSpeech_WhenControlsAreUsedBeforeStartSession_ShouldHaveNoEffect', () => {
    const speech = createFakeLiveSpeech();
    const commands: unknown[] = [];
    speech.addListener('remoteCommand', (payload) => commands.push(payload));

    speech.updateNowPlaying({ title: 'x' });
    speech.jumpToLive();
    speech.pause();
    speech.resume();

    const { state } = speech.__test;
    expect(commands).toEqual([]);
    expect(state.nowPlaying).toBeNull();
    expect(state.paused).toBe(false);
  });

  it('FakeLiveSpeech_WhenVoicesOutputsPermissionOrPickerAreUsedBeforeStartSession_ShouldStillAnswer', async () => {
    const speech = createFakeLiveSpeech();

    await expect(speech.getOutputs()).resolves.toHaveLength(1);
    await expect(speech.earpiecePermission()).resolves.toBe('granted');
    await expect(speech.getVoices()).resolves.toEqual([]);
    speech.showRoutePicker();

    expect(speech.__test.state.routePickerShown).toBe(1);
  });

  it('FakeLiveSpeech_WhenJumpedToLive_ShouldDropEverythingAndEmitTheCommand', async () => {
    const speech = createFakeLiveSpeech();
    await speech.startSession(meta);
    const commands: string[] = [];
    speech.addListener('remoteCommand', ({ command }) => commands.push(command));
    speech.enqueue(line('a'), false);
    speech.enqueue(line('b'), false);

    speech.jumpToLive();

    expect(speech.__test.state.current).toBeNull();
    expect(speech.__test.state.queued).toEqual([]);
    expect(commands).toEqual(['jumpToLive']);
  });

  it('FakeLiveSpeech_WhenStartIsToFail_ShouldRejectWithTheCode', async () => {
    const speech = createFakeLiveSpeech();
    speech.__test.state.failNextStart = 'not_foreground';

    await expect(speech.startSession(meta)).rejects.toThrow('not_foreground');
    expect(speech.__test.state.active).toBe(false);
  });

  it('LiveSpeech_WhenImportedByTheApp_ShouldBeTheFake', async () => {
    await LiveSpeech.startSession(meta);

    expect(fakeLiveSpeech.__test.state.active).toBe(true);
  });
});
