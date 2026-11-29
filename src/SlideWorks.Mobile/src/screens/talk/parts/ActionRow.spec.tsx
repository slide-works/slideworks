import { fireEvent, screen } from '@testing-library/react-native';
import { renderScreen } from '../../../test-support/renderScreen';
import { talkTestIds } from '../testIds';
import { ActionRow } from './ActionRow';
import type { ActionRowProps } from './props';

function props(overrides: Partial<ActionRowProps> = {}): ActionRowProps {
  return {
    black: false,
    skipDeepDives: false,
    joinBar: false,
    captions: 'off',
    disabled: false,
    onToggleBlack: jest.fn(),
    onToggleJoinBar: jest.fn(),
    onToggleSkipDeepDives: jest.fn(),
    onOpenSlides: jest.fn(),
    onOpenSubtitles: jest.fn(),
    ...overrides,
  };
}

describe('ActionRow', () => {
  it('ActionRow_WhenBlackoutTapped_ShouldSendBlack', async () => {
    const p = props();
    await renderScreen(<ActionRow {...p} />);
    await fireEvent.press(screen.getByTestId(talkTestIds.actionBlack));
    expect(p.onToggleBlack).toHaveBeenCalledTimes(1);
  });

  it('ActionRow_WhenJoinCodeTapped_ShouldToggleJoinBar', async () => {
    const p = props();
    await renderScreen(<ActionRow {...p} />);
    await fireEvent.press(screen.getByTestId(talkTestIds.actionJoinCode));
    expect(p.onToggleJoinBar).toHaveBeenCalledTimes(1);
  });

  it('ActionRow_WhenCaptionsPaused_ShouldShowPausedSubtitlesButton', async () => {
    const p = props({ captions: 'paused' });
    await renderScreen(<ActionRow {...p} />);
    await fireEvent.press(screen.getByTestId(talkTestIds.actionSubtitles));
    expect(p.onOpenSubtitles).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId(talkTestIds.actionSubtitles)).toHaveTextContent(/Paused/);
  });

  it.each([
    ['live', 'Live'],
    ['offline', 'Offline'],
    ['paused', 'Paused'],
  ] as const)('ActionRow_WhenCaptions%s_ShouldLabelSubtitlesButton', async (captions, label) => {
    await renderScreen(<ActionRow {...props({ captions })} />);
    const button = screen.getByTestId(talkTestIds.actionSubtitles);
    expect(button).toHaveTextContent(new RegExp(label));
    expect(button.props.accessibilityLabel).toBe(`Subtitles · ${label}`);
  });

  it('ActionRow_WhenCaptionsOff_ShouldNameTheButtonSubtitles', async () => {
    await renderScreen(<ActionRow {...props()} />);
    expect(screen.getByTestId(talkTestIds.actionSubtitles).props.accessibilityLabel).toBe(
      'Subtitles',
    );
  });

  it('ActionRow_WhenSlidesAndSkipTapped_ShouldCallEach', async () => {
    const p = props();
    await renderScreen(<ActionRow {...p} />);
    await fireEvent.press(screen.getByTestId(talkTestIds.actionSlides));
    await fireEvent.press(screen.getByTestId(talkTestIds.actionSkipDeepDives));
    expect(p.onOpenSlides).toHaveBeenCalledTimes(1);
    expect(p.onToggleSkipDeepDives).toHaveBeenCalledTimes(1);
  });

  it('ActionRow_WhenDisabled_ShouldFireNothing', async () => {
    const p = props({ disabled: true });
    await renderScreen(<ActionRow {...p} />);
    for (const id of [
      talkTestIds.actionSlides,
      talkTestIds.actionSkipDeepDives,
      talkTestIds.actionBlack,
      talkTestIds.actionJoinCode,
      talkTestIds.actionSubtitles,
    ]) {
      await fireEvent.press(screen.getByTestId(id));
    }
    for (const fn of [
      p.onOpenSlides,
      p.onToggleSkipDeepDives,
      p.onToggleBlack,
      p.onToggleJoinBar,
      p.onOpenSubtitles,
    ])
      expect(fn).not.toHaveBeenCalled();
  });
});
