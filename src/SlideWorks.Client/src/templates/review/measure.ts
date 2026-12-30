// What the review page and the server's check (/render/layout) both do with a layout's renders, so an
// agent reads the findings the owner would.
import type { CustomLayoutSurface } from '../../slides/custom/layoutTree';
import { gradientTextsOf } from './contrast';
import type { ReviewRender } from './testIds';
import { undrawnOf } from './undrawn';

// What the browser found in a layout's renders: how far the maximum leaves the safe area, the text
// that did not pass contrast on light and on dark, and how many texts sit on a gradient. A render
// that was missing or not drawn is a finding too (`undrawn`, and `notDrawn` at the same index says
// which): it can never read as a pass.
export type MeasuredRenders<Overflow, Contrast> = {
  overflow: Overflow[];
  light: Contrast[];
  dark: Contrast[];
  gradients: number;
  undrawn: string[];
  notDrawn: ReviewRender[];
};

// A dark-only layout's sample is drawn dark, so it is the dark render and there is no light one.
export const onLight = (surface: CustomLayoutSurface) => surface !== 'dark';
export const onDark = (surface: CustomLayoutSurface) => surface !== 'light';

export function measureRenders<Overflow, Contrast>(
  surface: CustomLayoutSurface,
  frameOf: (render: ReviewRender) => HTMLElement | null,
  measureOverflow: (frame: HTMLElement) => Overflow[],
  measureContrast: (frame: HTMLElement) => Contrast[],
): MeasuredRenders<Overflow, Contrast> {
  const either = surface === 'either';
  const undrawn: string[] = [];
  const notDrawn: ReviewRender[] = [];
  // A render that cannot be measured is reported, and measured as nothing.
  const drawn = (what: ReviewRender): HTMLElement | null => {
    const frame = frameOf(what);
    const why = undrawnOf(frame, what);
    if (why === null) return frame;
    undrawn.push(why);
    notDrawn.push(what);
    return null;
  };
  const maximum = drawn('maximum');
  const sample = drawn('sample');
  const dark = either ? drawn('dark') : null;
  const light = onLight(surface) ? sample : null;
  const night = either ? dark : onDark(surface) ? sample : null;
  return {
    overflow: maximum === null ? [] : measureOverflow(maximum),
    light: light === null ? [] : measureContrast(light),
    dark: night === null ? [] : measureContrast(night),
    gradients: [sample, dark].reduce(
      (total, frame) => total + (frame === null ? 0 : gradientTextsOf(frame)),
      0,
    ),
    undrawn,
    notDrawn,
  };
}
