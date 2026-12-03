import { fireEvent, screen } from '@testing-library/react-native';
import { renderScreen } from '../../../test-support/renderScreen';
import { talkTestIds } from '../testIds';
import { MicTip } from './MicTip';

describe('MicTip', () => {
  it('MicTip_WhenShown_ShouldGiveTheAdviceAndCallOnGotIt', async () => {
    const onGotIt = jest.fn();
    await renderScreen(<MicTip onGotIt={onGotIt} />);
    expect(screen.getByText('First, the microphone')).toBeOnTheScreen();
    expect(screen.getByText('Lapel mic on your collar')).toBeOnTheScreen();
    await fireEvent.press(screen.getByTestId(talkTestIds.micTipGotIt));
    expect(onGotIt).toHaveBeenCalledTimes(1);
  });
});
