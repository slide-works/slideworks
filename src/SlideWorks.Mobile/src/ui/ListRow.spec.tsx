import { fireEvent, render, screen } from '@testing-library/react-native';
import { Text } from 'react-native';
import { ListRow } from './ListRow';

describe('ListRow', () => {
  it('ListRow_WhenGivenAnAccessory_ShouldRenderIt', async () => {
    await render(
      <ListRow
        title="T"
        detail="D"
        accessory={<Text testID="acc">x</Text>}
        onPress={jest.fn()}
        testID="r"
      />,
    );
    expect(screen.getByTestId('r')).toBeOnTheScreen();
    expect(screen.getByTestId('acc')).toBeOnTheScreen();
  });

  it('ListRow_WhenPressed_ShouldCallOnPress', async () => {
    const onPress = jest.fn();
    await render(<ListRow title="T" onPress={onPress} testID="r" />);
    await fireEvent.press(screen.getByTestId('r'));
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('ListRow_WhenDisabled_ShouldNotCallOnPress', async () => {
    const onPress = jest.fn();
    await render(<ListRow title="T" onPress={onPress} disabled testID="r" />);
    await fireEvent.press(screen.getByTestId('r'));
    expect(onPress).not.toHaveBeenCalled();
  });
});
