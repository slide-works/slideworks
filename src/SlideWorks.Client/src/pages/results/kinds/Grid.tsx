import { useLayoutEffect, useRef, useState } from 'react';
import { RESULTS_TEST_IDS as IDS } from '../testIds';
import type { KindProps } from '../types';
import { layDiscs, placesOf, placeWords } from './places';

const percent = (share: number) => `${share * 100}%`;

// An axis end's label, with an arrow that says which way it lies. Nothing for an end with no label.
function End({ text, arrow }: { text: string; arrow: '↑' | '↓' | '←' | '→' }) {
  if (text === '') return null;
  const mark = <span aria-hidden="true">{arrow}</span>;
  return (
    <span className="min-w-0 wrap-anywhere">
      {/* No break between the arrow and its label. */}
      {arrow !== '→' && <>{mark}&nbsp;</>}
      <bdi>{text}</bdi>
      {arrow === '→' && <>&nbsp;{mark}</>}
    </span>
  );
}

// The sizes the dots are laid out by, in px: the frame's width, its usual height and a dot's drawn width. Zero until
// they are measured. All follow the text's size.
function useDrawnSizes() {
  const frame = useRef<HTMLDivElement>(null);
  const usual = useRef<HTMLSpanElement>(null);
  const [sizes, setSizes] = useState({ width: 0, height: 0, disc: 0 });

  useLayoutEffect(() => {
    const box = frame.current!;
    const measure = () => {
      const discs = [...box.querySelectorAll<HTMLElement>('[data-disc]')];
      const next = {
        width: box.clientWidth,
        height: usual.current!.offsetHeight,
        disc: Math.max(0, ...discs.map((disc) => disc.offsetWidth)),
      };
      setSizes((now) =>
        now.width === next.width && now.height === next.height && now.disc === next.disc
          ? now
          : next,
      );
    };
    measure();
    const resized = new ResizeObserver(measure);
    for (const each of [box, usual.current!, ...box.querySelectorAll('[data-disc]')]) {
      resized.observe(each);
    }
    return () => resized.disconnect();
  });

  return { frame, usual, sizes };
}

// Each idea's average place, as the grid slide draws it: a numbered dot for each, and under the drawing the list that
// names the numbers. A dot that had to move off its true spot has a line back to it (SW-12 D21).
export function Grid({ answers }: KindProps<'grid'>) {
  const { frame, usual, sizes } = useDrawnSizes();
  const places = placesOf(answers);
  const laid =
    sizes.width > 0 && sizes.disc > 0
      ? layDiscs(places, sizes.disc, sizes.width, sizes.height)
      : null;
  // The ideas nobody placed come last.
  const listed = [...answers.items.keys()].sort(
    (a, b) => Number(places[a] === null) - Number(places[b] === null),
  );

  return (
    <div data-testid={IDS.grid} className="grid grid-cols-1 gap-1 text-meta">
      <p className="flex justify-center text-center text-ink-muted">
        <End text={answers.y[1]} arrow="↑" />
      </p>
      <div
        ref={frame}
        aria-hidden="true"
        data-frame=""
        className="relative box-content h-50 rounded-sm border border-edge"
        style={laid ? { height: laid.height } : undefined}
      >
        <span ref={usual} className="invisible absolute h-50" />
        <span className="absolute inset-y-0 left-1/2 border-l border-edge" />
        <span className="absolute inset-x-0 top-1/2 border-t border-edge" />
        {laid && (
          <svg className="absolute inset-0 size-full stroke-ink">
            {laid.discs.map((disc, item) => {
              const spot = laid.spots[item];
              return disc === null || disc === spot ? null : (
                <line key={item} x1={spot!.x} y1={spot!.y} x2={disc.x} y2={disc.y} />
              );
            })}
          </svg>
        )}
        {laid?.discs.map((disc, item) => {
          const spot = laid.spots[item];
          return disc === null || disc === spot ? null : (
            <span
              key={item}
              data-spot={item}
              className="absolute size-[6px] -translate-1/2 rounded-full bg-ink"
              style={{ left: spot!.x, top: spot!.y }}
            />
          );
        })}
        {places.map((place, item) =>
          place === null ? null : (
            <span
              key={item}
              data-disc={item}
              data-testid={IDS.gridDot}
              className="absolute grid size-[1.75em] -translate-1/2 place-items-center rounded-full bg-accent leading-none font-semibold text-panel"
              style={{
                left: laid ? laid.discs[item]!.x : percent(place.left),
                top: laid ? laid.discs[item]!.y : percent(place.top),
              }}
            >
              {item + 1}
            </span>
          ),
        )}
      </div>
      <p className="flex flex-wrap justify-between gap-x-3 text-ink-muted">
        <End text={answers.x[0]} arrow="←" />
        <span className="ml-auto flex min-w-0">
          <End text={answers.x[1]} arrow="→" />
        </span>
      </p>
      <p className="flex justify-center text-center text-ink-muted">
        <End text={answers.y[0]} arrow="↓" />
      </p>
      <ol aria-label="Where each idea is">
        {listed.map((index) => (
          <li key={index} data-testid={IDS.gridItem} className="wrap-anywhere text-ink-muted">
            {index + 1}. <bdi className="text-ink">{answers.items[index].text}</bdi>:{' '}
            {placeWords(answers.items[index], answers)}
          </li>
        ))}
      </ol>
    </div>
  );
}
