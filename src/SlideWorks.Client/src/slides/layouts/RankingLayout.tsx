import { SlideHeading } from '../blocks/SlideHeading';
import type { LayoutProps } from '../slots';

// The ranking slide: the question and the items to put in order.
// TODO: the question frame replaces this body.
export function RankingLayout({ slots }: LayoutProps<'ranking'>) {
  return (
    <div data-testid="layout-ranking" className="sw-layout">
      <SlideHeading layout="ranking" headline={slots.question} />
      <div className="sw-body">
        <ul className="text-[26px] leading-[1.25] [overflow-wrap:anywhere]">
          {slots.items.map((text, index) => (
            <li key={index} dir="auto">
              {text}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
