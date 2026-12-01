import { Text, View } from 'react-native';
import { useTheme } from '../theme';

export type PillTone = 'live' | 'subtitles' | 'paused' | 'offline';
export type PillProps = { tone: PillTone; label: string; testID?: string };

// A small status chip in one tone; live leads with a green dot (the mockup's .live and .stp pills).
export function Pill({ tone, label, testID }: PillProps) {
  const { colors, space, radius, type } = useTheme();
  const colour = colors[tone];
  return (
    <View
      testID={testID}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        alignSelf: 'flex-start',
        gap: 6,
        paddingHorizontal: space.xs,
        paddingVertical: 3,
        borderRadius: radius.pill,
        borderWidth: 1,
        borderColor: colour,
      }}
    >
      {tone === 'live' && (
        <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: colour }} />
      )}
      <Text style={[type.small, { fontWeight: '600', color: colour }]}>{label}</Text>
    </View>
  );
}
