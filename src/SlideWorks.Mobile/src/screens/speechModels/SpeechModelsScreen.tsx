import { StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../../theme';
import { speechModelsTestIds } from './testIds';

// TODO: the model rows with their sizes, states and downloads.
export function SpeechModelsScreen() {
  const { colors, space } = useTheme();
  const styles = StyleSheet.create({
    screen: { flex: 1, padding: space.lg, backgroundColor: colors.background },
    text: { color: colors.text, fontSize: 18 },
  });
  return (
    <View testID={speechModelsTestIds.root} style={styles.screen}>
      <Text style={styles.text}>Speech models</Text>
    </View>
  );
}
