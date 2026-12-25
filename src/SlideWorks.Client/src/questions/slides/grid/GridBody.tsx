import type { QuestionBodyProps } from '../bodies';

// The 2x2 grid slide's body with no live data: the two axes with the labels of their ends, and the ideas, numbered in
// written order.
// TODO: the grid's averages and answers replace this body.
export function GridBody({ slots }: QuestionBodyProps<'grid'>) {
  const [left, right] = slots.x;
  const [bottom, top] = slots.y;
  return (
    <div className="flex h-full min-h-0 items-stretch gap-16 text-[22px] leading-[1.2] [overflow-wrap:anywhere]">
      <div className="flex w-[640px] min-h-0 shrink-0 flex-col gap-2">
        <span dir="auto" className="text-center">
          {top}
        </span>
        <div aria-hidden="true" className="relative min-h-0 flex-1 border-2 border-current">
          <i className="absolute inset-y-0 left-1/2 border-l border-current" />
          <i className="absolute inset-x-0 top-1/2 border-t border-current" />
        </div>
        <span dir="auto" className="text-center">
          {bottom}
        </span>
        <p className="flex justify-between gap-8">
          <span dir="auto">{left}</span>
          <span dir="auto">{right}</span>
        </p>
      </div>
      <ol className="flex min-w-0 flex-1 list-inside list-decimal flex-col justify-center gap-2">
        {slots.items.map((item, index) => (
          <li key={index} dir="auto">
            {item}
          </li>
        ))}
      </ol>
    </div>
  );
}
