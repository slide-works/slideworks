import { StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../../theme';
import { pairTestIds } from './testIds';

// TODO: the camera scanner that reads the laptop's QR and signs this phone in (pairDevice).
export function PairScreen() {
  const { colors, space } = useTheme();
  const styles = StyleSheet.create({
    screen: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      padding: space.lg,
      backgroundColor: colors.background,
    },
    text: { color: colors.text, fontSize: 18, textAlign: 'center' },
  });
  return (
    <View testID={pairTestIds.root} style={styles.screen}>
      <Text style={styles.text}>Scan the code on your laptop</Text>
    </View>
  );
}
