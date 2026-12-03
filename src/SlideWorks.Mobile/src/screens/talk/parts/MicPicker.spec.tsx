import { fireEvent, screen } from '@testing-library/react-native';
import { renderScreen } from '../../../test-support/renderScreen';
import { talkTestIds } from '../testIds';
import { MicPicker } from './MicPicker';
import type { MicPickerProps } from './props';

const PHONE = { id: 'b1', name: 'This phone', kind: 'phone' } as const;

function props(overrides: Partial<MicPickerProps> = {}): MicPickerProps {
  return {
    microphone: null,
    microphones: [
      { id: 'b1', name: 'This phone', kind: 'phone' },
      { id: 'bt7', name: 'Jabra Talk 30', kind: 'bluetooth' },
    ],
    chipTestId: talkTestIds.setupMic,
    missingTestId: talkTestIds.setupMicMissing,
    onPick: jest.fn(),
    ...overrides,
  };
}

describe('MicPicker', () => {
  it('MicPicker_WhenNothingIsChosen_ShouldHaveAutomaticOn', async () => {
    await renderScreen(<MicPicker {...props()} />);
    expect(screen.getByTestId(talkTestIds.setupMic('auto'))).toBeChecked();
    expect(screen.getByTestId(talkTestIds.setupMic('bluetooth-Jabra Talk 30'))).not.toBeChecked();
    expect(screen.queryByTestId(talkTestIds.setupMicMissing)).toBeNull();
  });

  it('MicPicker_WhenAMicIsChosen_ShouldHaveItOn', async () => {
    await renderScreen(
      <MicPicker {...props({ microphone: { name: 'Jabra Talk 30', kind: 'bluetooth' } })} />,
    );
    expect(screen.getByTestId(talkTestIds.setupMic('bluetooth-Jabra Talk 30'))).toBeChecked();
    expect(screen.getByTestId(talkTestIds.setupMic('auto'))).not.toBeChecked();
  });

  it('MicPicker_WhenAMicOrAutomaticIsTapped_ShouldPickIt', async () => {
    const p = props({ microphone: { name: 'This phone', kind: 'phone' } });
    await renderScreen(<MicPicker {...p} />);
    await fireEvent.press(screen.getByTestId(talkTestIds.setupMic('bluetooth-Jabra Talk 30')));
    await fireEvent.press(screen.getByTestId(talkTestIds.setupMic('auto')));
    expect(p.onPick).toHaveBeenNthCalledWith(1, { name: 'Jabra Talk 30', kind: 'bluetooth' });
    expect(p.onPick).toHaveBeenNthCalledWith(2, null);
  });

  it('MicPicker_WhenTheChosenMicIsNotConnected_ShouldSayThePhonePicks', async () => {
    await renderScreen(
      <MicPicker {...props({ microphone: { name: 'Rode Wireless GO', kind: 'bluetooth' } })} />,
    );
    expect(screen.getByTestId(talkTestIds.setupMic('bluetooth-Rode Wireless GO'))).toBeDisabled();
    expect(screen.getByTestId(talkTestIds.setupMicMissing)).toHaveTextContent(
      "Rode Wireless GO isn't connected, so the phone picks the mic until it is.",
    );
  });

  it('MicPicker_WhenPhonesOwnMicInUse_ShouldShowOrangeLineWithTips', async () => {
    const onTips = jest.fn();
    await renderScreen(<MicPicker {...props({ microphones: [PHONE], onTips })} />);
    expect(screen.getByTestId(talkTestIds.micLine)).toHaveTextContent(
      "Using the phone's own mic. A lapel mic is much better.",
    );
    expect(screen.getByTestId(talkTestIds.micLineTips)).toBeOnTheScreen();
  });

  it('MicPicker_WhenPhoneIsChosenWhileAnExternalMicIsConnected_ShouldShowOrangeLine', async () => {
    await renderScreen(
      <MicPicker {...props({ microphone: { name: 'This phone', kind: 'phone' } })} />,
    );
    expect(screen.getByTestId(talkTestIds.micLine)).toHaveTextContent(/^Using the phone's own mic/);
  });

  it('MicPicker_WhenExternalMicInUse_ShouldShowGreenLine', async () => {
    await renderScreen(<MicPicker {...props()} />);
    expect(screen.getByTestId(talkTestIds.micLine)).toHaveTextContent('An external mic');
    expect(screen.queryByTestId(talkTestIds.micLineTips)).toBeNull();
  });

  it('MicPicker_WhenTipsTapped_ShouldReopenTheTip', async () => {
    const onTips = jest.fn();
    await renderScreen(<MicPicker {...props({ microphones: [PHONE], onTips })} />);
    await fireEvent.press(screen.getByTestId(talkTestIds.micLineTips));
    expect(onTips).toHaveBeenCalledTimes(1);
  });
});
