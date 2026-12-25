// A spot on a pad, each axis a whole number from 0 to PAD_MAX. x runs from the left.
export type PadPoint = { x: number; y: number };

export const PAD_MAX = 1000;
export const PAD_MIDDLE: PadPoint = { x: PAD_MAX / 2, y: PAD_MAX / 2 };

export const onPad = (value: number) => Math.min(PAD_MAX, Math.max(0, Math.round(value)));
