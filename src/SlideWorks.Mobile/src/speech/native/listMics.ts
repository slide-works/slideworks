import { AudioModule } from 'expo-audio';
import { toMicInputs, type MicInput } from '../mics';

// The mics connected now. On iOS this sets the audio session to record first (the list depends on it), so it is
// called while the speaker is choosing or starting subtitles, never during playback.
export function listMics(): MicInput[] {
  return toMicInputs(AudioModule.getAudioStreamInputs());
}
