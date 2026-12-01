import { render, screen } from '@testing-library/react-native';
import { Pill, type PillTone } from './Pill';

const tones: PillTone[] = ['live', 'subtitles', 'paused', 'offline'];

describe('Pill', () => {
  it.each(tones)('Pill_WhenToneIs%s_ShouldMount', async (tone) => {
    await render(<Pill tone={tone} label="L" testID="p" />);
    expect(screen.getByTestId('p')).toHaveTextContent('L');
  });
});
