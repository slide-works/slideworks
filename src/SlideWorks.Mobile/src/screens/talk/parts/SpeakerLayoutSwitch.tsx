import { Pressable, StyleSheet, View } from 'react-native';
import { useLayoutSize } from '../../../layout/useLayoutSize';
import {
  useSpeakerLayoutPick,
  type SpeakerLayoutPick,
} from '../../../speaker/useSpeakerLayoutPick';
import { useTheme, type Theme } from '../../../theme';
import { talkTestIds } from '../testIds';

const OPTIONS: { pick: SpeakerLayoutPick; label: string; testID: string }[] = [
  { pick: 'presenter', label: 'Presenter view', testID: talkTestIds.layoutPresenter },
  { pick: 'phone', label: 'Phone layout', testID: talkTestIds.layoutPhone },
];

// The same two icons as the guest's switch, drawn with Views: a wide frame split in two, and a tall single frame.
function Icon({ pick, color }: { pick: SpeakerLayoutPick; color: string }) {
  const styles = iconStyles(color);
  return pick === 'presenter' ? (
    <View style={styles.wide}>
      <View style={styles.divider} />
    </View>
  ) : (
    <View style={styles.tall} />
  );
}

// Presenter view or Phone layout (D11), shown next to LIVE on unfolded screens only. It changes this phone's layout, so it
// works whoever holds control.
export function SpeakerLayoutSwitch() {
  const { unfolded } = useLayoutSize();
  const { pick, setPick } = useSpeakerLayoutPick();
  const theme = useTheme();
  const styles = stylesFor(theme);
  if (!unfolded) return null;
  return (
    <View accessibilityRole="toolbar" accessibilityLabel="Layout" style={styles.group}>
      {OPTIONS.map((option) => {
        const selected = option.pick === pick;
        return (
          <Pressable
            key={option.pick}
            testID={option.testID}
            accessibilityRole="button"
            accessibilityLabel={option.label}
            accessibilityState={{ selected }}
            onPress={() => setPick(option.pick)}
            style={[styles.button, selected && styles.on]}
          >
            <Icon pick={option.pick} color={selected ? theme.colors.onLight : theme.colors.muted} />
          </Pressable>
        );
      })}
    </View>
  );
}

function iconStyles(color: string) {
  return StyleSheet.create({
    wide: {
      width: 13,
      height: 10,
      borderWidth: 1.5,
      borderColor: color,
      borderRadius: 2,
      flexDirection: 'row',
      justifyContent: 'center',
    },
    divider: { width: 1.5, height: '100%', backgroundColor: color, marginLeft: 1.5 },
    tall: { width: 8, height: 12, borderWidth: 1.5, borderColor: color, borderRadius: 2 },
  });
}

function stylesFor({ colors, space }: Theme) {
  return StyleSheet.create({
    group: {
      flexDirection: 'row',
      padding: 2,
      gap: 2,
      borderRadius: 8,
      backgroundColor: colors.border,
    },
    button: {
      width: 28,
      height: 24,
      borderRadius: 6,
      alignItems: 'center',
      justifyContent: 'center',
    },
    on: { backgroundColor: colors.light },
  });
}
