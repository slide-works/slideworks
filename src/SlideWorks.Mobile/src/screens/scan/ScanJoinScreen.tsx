import { StyleSheet, Text, View } from 'react-native';
import { useTheme, type Theme } from '../../theme';
import { scanTestIds } from './testIds';

// Scan the code: join a talk from the QR code on the big screen.
// TODO: the camera scan replaces this placeholder text.
export function ScanJoinScreen() {
  const styles = stylesFor(useTheme());
  return (
    <View testID={scanTestIds.root} style={styles.screen}>
      <Text style={styles.text}>Point at the QR code on the big screen</Text>
    </View>
  );
}

function stylesFor({ colors }: Theme) {
  return StyleSheet.create({
    screen: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: colors.background,
    },
    text: { color: colors.text },
  });
}
