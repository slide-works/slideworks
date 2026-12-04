import { Text } from 'react-native';
import { useTheme } from '../theme';
import { Button, Sheet } from '../ui';
import type { NativeVoice } from '../../modules/live-speech/src/LiveSpeech.types';
import { listenLanguageName } from './listenLanguageName';
import { listenSheetTestIds } from './listenSheetTestIds';
import { listenTestIds } from './testIds';
import { useAppListen } from './useAppListen';

export type BetterVoiceSheetProps = {
  open?: boolean;
  /** The Enhanced voice to download. */
  voice?: NativeVoice | null;
  onClose?: () => void;
};

// How to get the Enhanced voice (C12). iOS can't download voices for an app, so the button opens Settings; on Android
// it opens the voice installer. Closed unless the Listen sheet opens it.
export function BetterVoiceSheet({ open = false, voice = null, onClose }: BetterVoiceSheetProps) {
  const listen = useAppListen();
  const { colors, type } = useTheme();
  const language = listenLanguageName(listen.language ?? '');
  const close = () => onClose?.();
  return (
    <Sheet
      testID={listenTestIds.betterVoiceSheet}
      open={open}
      onClose={close}
      title={`Get the Enhanced ${language} voice`}
    >
      <Text style={[type.body, { color: colors.text }]}>
        iOS doesn&apos;t let apps download voices, so this opens Settings.
      </Text>
      <Text style={[type.body, { color: colors.text }]}>1. Settings › Accessibility</Text>
      <Text style={[type.body, { color: colors.text }]}>2. Spoken Content › Voices</Text>
      <Text style={[type.body, { color: colors.text }]}>
        {`3. ${language} › ${voice?.name ?? ''} (Enhanced) › Download`}
      </Text>
      <Text style={[type.body, { color: colors.text }]}>4. Come back: SlideWorks picks it up.</Text>
      <Text style={[type.small, { color: colors.muted }]}>
        On Android this button opens the voice installer directly.
      </Text>
      <Button
        testID={listenSheetTestIds.betterOpenSettings}
        label="Open Settings"
        onPress={() => {
          void listen.openVoiceInstaller();
          close();
        }}
      />
      <Button
        testID={listenSheetTestIds.betterNotNow}
        label="Not now"
        variant="outline"
        onPress={close}
      />
    </Sheet>
  );
}
