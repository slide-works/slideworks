import { Text, View } from 'react-native';
import { useTheme } from '../theme';

export type BrandMarkProps = {
  /** large: the sign-in logo (40 dp tile); small: a header mark (30 dp tile). Default large. */
  size?: 'small' | 'large';
  testID?: string;
};

// The blue rounded "S" tile and the SlideWorks wordmark (the mockup's .app-logo).
export function BrandMark({ size = 'large', testID }: BrandMarkProps) {
  const { colors, space, radius, type } = useTheme();
  const tile = size === 'large' ? 40 : 30;
  const text = size === 'large' ? type.title : type.heading;
  return (
    <View
      testID={testID}
      accessibilityRole="image"
      accessibilityLabel="SlideWorks"
      style={{ flexDirection: 'row', alignItems: 'center', gap: space.xs }}
    >
      <View
        style={{
          width: tile,
          height: tile,
          borderRadius: size === 'large' ? radius.sm : radius.sm - 2,
          backgroundColor: colors.primary,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Text style={[text, { color: colors.onPrimary, fontWeight: '800' }]}>S</Text>
      </View>
      <Text style={[text, { color: colors.text, fontWeight: '800' }]}>SlideWorks</Text>
    </View>
  );
}
