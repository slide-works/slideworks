import { View } from 'react-native';
import { talkTestIds } from '../testIds';
import type { ControlBannerProps } from './props';

// TODO: the real ControlBanner: "{name} took control" and a Take control button.
export function ControlBanner(props: ControlBannerProps) {
  void props;
  return <View testID={talkTestIds.controlBanner} />;
}
