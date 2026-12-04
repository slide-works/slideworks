import { fireEvent, render, screen } from '@testing-library/react-native';
import { Text } from 'react-native';
import { SIDE_SHEET_WIDTH } from '@slideworks/core/layout/foldLayout';
import { DEVICE_SIZES, type DeviceName } from '../test-support/deviceSizes';
import { renderScreen } from '../test-support/renderScreen';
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

  it.each<DeviceName>(['duoOpen', 'foldUpright'])(
    'Sheet_WhenUnfolded_ShouldOpenOnTheRight (%s)',
    async (device) => {
      await renderScreen(<Sheet open onClose={jest.fn()} title="Subtitles" testID={id} />, {
        device,
      });
      const panel = screen.getByTestId(`${id}-panel-side`);
      expect(panel).toHaveStyle({ width: SIDE_SHEET_WIDTH + DEVICE_SIZES[device].insets.right });
      expect(screen.queryByTestId(`${id}-panel-bottom`)).toBeNull();
      expect(screen.getByTestId(`${id}-title`)).toBeOnTheScreen();
    },
  );

  it.each<DeviceName>(['phone', 'duoCover', 'foldCover'])(
    'Sheet_WhenPhoneOrCover_ShouldOpenAtTheBottom (%s)',
    async (device) => {
      await renderScreen(<Sheet open onClose={jest.fn()} testID={id} />, { device });
      expect(screen.getByTestId(`${id}-panel-bottom`)).toBeOnTheScreen();
      expect(screen.queryByTestId(`${id}-panel-side`)).toBeNull();
    },
  );

  it('Sheet_WhenFoldedWhileOpen_ShouldStayOpenAsABottomSheet', async () => {
    const onClose = jest.fn();
    const { rerenderAt } = await renderScreen(
      <Sheet open onClose={onClose} title="Subtitles" testID={id} />,
      { device: 'duoOpen' },
    );
    expect(screen.getByTestId(`${id}-panel-side`)).toBeOnTheScreen();
    await rerenderAt('duoCover');
    expect(screen.getByTestId(`${id}-panel-bottom`)).toBeOnTheScreen();
    expect(screen.getByTestId(`${id}-title`)).toBeOnTheScreen();
    expect(onClose).not.toHaveBeenCalled();
  });
});
