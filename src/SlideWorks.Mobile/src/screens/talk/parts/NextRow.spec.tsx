import { screen } from '@testing-library/react-native';
import { StyleSheet, Text } from 'react-native';
import { renderScreen } from '../../../test-support/renderScreen';
import { talkTestIds } from '../testIds';
import { Notes } from './Notes';
import { NextRow } from './NextRow';

function pictureWidth(): number {
  const wrapper = screen.getByTestId(talkTestIds.nextPicture).parent;
  return StyleSheet.flatten(wrapper?.props.style).width;
}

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

  it('NextRow_WhenShortPhone_ShouldShowASmallerPicture', async () => {
    await renderScreen(
      <NextRow
        picture={<Text testID={talkTestIds.nextPicture}>pic</Text>}
        headline="x"
        last={false}
      />,
      { device: 'duoCover' },
    );
    expect(pictureWidth()).toBeLessThan(96);
  });

  it.each(['phone', 'duoOpen'] as const)(
    'NextRow_WhenTallPhoneOrUnfolded_ShouldShowThePictureAsBuilt (%s)',
    async (device) => {
      await renderScreen(
        <NextRow
          picture={<Text testID={talkTestIds.nextPicture}>pic</Text>}
          headline="x"
          last={false}
        />,
        { device },
      );
      expect(pictureWidth()).toBe(96);
    },
  );

  it('Notes_WhenTheSlideHasNotes_ShouldShowThem', async () => {
    await renderScreen(<Notes notes="Say the thing." />);
    expect(screen.getByTestId(talkTestIds.notes)).toHaveTextContent(/Say the thing/);
  });
});
