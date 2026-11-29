import { fireEvent, screen } from '@testing-library/react-native';
import { renderScreen } from '../../../test-support/renderScreen';
import { talkTestIds } from '../testIds';
import { ResumeBanner } from './ResumeBanner';

describe('ResumeBanner', () => {
  it('ResumeBanner_WhenResumeTapped_ShouldCallOnResume', async () => {
    const onResume = jest.fn();
    await renderScreen(<ResumeBanner disabled={false} onResume={onResume} />);
    await fireEvent.press(screen.getByTestId(talkTestIds.resumeBannerButton));
    expect(onResume).toHaveBeenCalledTimes(1);
  });

  it('ResumeBanner_WhenDisabled_ShouldNotCallOnResume', async () => {
    const onResume = jest.fn();
    await renderScreen(<ResumeBanner disabled onResume={onResume} />);
    await fireEvent.press(screen.getByTestId(talkTestIds.resumeBannerButton));
    expect(onResume).not.toHaveBeenCalled();
  });
});
