import { Pressable, StyleSheet, Text, View } from 'react-native';
import { findMic } from '../../../speech/mics';
import { useTheme } from '../../../theme';
import { Chip, SectionLabel } from '../../../ui';
import { talkTestIds } from '../testIds';
import type { MicPickerProps } from './props';

const keyOf = (mic: { kind: string; name: string }) => `${mic.kind}-${mic.name}`;

// Which mic subtitles listen through: Automatic, then each connected mic (the phone, a wired, USB or Bluetooth one).
export function MicPicker({
  microphone,
  microphones,
  chipTestId,
  missingTestId,
  onPick,
  onTips,
}: MicPickerProps) {
  const { colors, space, type } = useTheme();
  const missing = microphone !== null && findMic(microphone, microphones) === null;
  const chosen = microphone === null ? null : findMic(microphone, microphones);
  // The input in use: the chosen mic while it is connected, else what Automatic picks (any external mic, else the phone).
  const external =
    chosen !== null ? chosen.kind !== 'phone' : microphones.some((mic) => mic.kind !== 'phone');
  return (
    <>
      <SectionLabel>Microphone</SectionLabel>
      <View style={[styles.chips, { gap: space.xs }]}>
        <Chip
          testID={chipTestId('auto')}
          label="Automatic"
          on={microphone === null}
          onPress={() => onPick(null)}
        />
        {microphones.map((mic) => (
          <Chip
            key={keyOf(mic)}
            testID={chipTestId(keyOf(mic))}
            label={mic.name}
            on={microphone !== null && keyOf(microphone) === keyOf(mic)}
            onPress={() => onPick({ name: mic.name, kind: mic.kind })}
          />
        ))}
        {missing && (
          <Chip
            testID={chipTestId(keyOf(microphone))}
            label={microphone.name}
            on
            disabled
            onPress={() => undefined}
          />
        )}
      </View>
      {missing && (
        <Text testID={missingTestId} style={[type.small, { color: colors.muted }]}>
          {`${microphone.name} isn't connected, so the phone picks the mic until it is.`}
        </Text>
      )}
      {external ? (
        <Text testID={talkTestIds.micLine} style={[type.small, { color: colors.good }]}>
          An external mic
        </Text>
      ) : (
        <View style={[styles.line, { gap: space.sm }]}>
          <Text
            testID={talkTestIds.micLine}
            style={[type.small, styles.lineText, { color: colors.offline }]}
          >
            Using the phone's own mic. A lapel mic is much better.
          </Text>
          {onTips !== undefined && (
            <Pressable testID={talkTestIds.micLineTips} accessibilityRole="button" onPress={onTips}>
              <Text style={[type.small, { color: colors.offline, fontWeight: '600' }]}>Tips ›</Text>
            </Pressable>
          )}
        </View>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  chips: { flexDirection: 'row', flexWrap: 'wrap' },
  line: { flexDirection: 'row', alignItems: 'center' },
  lineText: { flex: 1 },
});
