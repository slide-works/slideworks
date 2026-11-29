import { View } from 'react-native';
import { talkTestIds } from '../testIds';
import type { ResumeBannerProps } from './props';

// TODO: the real ResumeBanner.
export function ResumeBanner(props: ResumeBannerProps) {
  void props;
  return <View testID={talkTestIds.resumeBanner} />;
}
