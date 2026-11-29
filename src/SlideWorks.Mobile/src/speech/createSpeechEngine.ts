import type { Decoded, Decoder, HeardLine, SpeechEngine, SpeechInput } from './types';

type Candidate = { decoder: Decoder; decoded: Decoded };

// The arbiter (D27). Partials decode with the decoder of the last final's language only (the first
// decoder's language until there is a final). A phrase end decodes with every decoder and the highest
// confidence wins; a tie keeps the last final's language. Empty text is dropped. `seq` counts finals,
// and a partial carries the next one.
export function createSpeechEngine(deps: {
  input: SpeechInput;
  decoders: Decoder[];
  now: () => number;
}): SpeechEngine {
  const { input, decoders, now } = deps;
  let stopped = false;
  let stopping: Promise<void> | null = null;
  let seq = 0;
  let lastLang = decoders[0]?.lang ?? '';
  // Bumped at each phrase end: a partial decoded for an earlier generation is stale and never emitted.
  let generation = 0;
  let partialInFlight = false;
  let pendingFinals = 0;
  let latestPartial: Float32Array | null = null;
  // Finals are emitted in phrase order, whichever decode finishes first.
  let finalTail: Promise<void> = Promise.resolve();
  const inFlight = new Set<Promise<unknown>>();

  function track<T>(work: Promise<T>): Promise<T> {
    inFlight.add(work);
    const forget = () => inFlight.delete(work);
    work.then(forget, forget);
    return work;
  }

  // A decoder that fails counts as an empty candidate. Only the model id and the error name are logged.
  async function attempt(decoder: Decoder, samples: Float32Array): Promise<Candidate | null> {
    try {
      return { decoder, decoded: await decoder.decode(samples) };
    } catch (error) {
      const name = error instanceof Error ? error.name : typeof error;
      console.warn(`speech decode failed: model ${decoder.modelId}, ${name}`);
      return null;
    }
  }

  function surest(candidates: Candidate[]): Candidate | null {
    let best: Candidate | null = null;
    for (const candidate of candidates) {
      if (candidate.decoded.text.trim() === '') continue;
      if (best === null || candidate.decoded.confidence > best.decoded.confidence) {
        best = candidate;
      } else if (
        candidate.decoded.confidence === best.decoded.confidence &&
        candidate.decoder.lang === lastLang &&
        best.decoder.lang !== lastLang
      ) {
        best = candidate;
      }
    }
    return best;
  }

  function line(
    kind: HeardLine['kind'],
    seqOf: number,
    candidate: Candidate,
    heardAtMs: number,
  ): HeardLine {
    return {
      kind,
      seq: seqOf,
      lang: candidate.decoder.lang,
      text: candidate.decoded.text,
      confidence: candidate.decoded.confidence,
      heardAtMs,
      sttMs: candidate.decoded.ms,
      modelId: candidate.decoder.modelId,
    };
  }

  // Partials wait until every earlier phrase's final has settled, so they use the current last
  // language and the next seq. Only the latest growing update is kept; older ones are skipped.
  function pumpPartial(onLine: (line: HeardLine) => void): void {
    if (stopped || partialInFlight || pendingFinals > 0 || latestPartial === null) return;
    const samples = latestPartial;
    latestPartial = null;
    const decoder = decoders.find((d) => d.lang === lastLang);
    if (!decoder) return;
    partialInFlight = true;
    const forGeneration = generation;
    const work = attempt(decoder, samples).then((candidate) => {
      partialInFlight = false;
      if (!stopped && forGeneration === generation) {
        const surer = candidate && surest([candidate]);
        if (surer) onLine(line('partial', seq + 1, surer, now()));
      }
      pumpPartial(onLine);
    });
    track(work);
  }

  function onFinal(
    samples: Float32Array,
    endedAtMs: number,
    onLine: (line: HeardLine) => void,
  ): void {
    generation += 1;
    latestPartial = null;
    pendingFinals += 1;
    const decodes = Promise.all(decoders.map((decoder) => attempt(decoder, samples)));
    const emitted = finalTail
      .then(async () => {
        const candidates = (await decodes).filter((c): c is Candidate => c !== null);
        if (stopped) return;
        const winner = surest(candidates);
        if (!winner) return;
        seq += 1;
        lastLang = winner.decoder.lang;
        onLine(line('final', seq, winner, endedAtMs));
      })
      .finally(() => {
        pendingFinals -= 1;
        pumpPartial(onLine);
      });
    finalTail = emitted;
    track(emitted);
  }

  async function shutDown(): Promise<void> {
    await input.stop();
    // A decode must finish before its model is released.
    await Promise.allSettled([...inFlight]);
    await Promise.all(decoders.map((decoder) => decoder.release()));
  }

  return {
    async start(onLine) {
      stopped = false;
      stopping = null;
      await input.start((phrase) => {
        if (stopped) return;
        if (phrase.endedAtMs === null) {
          latestPartial = phrase.samples;
          pumpPartial(onLine);
        } else onFinal(phrase.samples, phrase.endedAtMs, onLine);
      });
    },
    stop() {
      stopped = true;
      stopping ??= shutDown();
      return stopping;
    },
  };
}
