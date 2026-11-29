import { act, fireEvent, screen } from '@testing-library/react-native';
import { renderScreen } from '../../../test-support/renderScreen';
import { talkTestIds } from '../testIds';
import { StatusBar } from './StatusBar';
import type { StatusBarProps } from './props';

const props = (overrides: Partial<StatusBarProps> = {}): StatusBarProps => ({
  title: 'Ship smaller',
  slide: 8,
  total: 24,
  partName: null,
  timer: { state: 'running', elapsedMs: 760_000 },
  talkMinutes: 30,
  connection: 'live',
  captions: 'off',
  reading: [],
  disabled: false,
  onToggleTimer: jest.fn(),
  onOpenSubtitles: jest.fn(),
  ...overrides,
});

describe('StatusBar', () => {
  it('StatusBar_WhenTimerTapped_ShouldPause', async () => {
    const onToggleTimer = jest.fn();
    await renderScreen(<StatusBar {...props({ onToggleTimer })} />);

    await fireEvent.press(screen.getByTestId(talkTestIds.statusTimer));

    expect(onToggleTimer).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId(talkTestIds.statusSlide)).toHaveTextContent('8 / 24');
    expect(screen.getByTestId(talkTestIds.statusTimer)).toHaveTextContent(/^12:40/);
    expect(screen.getByTestId(talkTestIds.statusTimer)).toHaveTextContent(/17:20 left/);
  });

  it('StatusBar_WhenSlideHasAPart_ShouldShowItsName', async () => {
    await renderScreen(<StatusBar {...props({ partName: 'Why now' })} />);
    expect(screen.getByTestId(talkTestIds.statusPart)).toHaveTextContent('Why now');
  });

  it('StatusBar_WhenNoPart_ShouldShowNoPartName', async () => {
    await renderScreen(<StatusBar {...props()} />);
    expect(screen.queryByTestId(talkTestIds.statusPart)).toBeNull();
  });

  it('StatusBar_WhenRunning_ShouldAdvanceTheTimerEachSecond', async () => {
    jest.useFakeTimers();
    try {
      await renderScreen(<StatusBar {...props()} />);
      await act(async () => jest.advanceTimersByTimeAsync(3000));
      expect(screen.getByTestId(talkTestIds.statusTimer)).toHaveTextContent(/^12:43/);
    } finally {
      jest.useRealTimers();
    }
  });

  it('StatusBar_WhenDisabledOrReconnecting_ShouldNotSendTheTimerTap', async () => {
    const onToggleTimer = jest.fn();
    await renderScreen(<StatusBar {...props({ onToggleTimer, disabled: true })} />);
    await fireEvent.press(screen.getByTestId(talkTestIds.statusTimer));
    expect(onToggleTimer).not.toHaveBeenCalled();
  });

  it('StatusBar_WhenSubtitlesPaused_ShouldOpenTheSubtitlesSheet', async () => {
    const onOpenSubtitles = jest.fn();
    await renderScreen(
      <StatusBar
        {...props({ captions: 'paused', onOpenSubtitles, reading: [{ code: 'th', count: 9 }] })}
      />,
    );
    await fireEvent.press(screen.getByTestId(talkTestIds.statusSubtitles));
    expect(onOpenSubtitles).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId(talkTestIds.statusGuests)).toHaveTextContent(/9/);
  });
});
