import { SlideHeading } from '../blocks/SlideHeading';
import type { LayoutProps } from '../slots';

// The 100 points slide: the question and the options to split the points between.
// TODO: the question frame replaces this body.
export function PointsLayout({ slots }: LayoutProps<'points'>) {
  return (
    <div data-testid="layout-points" className="sw-layout">
      <SlideHeading layout="points" headline={slots.question} />
      <div className="sw-body">
        <ul className="text-[26px] leading-[1.25] [overflow-wrap:anywhere]">
          {slots.options.map((text, index) => (
            <li key={index} dir="auto">
              {text}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
