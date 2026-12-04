import { fireEvent, screen } from '@testing-library/react-native';
import { renderScreen } from '../../../test-support/renderScreen';
import { talkTestIds } from '../testIds';
import { Notes } from './Notes';

const NOTES = 'Line one.\nLine two.\nLine three.\nLine four, only in the sheet.';

describe('Notes', () => {
  it.each(['duoCover', 'foldCover', 'iPhoneSE'] as const)(
    'Notes_WhenShortPhone_ShouldShowThreeLinesAndMore (%s)',
    async (device) => {
      await renderScreen(<Notes notes={NOTES} />, { device });
      expect(screen.getByTestId(talkTestIds.notes).props.numberOfLines).toBe(3);
      expect(screen.getByTestId(talkTestIds.notesMore)).toHaveTextContent('more');
    },
  );

  it('Notes_WhenMoreTapped_ShouldOpenTheWholeNotes', async () => {
    await renderScreen(<Notes notes={NOTES} />, { device: 'duoCover' });
    expect(screen.queryByTestId(`${talkTestIds.notesSheet}-title`)).toBeNull();
    await fireEvent.press(screen.getByTestId(talkTestIds.notesMore));
    expect(screen.getByTestId(`${talkTestIds.notesSheet}-title`)).toHaveTextContent('Notes');
    expect(screen.getByTestId(talkTestIds.notesSheet)).toHaveTextContent(/only in the sheet/);
  });

  it.each(['phone', 'duoOpen'] as const)(
    'Notes_WhenTallPhoneOrUnfolded_ShouldRenderAsBuilt (%s)',
    async (device) => {
      await renderScreen(<Notes notes={NOTES} />, { device });
      expect(screen.queryByTestId(talkTestIds.notesMore)).toBeNull();
      expect(screen.getByTestId(talkTestIds.notes)).toHaveTextContent(/only in the sheet/);
    },
  );

  it('Notes_WhenNoNotes_ShouldShowNoMore', async () => {
    await renderScreen(<Notes notes="" />, { device: 'duoCover' });
    expect(screen.getByTestId(talkTestIds.notes)).toHaveTextContent('No notes for this slide.');
    expect(screen.queryByTestId(talkTestIds.notesMore)).toBeNull();
  });
});
