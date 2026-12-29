// The chime at zero (SW-614 C7): two soft notes made with Web Audio, 1.35 seconds in all.
const NOTES = [
  { hz: 880, after: 0 },
  { hz: 659.25, after: 0.45 },
];
const RING_SECONDS = 0.9;
const RISE_SECONDS = 0.02;
const LOUDNESS = 0.2;
// An exponential ramp can't end at 0.
const SILENT = 0.001;

// Null in a browser without Web Audio.
export function createAudio(): AudioContext | null {
  return typeof window.AudioContext === 'function' ? new window.AudioContext() : null;
}

// Does nothing when the browser blocks sound, so a chime is never kept for later.
export function playChime(context: AudioContext | null): void {
  if (context?.state !== 'running') return;
  for (const { hz, after } of NOTES) {
    const start = context.currentTime + after;
    const note = context.createOscillator();
    const volume = context.createGain();
    note.frequency.value = hz;
    volume.gain.setValueAtTime(0, start);
    volume.gain.linearRampToValueAtTime(LOUDNESS, start + RISE_SECONDS);
    volume.gain.exponentialRampToValueAtTime(SILENT, start + RING_SECONDS);
    note.connect(volume);
    volume.connect(context.destination);
    note.start(start);
    note.stop(start + RING_SECONDS);
  }
}
