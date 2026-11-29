import { Pressable, Text, View } from 'react-native';
import { talkTestIds } from '../testIds';
import type { ControlBannerProps } from './props';

// TODO: the real ControlBanner, styled.
export function ControlBanner({ name, onTakeControl }: ControlBannerProps) {
  return (
    <View testID={talkTestIds.controlBanner}>
      <Text testID={talkTestIds.controlBannerText}>{name} took control</Text>
      <Pressable
        testID={talkTestIds.controlBannerTake}
        accessibilityRole="button"
        onPress={onTakeControl}
      >
        <Text>Take control</Text>
      </Pressable>
    </View>
  );
}
