import { useLayoutEffect, useRef } from 'react';
import { heatSize, paintHeat, type PinDot } from './heat';
import styles from './PinBody.module.css';
import { PIN_SLIDE_TEST_IDS as IDS } from './testIds';

// The heat map over the picture: a canvas, so it is one bitmap in a PDF and needs no SVG filter. `ratio` is the
// picture's width over its height.
export function HeatMap({ dots, ratio }: { dots: PinDot[]; ratio: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const { width, height } = heatSize(ratio);
  useLayoutEffect(() => {
    const context = ref.current!.getContext('2d')!;
    const image = context.createImageData(width, height);
    paintHeat(image.data, dots, { width, height });
    context.putImageData(image, 0, 0);
  }, [dots, width, height]);
  return (
    <canvas
      ref={ref}
      data-testid={IDS.heat}
      className={styles.heat}
      width={width}
      height={height}
      aria-hidden="true"
    />
  );
}
