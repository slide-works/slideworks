import { View } from 'react-native';
import { talkTestIds } from '../testIds';
import type { NextPictureProps, SlideViewProps } from './props';

// TODO: the real SlideView, a WebView on the speaker page.
export function SlideView(props: SlideViewProps) {
  void props;
  return <View testID={talkTestIds.slideView} />;
}

// TODO: the real NextPicture, a second WebView on the speaker page.
export function NextPicture(props: NextPictureProps) {
  void props;
  return <View testID={talkTestIds.nextPicture} />;
}
