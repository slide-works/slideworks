import { Text } from 'react-native';
import { DEVICE_SIZES, type DeviceName } from '../test-support/deviceSizes';
import { renderScreen, setWindowSize } from '../test-support/renderScreen';
import { act } from '@testing-library/react-native';
import { useLayoutSize, type LayoutSize } from './useLayoutSize';

let latest: LayoutSize;
function Probe() {
  latest = useLayoutSize();
  return <Text>probe</Text>;
}

const expected: Record<DeviceName, [number, number, boolean, boolean, boolean]> = {
  phone: [390, 844, false, false, false],
  iPhoneSE: [375, 667, false, false, true],
  duoCover: [466, 678, false, false, true],
  duoOpen: [890, 626, true, true, true],
  duoUpright: [626, 890, true, false, false],
  foldCover: [475, 751, false, false, true],
  foldUpright: [770, 1020, true, false, false],
  foldWide: [1020, 770, true, true, true],
};

describe('useLayoutSize', () => {
  it.each(Object.keys(expected) as DeviceName[])(
    'useLayoutSize_WhenEachDevice_ShouldReportItsSize (%s)',
    async (device) => {
      await renderScreen(<Probe />, { device });
      const [width, height, unfolded, wide, short] = expected[device];
      expect(latest).toEqual({ width, height, unfolded, wide, short });
      expect(DEVICE_SIZES[device].frame).toMatchObject({ width, height });
    },
  );

  it('useLayoutSize_WhenWindowChanges_ShouldRerenderWithNewSize', async () => {
    const screen = await renderScreen(<Probe />, { device: 'duoCover' });
    expect(latest.unfolded).toBe(false);
    await screen.rerenderAt('duoOpen');
    expect(latest).toMatchObject({ width: 890, height: 626, unfolded: true, wide: true });
    await screen.rerenderAt('foldUpright');
    expect(latest).toMatchObject({ unfolded: true, wide: false, short: false });
  });

  describe('boundaries', () => {
    async function at(width: number, height: number) {
      await renderScreen(<Probe />);
      await act(async () => {
        setWindowSize(width, height);
      });
    }

    it('useLayoutSize_WhenShortSideIs599_ShouldNotBeUnfolded', async () => {
      await at(599, 900);
      expect(latest.unfolded).toBe(false);
    });

    it('useLayoutSize_WhenShortSideIs600_ShouldBeUnfolded', async () => {
      await at(600, 900);
      expect(latest.unfolded).toBe(true);
    });

    it('useLayoutSize_WhenHeightIs800_ShouldNotBeShort', async () => {
      await at(400, 800);
      expect(latest.short).toBe(false);
      await at(400, 799);
      expect(latest.short).toBe(true);
    });

    it('useLayoutSize_WhenSquare_ShouldNotBeWide', async () => {
      await at(700, 700);
      expect(latest.wide).toBe(false);
    });
  });
});
