import type { PinResults } from '../../types';

export type PinDot = PinResults['dots'][number];

// The heat's colours, the same for every deck (SW-1794): the map lies on the picture, whose brightness has nothing to do
// with the deck's palette, and a palette with a red or orange accent would draw one pin in the colours of a crowd.
const COOL = [47, 91, 234];
const WARM = [234, 88, 12];
const HOT = [220, 38, 38];
// Where each colour stands on the way from no heat to the hottest. One pin never gets past the first third.
const RAMP = [
  { at: 1 / 3, colour: COOL },
  { at: 0.55, colour: WARM },
  { at: 0.9, colour: HOT },
];
// Above one pin the way up is gentler than the count, so a second crowd warms up beside a much larger one.
const CURVE = 0.6;
// The canvas has about this many pixels squared whatever the picture's shape, so a pin is as large on a tall picture
// as on a wide one of the same area.
const SIDE = 400;
// How far a pin's heat reaches, in canvas pixels.
const REACH = 30;
// The fewest pins on one spot that draw it as hot as it gets. A smaller busiest spot stays cooler, so one pin never
// looks like a crowd.
const CROWD = 3;
// The heat (in pins) where the colour starts, and where the pale halo around it starts to fade in. The halo is what
// stands out on a dark picture, the colour on a light one.
const HALO = 0.04;
const FILL = 0.28;
const SOFT = 0.07;
const HALO_ALPHA = 0.65;
// From one pin among many to the busiest spot: more pins are more opaque, so it doesn't rest on colour alone.
const COOLEST_ALPHA = 0.45;
const HOTTEST_ALPHA = 0.8;
// How much of that is left where the colour starts, fading in to all of it at one pin's middle.
const EDGE_ALPHA = 0.6;
// Heat over more than this part of the picture starts to thin the colour, by up to VEIL_LOSS when it covers it all, so
// pins spread all over don't hide what they are on.
const VEIL_FROM = 0.4;
const VEIL_LOSS = 0.4;

export function heatSize(ratio: number) {
  return {
    width: Math.max(1, Math.round(SIDE * Math.sqrt(ratio))),
    height: Math.max(1, Math.round(SIDE / Math.sqrt(ratio))),
  };
}

// The heat at every pixel, in pins: 1 at the middle of one pin, fading to nothing at REACH. The dots are added in one
// order, so the order they arrive in changes nothing.
function heatOf(dots: PinDot[], width: number, height: number) {
  const heat = new Float64Array(width * height);
  const ordered = [...dots].sort((a, b) => a[1] - b[1] || a[0] - b[0] || a[2] - b[2]);
  for (const [x, y, count] of ordered) {
    const cx = (x / 1000) * width;
    const cy = (y / 1000) * height;
    const right = Math.min(width - 1, Math.ceil(cx + REACH));
    const bottom = Math.min(height - 1, Math.ceil(cy + REACH));
    for (let row = Math.max(0, Math.floor(cy - REACH)); row <= bottom; row++) {
      for (let column = Math.max(0, Math.floor(cx - REACH)); column <= right; column++) {
        const near = 1 - ((column + 0.5 - cx) ** 2 + (row + 0.5 - cy) ** 2) / REACH ** 2;
        if (near > 0) heat[row * width + column] += count * near * near;
      }
    }
  }
  return heat;
}

const clamp = (value: number) => Math.min(1, Math.max(0, value));

// How far up the scale a spot with this heat is, 0 to 1, where `top` pins are the hottest. Up to one pin it is that pin's
// share of `top`, so one pin stays in the first third; above it, the rest of the way along the curve, with no jump.
function levelOf(value: number, top: number) {
  if (value <= 1) return value / top;
  return 1 / top + (1 - 1 / top) * ((value - 1) / (top - 1)) ** CURVE;
}

// The ramp's colour at `level`, blended between its two neighbours.
function colourAt(level: number) {
  const next = RAMP.findIndex((stop) => level <= stop.at);
  if (next === 0) return RAMP[0].colour;
  if (next < 0) return RAMP[RAMP.length - 1].colour;
  const [from, to] = [RAMP[next - 1], RAMP[next]];
  const along = (level - from.at) / (to.at - from.at);
  return from.colour.map((channel, i) => channel + (to.colour[i] - channel) * along);
}

// Fills `pixels` (RGBA, width × height) with the heat map.
export function paintHeat(
  pixels: Uint8ClampedArray,
  dots: PinDot[],
  { width, height }: { width: number; height: number },
) {
  const heat = heatOf(dots, width, height);
  const top = heat.reduce((most, value) => Math.max(most, value), CROWD);
  const covered = heat.reduce((sum, value) => sum + (value > FILL ? 1 : 0), 0) / heat.length;
  const veil = 1 - VEIL_LOSS * clamp((covered - VEIL_FROM) / (1 - VEIL_FROM));
  heat.forEach((value, index) => {
    const halo = clamp((value - HALO) / (FILL - HALO));
    if (halo === 0) return;
    const level = levelOf(value, top);
    const colour = colourAt(level);
    // A short slope into the colour, so its edge isn't jagged.
    const filled = clamp((value - FILL) / (2 * SOFT) + 0.5);
    for (let channel = 0; channel < 3; channel++) {
      pixels[4 * index + channel] = 255 + (colour[channel] - 255) * filled;
    }
    const soft = EDGE_ALPHA + (1 - EDGE_ALPHA) * Math.min(1, value);
    const alpha = (COOLEST_ALPHA + (HOTTEST_ALPHA - COOLEST_ALPHA) * level) * soft * veil;
    pixels[4 * index + 3] = 255 * (HALO_ALPHA * halo * (1 - filled) + alpha * filled);
  });
}
