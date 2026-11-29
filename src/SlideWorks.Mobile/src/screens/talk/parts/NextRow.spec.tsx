import { screen } from '@testing-library/react-native';
import { Text } from 'react-native';
import { renderScreen } from '../../../test-support/renderScreen';
import { talkTestIds } from '../testIds';
import { Notes } from './Notes';
import { NextRow } from './NextRow';

describe('NextRow and Notes', () => {
  it('NextRow_WhenNotLast_ShouldShowThePictureAndHeadline', async () => {
    await renderScreen(
      <NextRow
        picture={<Text testID={talkTestIds.nextPicture}>pic</Text>}
        headline="Slice it"
        last={false}
      />,
    );
    expect(screen.getByTestId(talkTestIds.nextHeadline)).toHaveTextContent('Slice it');
    expect(screen.getByTestId(talkTestIds.nextPicture)).toBeOnTheScreen();
  });

  it('NextRow_WhenLast_ShouldNotShowAPicture', async () => {
    await renderScreen(
      <NextRow picture={<Text testID={talkTestIds.nextPicture}>pic</Text>} headline={null} last />,
    );
    expect(screen.queryByTestId(talkTestIds.nextPicture)).toBeNull();
  });

  it('Notes_WhenTheSlideHasNotes_ShouldShowThem', async () => {
    await renderScreen(<Notes notes="Say the thing." />);
    expect(screen.getByTestId(talkTestIds.notes)).toHaveTextContent(/Say the thing/);
  });
});
