import { StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../../../theme';
import { Button, Card } from '../../../ui';
import { talkTestIds } from '../testIds';

// The app kvStore key (C5): '1' once Got it has been tapped on this phone.
export const MIC_TIP_SEEN_KEY = 'slideworks.micTipSeen';

// The first screen of the Subtitles setup sheet, once per phone, and again from Tips under the Microphone chips.
export function MicTip({ onGotIt }: { onGotIt(): void }) {
  const { colors, space, type } = useTheme();
  return (
    <View testID={talkTestIds.micTip} style={[styles.root, { gap: space.sm }]}>
      <Text style={[type.title, { color: colors.text }]}>First, the microphone</Text>
      <Text style={[type.body, { color: colors.muted }]}>
        Subtitles are only as good as what the phone hears.
      </Text>
      <Card>
        <Text style={[type.body, { color: colors.text, fontWeight: '600' }]}>
          Phone on the lectern
        </Text>
        <Text style={[type.small, { color: colors.muted }]}>
          far from you, hears the room and the PA
        </Text>
      </Card>
      <Card>
        <Text style={[type.body, { color: colors.text, fontWeight: '600' }]}>
          Lapel mic on your collar
        </Text>
        <Text style={[type.small, { color: colors.muted }]}>
          a hand-width below your chin, wired, USB or Bluetooth: much better
        </Text>
      </Card>
      <Text style={[type.small, { color: colors.muted }]}>
        Plug in or pair the mic, then pick it under Microphone. Bluetooth mics show by name.
      </Text>
      <Text style={[type.small, { color: colors.muted }]}>
        No mic? Hold the phone, or keep it close and facing you.
      </Text>
      <Button
        testID={talkTestIds.micTipGotIt}
        label="Got it"
        variant="subtitles"
        onPress={onGotIt}
      />
      <Text style={[type.small, { color: colors.muted }]}>
        Shown once per phone. Tips under Microphone brings it back.
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({ root: { alignSelf: 'stretch' } });
