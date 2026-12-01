import { fireEvent, screen } from '@testing-library/react-native';
import { renderScreen } from '../../../test-support/renderScreen';
import { talkTestIds } from '../testIds';
import { NavButtons } from './NavButtons';

const base = { canBack: true, canForward: true, disabled: false };

describe('NavButtons', () => {
  it('NavButtons_WhenNextTapped_ShouldMoveOneStep', async () => {
    const onForward = jest.fn();
    const onBack = jest.fn();
    await renderScreen(<NavButtons {...base} onBack={onBack} onForward={onForward} />);

    await fireEvent.press(screen.getByTestId(talkTestIds.navForward));
    expect(onForward).toHaveBeenCalledTimes(1);
    await fireEvent.press(screen.getByTestId(talkTestIds.navBack));
    expect(onBack).toHaveBeenCalledTimes(1);
  });

  it('NavButtons_WhenDisabledOrAtAnEnd_ShouldNotSend', async () => {
    const onForward = jest.fn();
    const onBack = jest.fn();
    await renderScreen(
      <NavButtons canBack={false} canForward disabled onBack={onBack} onForward={onForward} />,
    );

    await fireEvent.press(screen.getByTestId(talkTestIds.navForward));
    await fireEvent.press(screen.getByTestId(talkTestIds.navBack));
    expect(onForward).not.toHaveBeenCalled();
    expect(onBack).not.toHaveBeenCalled();
  });

  it('NavButtons_WhenCanBack_ShouldEnableBack', async () => {
    await renderScreen(<NavButtons {...base} onBack={jest.fn()} onForward={jest.fn()} />);
    expect(screen.getByTestId(talkTestIds.navBack)).toBeEnabled();
  });

  it('NavButtons_WhenCannotGoBack_ShouldDisableBackOnly', async () => {
    await renderScreen(
      <NavButtons {...base} canBack={false} onBack={jest.fn()} onForward={jest.fn()} />,
    );
    expect(screen.getByTestId(talkTestIds.navBack)).toBeDisabled();
    expect(screen.getByTestId(talkTestIds.navForward)).toBeEnabled();
  });
});
