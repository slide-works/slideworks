import { render, screen } from '@testing-library/react-native';
import { Text } from 'react-native';
import { Card } from './Card';

describe('Card', () => {
  it('Card_WhenGivenChildren_ShouldRenderThem', async () => {
    await render(
      <Card testID="card">
        <Text testID="child">x</Text>
      </Card>,
    );
    expect(screen.getByTestId('card')).toBeOnTheScreen();
    expect(screen.getByTestId('child')).toBeOnTheScreen();
  });
});
