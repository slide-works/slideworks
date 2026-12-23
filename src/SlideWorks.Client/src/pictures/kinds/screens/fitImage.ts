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
