import { fireEvent, render, screen } from '@testing-library/react-native';
import { Chip } from './Chip';

describe('Chip', () => {
  it('Chip_WhenOn_ShouldBeCheckedWithATick', async () => {
    await render(<Chip label="EN" on onPress={jest.fn()} testID="c" />);
    expect(screen.getByTestId('c')).toBeChecked();
    expect(screen.getByTestId('c')).toHaveTextContent('✓ EN');
  });

  it('Chip_WhenOff_ShouldBeUncheckedWithoutATick', async () => {
    await render(<Chip label="EN" on={false} onPress={jest.fn()} testID="c" />);
    expect(screen.getByTestId('c')).not.toBeChecked();
    expect(screen.getByTestId('c')).toHaveTextContent('EN');
  });

  it('Chip_WhenPressed_ShouldCallOnPress', async () => {
    const onPress = jest.fn();
    await render(<Chip label="EN" on={false} onPress={onPress} testID="c" />);
    await fireEvent.press(screen.getByTestId('c'));
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('Chip_WhenDisabled_ShouldNotCallOnPress', async () => {
    const onPress = jest.fn();
    await render(<Chip label="EN" on onPress={onPress} disabled testID="c" />);
    await fireEvent.press(screen.getByTestId('c'));
    expect(onPress).not.toHaveBeenCalled();
  });
});
