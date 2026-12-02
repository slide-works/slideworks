import { fireEvent, screen } from '@testing-library/react-native';
import { renderScreen } from '../../../test-support/renderScreen';
import { talkTestIds } from '../testIds';
import { MicPicker } from './MicPicker';
import type { MicPickerProps } from './props';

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
});
