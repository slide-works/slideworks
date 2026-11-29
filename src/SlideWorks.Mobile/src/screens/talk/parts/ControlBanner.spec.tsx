import { fireEvent, screen } from '@testing-library/react-native';
import { renderScreen } from '../../../test-support/renderScreen';
import { talkTestIds } from '../testIds';
import { ControlBanner } from './ControlBanner';

describe('ControlBanner', () => {
  it('ControlBanner_WhenTakeControlTapped_ShouldCallOnTakeControl', async () => {
    const onTakeControl = jest.fn();
    await renderScreen(<ControlBanner name="Sam Lee" onTakeControl={onTakeControl} />);
    expect(screen.getByTestId(talkTestIds.controlBannerText)).toHaveTextContent(
      'Sam Lee took control',
    );
    await fireEvent.press(screen.getByTestId(talkTestIds.controlBannerTake));
    expect(onTakeControl).toHaveBeenCalledTimes(1);
  });
});
