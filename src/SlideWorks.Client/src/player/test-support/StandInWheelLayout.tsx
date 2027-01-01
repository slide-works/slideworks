import type { LayoutProps } from '../../slides/slots';
import { useSlideWheel } from '../../wheel/useSlideWheel';
import { useSpin } from '../../wheel/useSpin';
import { WheelSourceContext } from '../../wheel/WheelSource';
import { useContext } from 'react';

// Test only: a wheel layout that stands in for the drawing, so player tests can see the wheel a slide is given and click
// it. As C8 says of the real one, it has data-wheel-spin where the source has spin, and it is not a button. It lies in
// the stage's left third.
export function StandInWheelLayout({ slots }: LayoutProps<'wheel'>) {
  const wheel = useSlideWheel();
  const spin = useContext(WheelSourceContext)?.spin;
  const { spinning } = useSpin(wheel);
  return (
    <div
      data-testid="stand-in-wheel"
      data-wheel-spin={spin ? '' : undefined}
      className="absolute top-20 left-20 h-[900px] w-[400px] bg-slate-700 p-6 text-5xl text-white"
      onClick={spin}
    >
      <p>{slots.headline}</p>
      <p data-testid="stand-in-result">
        {!wheel ? 'Not spun' : spinning ? 'Spinning' : (wheel.last?.name ?? 'Not spun')}
      </p>
    </div>
  );
}
