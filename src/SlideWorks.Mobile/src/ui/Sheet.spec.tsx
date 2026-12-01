import { fireEvent, render, screen } from '@testing-library/react-native';
import { Text } from 'react-native';
import { Sheet } from './Sheet';

const id = 'sheet';

describe('Sheet', () => {
  it('Sheet_WhenClosed_ShouldRenderOnlyItsRoot', async () => {
    await render(
      <Sheet open={false} onClose={jest.fn()} title="Subtitles" testID={id}>
        <Text testID="body">Body</Text>
      </Sheet>,
    );
    expect(screen.getByTestId(id)).toBeOnTheScreen();
    expect(screen.queryByTestId(`${id}-backdrop`)).toBeNull();
    expect(screen.queryByTestId('body')).toBeNull();
    expect(screen.queryByTestId(`${id}-title`)).toBeNull();
  });

  it('Sheet_WhenOpen_ShouldRenderTitleAccessoryAndContent', async () => {
    await render(
      <Sheet
        open
        onClose={jest.fn()}
        title="Subtitles"
        accessory={<Text testID="acc">x</Text>}
        testID={id}
      >
        <Text testID="body">Body</Text>
      </Sheet>,
    );
    expect(screen.getByTestId(`${id}-title`)).toHaveTextContent('Subtitles');
    expect(screen.getByTestId('acc')).toBeOnTheScreen();
    expect(screen.getByTestId('body')).toBeOnTheScreen();
  });

  it('Sheet_WhenBackdropTapped_ShouldCallOnClose', async () => {
    const onClose = jest.fn();
    await render(<Sheet open onClose={onClose} testID={id} />);
    await fireEvent.press(screen.getByTestId(`${id}-backdrop`));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
