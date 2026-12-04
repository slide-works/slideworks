import { fireEvent, screen } from '@testing-library/react-native';
import { SPEAKER_LAYOUT_KEY } from '../../../speaker/useSpeakerLayoutPick';
import { renderScreen } from '../../../test-support/renderScreen';
import { talkTestIds } from '../testIds';
import { StatusBar } from './StatusBar';
import type { StatusBarProps } from './props';
import { SpeakerLayoutSwitch } from './SpeakerLayoutSwitch';

const bar = (overrides: Partial<StatusBarProps> = {}): StatusBarProps => ({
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

describe('SpeakerLayoutSwitch', () => {
  it.each(['duoOpen', 'foldUpright'] as const)(
    'SpeakerLayoutSwitch_WhenUnfolded_ShouldShowInTheStatusRow (%s)',
    async (device) => {
      await renderScreen(<StatusBar {...bar()} />, { device });
      expect(screen.getByTestId(talkTestIds.layoutPresenter)).toBeSelected();
      expect(screen.getByLabelText('Presenter view')).toBeTruthy();
      expect(screen.getByLabelText('Phone layout')).not.toBeSelected();
      expect(screen.getByTestId(talkTestIds.statusConnection)).toBeTruthy();
    },
  );

  it.each(['phone', 'iPhoneSE', 'duoCover', 'foldCover'] as const)(
    'SpeakerLayoutSwitch_WhenPhoneOrCover_ShouldNotShow (%s)',
    async (device) => {
      await renderScreen(<StatusBar {...bar()} />, { device });
      expect(screen.queryByTestId(talkTestIds.layoutPresenter)).toBeNull();
      expect(screen.queryByTestId(talkTestIds.layoutPhone)).toBeNull();
    },
  );

  it('SpeakerLayoutSwitch_WhenPhoneLayoutTapped_ShouldKeepThePick', async () => {
    const { runtime } = await renderScreen(<SpeakerLayoutSwitch />, { device: 'duoOpen' });
    await fireEvent.press(screen.getByTestId(talkTestIds.layoutPhone));
    expect(runtime.kv.getItem(SPEAKER_LAYOUT_KEY)).toBe('phone');
    expect(screen.getByTestId(talkTestIds.layoutPhone)).toBeSelected();

    // The kv is shared by every render; a fresh store would read it, so the second render shows the kept pick.
    await renderScreen(<SpeakerLayoutSwitch />, { device: 'duoOpen' });
    expect(screen.getByTestId(talkTestIds.layoutPhone)).toBeSelected();
    expect(screen.getByTestId(talkTestIds.layoutPresenter)).not.toBeSelected();
  });

  it('SpeakerLayoutSwitch_WhenAnotherPhoneHasControl_ShouldStillWork', async () => {
    const { runtime } = await renderScreen(<StatusBar {...bar({ disabled: true })} />, {
      device: 'duoOpen',
    });
    await fireEvent.press(screen.getByTestId(talkTestIds.layoutPhone));
    expect(runtime.kv.getItem(SPEAKER_LAYOUT_KEY)).toBe('phone');
    expect(screen.getByTestId(talkTestIds.layoutPhone)).toBeSelected();
  });

  it('SpeakerLayoutSwitch_WhenKvWriteThrows_ShouldStillSwitchUntilRestart', async () => {
    const { runtime } = await renderScreen(<SpeakerLayoutSwitch />, { device: 'duoOpen' });
    const set = jest.spyOn(runtime.kv, 'setItem').mockImplementation(() => {
      throw new Error('disk full');
    });
    try {
      await fireEvent.press(screen.getByTestId(talkTestIds.layoutPhone));
      expect(screen.getByTestId(talkTestIds.layoutPhone)).toBeSelected();
    } finally {
      set.mockRestore();
    }
    expect(runtime.kv.getItem(SPEAKER_LAYOUT_KEY)).not.toBe('phone');

    // A restart: a fresh runtime (and so a fresh pick store) reads the kv and finds nothing kept.
    await renderScreen(<SpeakerLayoutSwitch />, { device: 'duoOpen' });
    expect(screen.getByTestId(talkTestIds.layoutPresenter)).toBeSelected();
    expect(screen.getByTestId(talkTestIds.layoutPhone)).not.toBeSelected();
  });

  it('SpeakerLayoutSwitch_WhenInTheStatusBar_ShouldBeReachableWithItsSelectedState', async () => {
    await renderScreen(<StatusBar {...bar()} />, { device: 'duoOpen' });
    expect(screen.getByTestId(talkTestIds.statusBar)).not.toHaveProp('accessible', true);
    const presenter = screen.getByRole('button', { name: 'Presenter view' });
    const phone = screen.getByRole('button', { name: 'Phone layout' });
    expect(presenter).toBeSelected();
    expect(phone).not.toBeSelected();
    await fireEvent.press(phone);
    expect(screen.getByRole('button', { name: 'Phone layout' })).toBeSelected();
    expect(screen.getByRole('button', { name: 'Presenter view' })).not.toBeSelected();
    expect(screen.getByLabelText('Ship smaller, Live')).toBeTruthy();
  });
});
