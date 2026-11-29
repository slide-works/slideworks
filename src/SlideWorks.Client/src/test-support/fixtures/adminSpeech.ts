// The admin Speech to text view (SW-884 L5) as a typed fixture, built from src/contracts/screens/admin-speech.json. Each
// call returns a fresh copy, so a test may change its own. adminSpeech.test.ts checks the exact key sets.
//
// The sample: Parakeet v3 (active for seven languages), Silero VAD (the one active voice detector) and Parakeet v2 (en,
// inactive); two latency rows, one translated by gemma-3-4b-it and one delivered as heard.
import adminSpeechJson from '@contracts/screens/admin-speech.json' with { type: 'json' };
import type { AdminSpeechView } from '../../admin/speech/types';
import type { Widen } from './widen';

const SAMPLE = adminSpeechJson satisfies Widen<AdminSpeechView>;

export function adminSpeech(): AdminSpeechView {
  return structuredClone(SAMPLE) as AdminSpeechView;
}
