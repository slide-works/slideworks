import { fireEvent, render, screen } from '@testing-library/react-native';
import { Button, type ButtonVariant } from './Button';

const variants: ButtonVariant[] = ['primary', 'subtitles', 'paused', 'outline', 'light'];

describe('Button', () => {
  it.each(variants)('Button_WhenVariantIs%s_ShouldMount', async (variant) => {
    await render(<Button label="Go" glyph="▶" variant={variant} onPress={jest.fn()} testID="b" />);
    expect(screen.getByTestId('b')).toBeOnTheScreen();
  });

  it('Button_WhenPressed_ShouldCallOnPress', async () => {
    const onPress = jest.fn();
    await render(<Button label="Go" onPress={onPress} testID="b" />);
    await fireEvent.press(screen.getByTestId('b'));
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('Button_WhenDisabled_ShouldNotCallOnPress', async () => {
    const onPress = jest.fn();
    await render(<Button label="Go" onPress={onPress} disabled testID="b" />);
    await fireEvent.press(screen.getByTestId('b'));
    expect(onPress).not.toHaveBeenCalled();
    expect(screen.getByTestId('b')).toBeDisabled();
  });
});
