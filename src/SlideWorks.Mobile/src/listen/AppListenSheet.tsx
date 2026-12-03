import { View } from 'react-native';
import { listenTestIds } from './testIds';
import { useAppListen } from './useAppListen';

// TODO: draw this from useAppListen() and C12's copy.
export function AppListenSheet() {
  useAppListen();
  return <View testID={listenTestIds.sheet} />;
}
