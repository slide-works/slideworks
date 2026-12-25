import { useLayoutEffect, useRef } from 'react';
import { heatSize, paintHeat, type PinDot } from './heat';
import styles from './PinBody.module.css';
import { PIN_SLIDE_TEST_IDS as IDS } from './testIds';

// The colours from the coolest to the hottest: info for up to a third of the way, which is as far as one pin gets, then
// warn, then bad. A canvas gradient takes any CSS colour, as the palette writes it.
function rampOf([info, warn, bad]: string[]) {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 1;
  const context = canvas.getContext('2d', { willReadFrequently: true })!;
  const gradient = context.createLinearGradient(0, 0, 256, 0);
  gradient.addColorStop(0, info);
  gradient.addColorStop(1 / 3, info);
  gradient.addColorStop(0.55, warn);
  gradient.addColorStop(0.9, bad);
  context.fillStyle = gradient;
  context.fillRect(0, 0, 256, 1);
  return context.getImageData(0, 0, 256, 1).data;
}

// The heat map over the picture: a canvas, so it is one bitmap in a PDF and needs no SVG filter. `ratio` is the
// picture's width over its height.
export function HeatMap({ dots, ratio }: { dots: PinDot[]; ratio: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const drawn = useRef('');
  const size = heatSize(ratio);
  // After every render, since a change of the deck's look changes the colours and no prop of this.
  useLayoutEffect(() => {
    const canvas = ref.current!;
    const style = getComputedStyle(canvas);
    const colours = ['info', 'warn', 'bad'].map((name) => style.getPropertyValue(`--sw-${name}`));
    const picture = JSON.stringify([size, colours, dots]);
    if (picture === drawn.current) return;
    drawn.current = picture;
    const context = canvas.getContext('2d')!;
    const image = context.createImageData(size.width, size.height);
    paintHeat(image.data, dots, size, rampOf(colours));
    context.putImageData(image, 0, 0);
  });
  return (
    <canvas
      ref={ref}
      data-testid={IDS.heat}
      className={styles.heat}
      width={size.width}
      height={size.height}
      aria-hidden="true"
    />
  );
}
