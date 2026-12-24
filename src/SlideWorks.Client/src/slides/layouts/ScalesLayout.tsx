import { SlideHeading } from '../blocks/SlideHeading';
import type { LayoutProps } from '../slots';

// The scales slide: the question, its statements and the names of the two ends.
// TODO: the question frame replaces this body.
export function ScalesLayout({ slots }: LayoutProps<'scales'>) {
  return (
    <div data-testid="layout-scales" className="sw-layout">
      <SlideHeading layout="scales" headline={slots.question} />
      <div className="sw-body">
        <ul className="text-[26px] leading-[1.25] [overflow-wrap:anywhere]">
          {slots.statements.map((text, index) => (
            <li key={index} dir="auto">
              {text}
            </li>
          ))}
        </ul>
        <p className="flex justify-between gap-8 text-[24px]">
          <span>{slots.minLabel}</span>
          <span>{slots.maxLabel}</span>
        </p>
      </div>
    </div>
  );
}
