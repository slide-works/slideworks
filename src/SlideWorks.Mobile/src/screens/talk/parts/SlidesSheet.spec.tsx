import { AccessibilityInfo } from 'react-native';
import { fireEvent, screen } from '@testing-library/react-native';
import { renderScreen } from '../../../test-support/renderScreen';
import { talkTestIds } from '../testIds';
import type { SlidesSheetProps } from './props';
import { SlidesSheet } from './SlidesSheet';

const SLIDES: SlidesSheetProps['slides'] = [
  { number: 1, part: 1, deepDive: false, steps: 2, headline: 'One', notes: '' },
  { number: 2, part: 1, deepDive: true, steps: 0, headline: 'Two', notes: '' },
];

function props(overrides: Partial<SlidesSheetProps> = {}): SlidesSheetProps {
  return {
    visible: true,
    slides: SLIDES,
    current: 1,
    disabled: false,
    onPick: jest.fn(),
    onClose: jest.fn(),
    ...overrides,
  };
}

describe('SlidesSheet', () => {
  it('SlidesSheet_WhenSlideTapped_ShouldJumpToStepZero', async () => {
    const p = props();
    await renderScreen(<SlidesSheet {...p} />);
    await fireEvent.press(screen.getByTestId(talkTestIds.slidesSheetRow(2)));
    expect(p.onPick).toHaveBeenCalledWith({ slide: 2, step: 0 });
  });

  it('SlidesSheet_WhenDisabled_ShouldNotPick', async () => {
    const p = props({ disabled: true });
    await renderScreen(<SlidesSheet {...p} />);
    await fireEvent.press(screen.getByTestId(talkTestIds.slidesSheetRow(2)));
    expect(p.onPick).not.toHaveBeenCalled();
  });

  it('SlidesSheet_WhenClosed_ShouldRenderRootOnly', async () => {
    await renderScreen(<SlidesSheet {...props({ visible: false })} />);
    expect(screen.getByTestId(talkTestIds.slidesSheet)).toBeTruthy();
    expect(screen.queryByTestId(talkTestIds.slidesSheetRow(1))).toBeNull();
  });

  it('SlidesSheet_WhenOpened_ShouldFocusDone', async () => {
    const focus = jest
      .spyOn(AccessibilityInfo, 'sendAccessibilityEvent')
      .mockImplementation(() => {});
    const { rerender } = await renderScreen(<SlidesSheet {...props({ visible: false })} />);
    focus.mockClear();
    await rerender(<SlidesSheet {...props({ visible: true })} />);
    // Exactly one focus call, and its target is the host of the Done control.
    expect(focus).toHaveBeenCalledTimes(1);
    const [host, event] = focus.mock.calls[0] as unknown as [
      { props: { testID?: string } },
      string,
    ];
    expect(host.props.testID).toBe(talkTestIds.slidesSheetDone);
    expect(event).toBe('focus');
    focus.mockRestore();
  });

  it('SlidesSheet_WhenDisabled_ShouldStillClose', async () => {
    const p = props({ disabled: true });
    await renderScreen(<SlidesSheet {...p} />);
    await fireEvent.press(screen.getByTestId(talkTestIds.slidesSheetDone));
    expect(p.onClose).toHaveBeenCalledTimes(1);
  });
});
