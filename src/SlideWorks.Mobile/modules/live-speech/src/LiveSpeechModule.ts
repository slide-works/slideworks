import { requireNativeModule } from 'expo';
import type { LiveSpeechNative } from './LiveSpeech.types';

// The native module's functions and events are C8's LiveSpeechNative; the native side answers the same names.
export default requireNativeModule<LiveSpeechNative>('LiveSpeech');
