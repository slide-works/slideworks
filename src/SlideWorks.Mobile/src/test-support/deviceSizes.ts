// Window sizes and safe areas of the devices the layouts are checked at (C2). dp/pt, from the vendors' published sizes
// (design notes); `phone` is the 390×844 notched phone every spec has always used.
export type DeviceName =
  | 'phone'
  | 'iPhoneSE'
  | 'duoCover'
  | 'duoOpen'
  | 'duoUpright'
  | 'foldCover'
  | 'foldUpright'
  | 'foldWide';

export type DeviceSize = {
  frame: { x: number; y: number; width: number; height: number };
  insets: { top: number; left: number; right: number; bottom: number };
};

function at(width: number, height: number, insets: Partial<DeviceSize['insets']> = {}): DeviceSize {
  return {
    frame: { x: 0, y: 0, width, height },
    insets: { top: 0, left: 0, right: 0, bottom: 0, ...insets },
  };
}

// TODO: the Duo's cover and open inner screens put the status column on the right edge, so their right insets are non-zero
// and their top insets small. The values here are illustrative; the device check replaces them with measured ones.
export const DEVICE_SIZES: Record<DeviceName, DeviceSize> = {
  phone: at(390, 844, { top: 47, bottom: 34 }),
  iPhoneSE: at(375, 667, { top: 20 }),
  duoCover: at(466, 678, { top: 8, right: 24, bottom: 21 }),
  duoOpen: at(890, 626, { top: 8, right: 24, bottom: 21 }),
  duoUpright: at(626, 890, { top: 24, bottom: 21 }),
  foldCover: at(475, 751, { top: 32, bottom: 24 }),
  foldUpright: at(770, 1020, { top: 32, bottom: 24 }),
  foldWide: at(1020, 770, { top: 32, bottom: 24 }),
};
