import { render, screen } from '@testing-library/react-native';
import { BrandMark } from './BrandMark';

describe('BrandMark', () => {
  it.each(['small', 'large'] as const)('BrandMark_WhenSizeIs%s_ShouldMount', async (size) => {
    await render(<BrandMark size={size} testID="m" />);
    expect(screen.getByTestId('m')).toBeOnTheScreen();
  });
});
