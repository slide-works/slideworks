import { render, screen } from '@testing-library/react-native';
import { SectionLabel } from './SectionLabel';

describe('SectionLabel', () => {
  it('SectionLabel_WhenRendered_ShouldBeAHeader', async () => {
    await render(<SectionLabel testID="l">Listening for</SectionLabel>);
    expect(screen.getByTestId('l')).toBeOnTheScreen();
    expect(screen.getByRole('header')).toBe(screen.getByTestId('l'));
  });
});
