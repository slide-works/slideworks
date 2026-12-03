import type { SpeechEngine } from '../../guest/listen/speechEngine';
import type { Utterance, UtteranceEvents, WebVoice } from '../../guest/listen/types';

// A speech engine the test drives by hand (C6). voices() answers what the test sets; speak() records the utterance and
// hands the test its events.
export class FakeSpeechEngine implements SpeechEngine {
  voiceList: WebVoice[] = [];
  voicesCalls = 0;
  unlocked = 0;
  cancelled = 0;
  previews: { voiceId: string; lang: string; text: string }[] = [];
  spoken: { utterance: Utterance; on: UtteranceEvents }[] = [];

  voices(): Promise<WebVoice[]> {
    this.voicesCalls += 1;
    return Promise.resolve(this.voiceList);
  }
  preview(voiceId: string, lang: string, text: string): void {
    this.previews.push({ voiceId, lang, text });
  }
  unlock(): void {
    this.unlocked += 1;
  }
  speak(utterance: Utterance, on: UtteranceEvents): void {
    this.spoken.push({ utterance, on });
  }
  cancel(): void {
    this.cancelled += 1;
  }
}
