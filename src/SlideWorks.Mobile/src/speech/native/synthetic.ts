// Synthetic 16 kHz PCM for the specs. Noise comes from a small seeded generator so runs are repeatable.
export function tone(ms: number, amplitude = 0.2): Float32Array {
  const out = new Float32Array((ms * 16000) / 1000);
  for (let i = 0; i < out.length; i++)
    out[i] = amplitude * Math.sin((2 * Math.PI * 220 * i) / 16000);
  return out;
}

export function hiss(ms: number, amplitude: number, seed = 1): Float32Array {
  const out = new Float32Array((ms * 16000) / 1000);
  let state = seed;
  for (let i = 0; i < out.length; i++) {
    state = (state * 1664525 + 1013904223) >>> 0;
    out[i] = amplitude * ((state / 0xffffffff) * 2 - 1);
  }
  return out;
}

export function concat(...parts: Float32Array[]): Float32Array {
  const out = new Float32Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}

export function toInt16(samples: Float32Array): number[] {
  return Array.from(samples, (x) => Math.round(Math.max(-1, Math.min(1, x)) * 32767));
}
