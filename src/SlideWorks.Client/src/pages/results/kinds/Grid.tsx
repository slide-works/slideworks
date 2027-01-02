import { useLayoutEffect, useRef } from 'react';
import { RESULTS_TEST_IDS as IDS } from '../testIds';
import type { KindProps } from '../types';
import { clearTop, placesOf, placeWords, type Box, type Place } from './places';

// Dots this close, as a share of the drawing, take one number mark between them.
const ONE_MARK = 0.12;
// Half the room a dot takes, in px.
const DOT = 7;

const percent = (share: number) => `${share * 100}%`;
const near = (a: Place, b: Place) =>
  Math.abs(a.left - b.left) < ONE_MARK && Math.abs(a.top - b.top) < ONE_MARK;

// Puts each name beside its dot, moved up or down until it covers no other name or dot.
function layNames(plot: HTMLElement, places: (Place | null)[]) {
  const frame = plot.getBoundingClientRect();
  const { width, height } = frame;
  const taken: Box[] = places.flatMap((place) =>
    place
      ? [
          {
            left: place.left * width - DOT,
            top: place.top * height - DOT,
            width: 2 * DOT,
            height: 2 * DOT,
          },
        ]
      : [],
  );
  for (const name of plot.querySelectorAll<HTMLElement>('[data-item]')) {
    const place = places[Number(name.dataset.item)]!;
    const drawn = name.getBoundingClientRect();
    // Hidden where the card is too narrow for names.
    if (drawn.height === 0) continue;
    // A pixel more than its height, so that two names never touch.
    const box = {
      left: drawn.left - frame.left,
      top: place.top * height - drawn.height / 2,
      width: drawn.width,
      height: drawn.height + 1,
    };
    const top = clearTop(box, taken, height);
    name.style.top = `${top}px`;
    taken.push({ ...box, top });
  }
}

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

// Each idea's average place (T4 of the mock-up). The names stand beside the dots; where the card is too narrow for
// that, as with large text on a phone, the dots carry numbers and the list under the drawing names them. A screen
// reader gets the list either way.
export function Grid({ answers }: KindProps<'grid'>) {
  const plot = useRef<HTMLDivElement>(null);
  const places = placesOf(answers);

  useLayoutEffect(() => {
    const element = plot.current!;
    const lay = () => layNames(element, placesOf(answers));
    lay();
    const resized = new ResizeObserver(lay);
    // The names too: they change size when a font arrives.
    for (const each of [element, ...element.querySelectorAll('[data-item]')]) resized.observe(each);
    return () => resized.disconnect();
  }, [answers]);

  // The numbers of the ideas that share a mark, at the first of them.
  const marks = new Map<number, number[]>();
  places.forEach((place, item) => {
    if (!place) return;
    const first = [...marks.keys()].find((other) => near(places[other]!, place));
    if (first === undefined) marks.set(item, [item + 1]);
    else marks.get(first)!.push(item + 1);
  });

  return (
    <div data-testid={IDS.grid} className="@container grid grid-cols-1 gap-1 text-meta">
      <p className="flex justify-center text-center text-ink-muted">
        <End text={answers.y[1]} arrow="↑" />
      </p>
      <div aria-hidden="true" className="rounded-sm border border-edge p-3">
        <div ref={plot} className="relative h-44">
          <span className="absolute -inset-y-3 left-1/2 border-l border-edge" />
          <span className="absolute -inset-x-3 top-1/2 border-t border-edge" />
          {places.map((place, item) =>
            place === null ? null : (
              <span
                key={item}
                data-testid={IDS.gridDot}
                className="absolute size-3 -translate-1/2 rounded-full bg-accent @max-[18em]:size-auto @max-[18em]:bg-transparent"
                style={{ left: percent(place.left), top: percent(place.top) }}
              >
                {marks.has(item) && (
                  <span className="hidden rounded-full bg-accent px-[0.4em] font-semibold whitespace-nowrap text-panel @max-[18em]:block">
                    {marks.get(item)!.join(' ')}
                  </span>
                )}
              </span>
            ),
          )}
          {places.map((place, item) =>
            place === null ? null : (
              <span
                key={item}
                data-item={item}
                dir="auto"
                className={`absolute w-max leading-tight wrap-anywhere text-ink @max-[18em]:hidden ${place.left > 0.5 ? 'text-right' : ''}`}
                style={
                  place.left > 0.5
                    ? {
                        right: `calc(${percent(1 - place.left)} + 0.625rem)`,
                        maxWidth: `calc(${percent(place.left)} - 0.625rem)`,
                      }
                    : {
                        left: `calc(${percent(place.left)} + 0.625rem)`,
                        maxWidth: `calc(${percent(1 - place.left)} - 0.625rem)`,
                      }
                }
              >
                {answers.items[item].text}
              </span>
            ),
          )}
        </div>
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
        {answers.items.map((item, index) => (
          <li
            key={index}
            data-testid={IDS.gridItem}
            className={`wrap-anywhere text-ink-muted ${places[index] ? '@min-[18em]:sr-only' : ''}`}
          >
            {index + 1}. <bdi className="text-ink">{item.text}</bdi>: {placeWords(item, answers)}
          </li>
        ))}
      </ol>
    </div>
  );
}
