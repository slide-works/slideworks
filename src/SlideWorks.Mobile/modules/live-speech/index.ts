// The live-speech native module (contract C8): text-to-speech that keeps playing with the screen locked. Import the
// module from here, never `requireNativeModule`; Jest and Vitest swap LiveSpeechModule for FakeLiveSpeech.
export * from './src/LiveSpeech.types';
export { default as LiveSpeech } from './src/LiveSpeechModule';
