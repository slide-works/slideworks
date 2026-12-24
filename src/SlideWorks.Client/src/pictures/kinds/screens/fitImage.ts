// How a screenshot is placed in a box (SW-1649): whole, never stretched, never cropped, and never drawn larger than its
// own pixels at 2x. The picture is saved at twice its size, so one image pixel is half a picture pixel.
export const MAX_SCALE = 0.5;

export type Size = { width: number; height: number };

export function fitImage(natural: Size, box: Size): Size {
  if (box.width <= 0 || box.height <= 0) return { width: 0, height: 0 };
  const scale = Math.min(box.width / natural.width, box.height / natural.height, MAX_SCALE);
  // Rounded down, so the image is never a part of a pixel past its own pixels or its box.
  return { width: Math.floor(natural.width * scale), height: Math.floor(natural.height * scale) };
}

// A screenshot under this many px on a side has nothing to read at half its size: it is refused, not drawn.
export const MIN_SIDE = 160;

// Why a screenshot is refused as too small, in the words of the other image refusals, or nothing.
export function tooSmall(name: string, size: Size): string | undefined {
  return size.width < MIN_SIDE || size.height < MIN_SIDE
    ? `images: "${name}" is too small to show (${size.width}x${size.height}): use one at least ${MIN_SIDE} px on each side`
    : undefined;
}
