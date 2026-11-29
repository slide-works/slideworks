// Raw microphone buffers to 16 kHz mono floats, in memory only.
export const TARGET_RATE = 16000;

export type PcmBuffer = { data: ArrayBuffer; sampleRate: number; channels: number };

// expo-audio delivers 16-bit little-endian PCM (the stream is created with encoding 'int16'), interleaved by channel.
// Returns one mono float per frame: the mean of the channels, scaled to -1..1.
export function int16ToMono(data: ArrayBuffer, channels: number): Float32Array {
  const view = new DataView(data);
  const frames = Math.floor(view.byteLength / 2 / channels);
  const mono = new Float32Array(frames);
  for (let frame = 0; frame < frames; frame++) {
    let sum = 0;
    for (let channel = 0; channel < channels; channel++) {
      sum += view.getInt16((frame * channels + channel) * 2, true);
    }
    mono[frame] = sum / channels / 32768;
  }
  return mono;
}

export interface Resampler {
  push(samples: Float32Array): Float32Array;
  // Forget the stream so far (a new stream starts on the next push).
  reset(): void;
}

const TAPS = 64;
const HALF = TAPS / 2;
// Low-pass edge before decimating: just under the 8 kHz Nyquist of the 16 kHz output, so speech is kept and anything
// that would fold back into it is cut.
const CUTOFF_HZ = 7000;

function gcd(a: number, b: number): number {
  return b === 0 ? a : gcd(b, a % b);
}

// One row of FIR taps per output phase: a Blackman-windowed sinc centred on the output instant, which sits `phase / steps`
// of an input sample after input index `centre`. Each row sums to 1, so a steady level passes unchanged.
function kernelTable(fromRate: number, steps: number): Float32Array[] {
  const cut = (2 * CUTOFF_HZ) / fromRate;
  const rows: Float32Array[] = [];
  for (let phase = 0; phase < steps; phase++) {
    const row = new Float32Array(TAPS);
    let sum = 0;
    for (let j = 0; j < TAPS; j++) {
      const u = j - (HALF - 1) - phase / steps;
      const x = Math.PI * cut * u;
      const sinc = Math.abs(x) < 1e-9 ? 1 : Math.sin(x) / x;
      const window =
        Math.abs(u) >= HALF
          ? 0
          : 0.42 + 0.5 * Math.cos((Math.PI * u) / HALF) + 0.08 * Math.cos((2 * Math.PI * u) / HALF);
      row[j] = cut * sinc * window;
      sum += row[j]!;
    }
    for (let j = 0; j < TAPS; j++) row[j] = row[j]! / sum;
    rows.push(row);
  }
  return rows;
}

// Streaming sample-rate converter to 16 kHz. A downsample is low-passed by a 64-tap windowed-sinc FIR (cut-off 7 kHz,
// well over 40 dB down by 10 kHz) before decimating, so frequencies above the new Nyquist do not alias into speech. The
// FIR keeps its history across chunks, so chunk boundaries do not change the result; the output trails the input by
// about 32 input samples (the filter looks ahead). Rates are handled as exact ratios (44.1 kHz is 441:160), so there is
// no drift. Upsampling repeats samples.
export function createResampler(fromRate: number, toRate: number = TARGET_RATE): Resampler {
  if (fromRate === toRate) return { push: (samples) => samples, reset: () => undefined };
  if (fromRate < toRate) {
    const span = toRate / fromRate;
    return {
      push(samples) {
        const out = new Float32Array(Math.round(samples.length * span));
        for (let i = 0; i < out.length; i++) out[i] = samples[Math.floor(i / span)]!;
        return out;
      },
      reset: () => undefined,
    };
  }
  const divisor = gcd(fromRate, toRate);
  const step = fromRate / divisor; // input samples per `steps` output samples
  const steps = toRate / divisor;
  const table = kernelTable(fromRate, steps);
  // `buffer[0]` is input sample number `base`; samples before the stream are zeros.
  let buffer = new Float32Array(HALF - 1);
  let base = -(HALF - 1);
  let position = 0; // the next output's instant, in input samples times `steps`

  return {
    reset() {
      buffer = new Float32Array(HALF - 1);
      base = -(HALF - 1);
      position = 0;
    },
    push(samples) {
      const joined = new Float32Array(buffer.length + samples.length);
      joined.set(buffer, 0);
      joined.set(samples, buffer.length);
      buffer = joined;
      const last = base + buffer.length - 1;
      const out = new Float32Array(Math.ceil((buffer.length * steps) / step) + 1);
      let count = 0;
      for (;;) {
        const centre = Math.floor(position / steps);
        if (centre + HALF > last) break;
        const row = table[position - centre * steps]!;
        const from = centre - (HALF - 1) - base;
        let acc = 0;
        for (let j = 0; j < TAPS; j++) acc += row[j]! * buffer[from + j]!;
        out[count++] = acc;
        position += step;
      }
      const keep = Math.floor(position / steps) - (HALF - 1) - base;
      if (keep > 0) {
        buffer = buffer.slice(keep);
        base += keep;
      }
      return out.slice(0, count);
    },
  };
}
