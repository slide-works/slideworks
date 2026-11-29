import { TARGET_RATE } from './pcm';
import type { Phrase } from '../types';

// An energy voice detector in JS that cuts 16 kHz mono audio into phrases. The noise floor is a minimum-statistics
// tracker: it follows the quietest frame of the last second and a half, on every frame, speech or not. It falls fast and
// rises quickly towards that minimum, so steady noise (a fan, a loud room, noise from the first frame) stops counting as
// speech within about 1 to 2 s, while real speech, which dips between syllables, keeps the floor low. The first
// WARMUP_FRAMES only calibrate the floor. It uses two thresholds (hysteresis): speech starts when a few frames in a row rise well above the floor, and counts as silent
// only when a frame drops under a lower line. A pause of TRAILING_SILENCE_MS ends the phrase; MAX_PHRASE_MS caps it.
// The clock is the audio itself (sample counts), so there are no timers.
export const FRAME_SAMPLES = 320; // 20 ms
export const START_FRAMES = 3;
export const PREROLL_FRAMES = 10;
export const TRAILING_SILENCE_FRAMES = 25; // 500 ms
export const MAX_PHRASE_SAMPLES = 15 * TARGET_RATE;
export const GROW_SAMPLES = 0.6 * TARGET_RATE;

const INITIAL_FLOOR = 0.004;
const START_RATIO = 3;
const STOP_RATIO = 1.6;
const MIN_START = 0.012;
const MIN_STOP = 0.007;
const FLOOR_FALL = 0.2;
const FLOOR_RISE = 0.1;
export const FLOOR_WINDOW_FRAMES = 75; // 1.5 s
export const WARMUP_FRAMES = 10; // 200 ms

export interface PhraseSegmenter {
  push(samples: Float32Array): void;
  // Ends an open phrase (the mic was stopped).
  flush(): void;
  // For tests and diagnostics.
  readonly noiseFloor: number;
}

function rms(frame: Float32Array): number {
  let sum = 0;
  for (const x of frame) sum += x * x;
  return Math.sqrt(sum / frame.length);
}

function join(chunks: Float32Array[], length: number): Float32Array {
  const out = new Float32Array(length);
  let at = 0;
  for (const chunk of chunks) {
    out.set(chunk, at);
    at += chunk.length;
  }
  return out;
}

export function createPhraseSegmenter(
  originMs: number,
  onPhrase: (phrase: Phrase) => void,
): PhraseSegmenter {
  let floor = INITIAL_FLOOR;
  const recent: number[] = [];
  let pending = new Float32Array(0);
  let framesSeen = 0;
  const preroll: Float32Array[] = [];
  let loudRun = 0;
  let runFrames: Float32Array[] = [];

  let inPhrase = false;
  let chunks: Float32Array[] = [];
  let length = 0;
  let sinceEmit = 0;
  let silentRun = 0;
  let phraseId = 0;
  let startedAt = 0;

  const msAt = (frameIndex: number) => originMs + (frameIndex * FRAME_SAMPLES * 1000) / TARGET_RATE;

  const emit = (endedAtMs: number | null) =>
    onPhrase({
      id: phraseId,
      samples: join(chunks, length),
      startedAtMs: startedAt,
      endedAtMs,
    });

  const end = (endFrame: number) => {
    emit(msAt(endFrame));
    inPhrase = false;
    chunks = [];
    length = 0;
    sinceEmit = 0;
    silentRun = 0;
    loudRun = 0;
    runFrames = [];
  };

  const add = (frame: Float32Array) => {
    chunks.push(frame);
    length += frame.length;
    sinceEmit += frame.length;
  };

  const frameIn = (frame: Float32Array) => {
    const level = rms(frame);
    framesSeen++;
    recent.push(level);
    if (recent.length > FLOOR_WINDOW_FRAMES) recent.shift();
    const quietest = Math.max(Math.min(...recent), 0.0005);
    if (framesSeen <= WARMUP_FRAMES) floor = quietest;
    else floor += (quietest - floor) * (quietest < floor ? FLOOR_FALL : FLOOR_RISE);
    if (!inPhrase) {
      const startLine = Math.max(floor * START_RATIO, MIN_START);
      if (level > startLine && framesSeen > WARMUP_FRAMES) {
        loudRun++;
        runFrames.push(frame);
        if (loudRun >= START_FRAMES) {
          inPhrase = true;
          phraseId++;
          // The pre-roll is the quiet audio just before the loud run; it keeps a soft first consonant.
          const lead = preroll.slice(-PREROLL_FRAMES);
          startedAt = msAt(framesSeen - runFrames.length - lead.length);
          chunks = [];
          length = 0;
          sinceEmit = 0;
          silentRun = 0;
          for (const f of [...lead, ...runFrames]) add(f);
          preroll.length = 0;
          runFrames = [];
          loudRun = 0;
        }
        return;
      }
      // Not loud: any short loud run is put back as quiet.
      for (const f of runFrames) preroll.push(f);
      runFrames = [];
      loudRun = 0;
      preroll.push(frame);
      if (preroll.length > PREROLL_FRAMES) preroll.splice(0, preroll.length - PREROLL_FRAMES);
      return;
    }

    add(frame);
    silentRun = level < Math.max(floor * STOP_RATIO, MIN_STOP) ? silentRun + 1 : 0;
    if (silentRun >= TRAILING_SILENCE_FRAMES || length >= MAX_PHRASE_SAMPLES) {
      end(framesSeen);
    } else if (sinceEmit >= GROW_SAMPLES) {
      sinceEmit = 0;
      emit(null);
    }
  };

  return {
    get noiseFloor() {
      return floor;
    },
    push(samples) {
      const all = new Float32Array(pending.length + samples.length);
      all.set(pending, 0);
      all.set(samples, pending.length);
      let at = 0;
      while (all.length - at >= FRAME_SAMPLES) {
        frameIn(all.subarray(at, at + FRAME_SAMPLES));
        at += FRAME_SAMPLES;
      }
      pending = all.slice(at);
    },
    flush() {
      if (inPhrase) end(framesSeen);
      pending = new Float32Array(0);
    },
  };
}
