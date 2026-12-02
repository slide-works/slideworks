import { StyleSheet, Text, View } from 'react-native';
import { findMic } from '../../../speech/mics';
import { useTheme } from '../../../theme';
import { Chip, SectionLabel } from '../../../ui';
import type { MicPickerProps } from './props';

const keyOf = (mic: { kind: string; name: string }) => `${mic.kind}-${mic.name}`;

// Which mic subtitles listen through: Automatic, then each connected mic (the phone, a wired, USB or Bluetooth one).
export function MicPicker({
  microphone,
  microphones,
  chipTestId,
  missingTestId,
  onPick,
}: MicPickerProps) {
  const { colors, space, type } = useTheme();
  const missing = microphone !== null && findMic(microphone, microphones) === null;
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
    </>
  );
}

const styles = StyleSheet.create({
  chips: { flexDirection: 'row', flexWrap: 'wrap' },
});
