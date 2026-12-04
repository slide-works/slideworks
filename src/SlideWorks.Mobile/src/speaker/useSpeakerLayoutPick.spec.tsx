import { act, screen } from '@testing-library/react-native';
import { Text } from 'react-native';
import { renderScreen } from '../test-support/renderScreen';
import { SPEAKER_LAYOUT_KEY, useSpeakerLayoutPick } from './useSpeakerLayoutPick';

let latest: ReturnType<typeof useSpeakerLayoutPick>;
function Probe({ id }: { id: string }) {
  const { pick, setPick } = useSpeakerLayoutPick();
  if (id === 'a') latest = { pick, setPick };
  return <Text testID={id}>{pick}</Text>;
}

describe('useSpeakerLayoutPick', () => {
  it('useSpeakerLayoutPick_WhenNothingStored_ShouldBePresenter', async () => {
    await renderScreen(<Probe id="a" />);
    expect(screen.getByTestId('a')).toHaveTextContent('presenter');
  });

  it('useSpeakerLayoutPick_WhenPicked_ShouldKeepItInKv', async () => {
    const { runtime } = await renderScreen(<Probe id="a" />);
    await act(async () => latest.setPick('phone'));
    expect(screen.getByTestId('a')).toHaveTextContent('phone');
    expect(runtime.kv.getItem(SPEAKER_LAYOUT_KEY)).toBe('phone');
  });

  it('useSpeakerLayoutPick_WhenStoredValueUnknown_ShouldBePresenter', async () => {
    // The kv is the in-memory mock, shared by every render; seed it before the first read.
    const { runtime } = await renderScreen(<Text>seed</Text>);
    runtime.kv.setItem(SPEAKER_LAYOUT_KEY, 'tablet');
    await renderScreen(<Probe id="a" />);
    expect(screen.getByTestId('a')).toHaveTextContent('presenter');
  });

  it('useSpeakerLayoutPick_WhenWriteThrows_ShouldApplyUntilRestart', async () => {
    const { runtime } = await renderScreen(<Probe id="a" />);
    const set = jest.spyOn(runtime.kv, 'setItem').mockImplementation(() => {
      throw new Error('disk full');
    });
    await act(async () => latest.setPick('phone'));
    expect(screen.getByTestId('a')).toHaveTextContent('phone');
    set.mockRestore();
    expect(runtime.kv.getItem(SPEAKER_LAYOUT_KEY)).not.toBe('phone');
  });

  it('useSpeakerLayoutPick_WhenPickedInOneCaller_ShouldUpdateTheOther', async () => {
    await renderScreen(
      <>
        <Probe id="a" />
        <Probe id="b" />
      </>,
    );
    await act(async () => latest.setPick('phone'));
    expect(screen.getByTestId('b')).toHaveTextContent('phone');
  });
});
