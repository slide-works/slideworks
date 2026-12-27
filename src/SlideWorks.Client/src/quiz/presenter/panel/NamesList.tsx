import { useLayoutEffect, useRef, useState } from 'react';
import { usePresenterTablet } from '../../../presentation/presenter/presenterLayout';
import { QUIZ_NAMES_FAILED } from '../quizMessages';
import { GUARD_MS } from '../useQuizControl';
import { useQuizNames } from '../useQuizNames';

export type NamesTestIds = { player: string; remove: string; playersMore: string };

// The names, each with its ✕, which gives that person a suggested one in its place (SW-11 C13). On the start screen
// and behind NamesToggle. While the pointer or focus is in the list newcomers wait, so no name moves under a press.
// A list that loses the name focus was on takes the focus itself.
export function NamesList({
  deckId,
  slide,
  count,
  wall,
  busy,
  onRename,
  testIds,
}: {
  deckId: string;
  slide: number;
  // The players with a name.
  count: number;
  // The view's newest names.
  wall: readonly string[];
  busy: boolean;
  onRename(player: string): Promise<boolean>;
  testIds: Readonly<NamesTestIds>;
}) {
  const tablet = usePresenterTablet() !== null;
  const { list, failed, reread } = useQuizNames(deckId, slide, count, wall.join('\n'));
  const root = useRef<HTMLDivElement>(null);
  const focused = useRef<string | null>(null);
  useLayoutEffect(() => {
    if (focused.current === null || list === null) return;
    if (list.players.some((player) => player.player === focused.current)) return;
    focused.current = null;
    if (document.activeElement === document.body) root.current?.focus();
  }, [list]);

  const [pointerIn, setPointerIn] = useState(false);
  const [focusIn, setFocusIn] = useState(false);
  // The players listed when the pointer or focus came in; others wait until both have left.
  const [holding, setHolding] = useState<ReadonlySet<string> | null>(null);
  const inside = pointerIn || focusIn;
  if (inside && holding === null && list !== null && list.players.length > 0)
    setHolding(new Set(list.players.map((player) => player.player)));
  if (!inside && holding !== null) setHolding(null);
  const players = list?.players.filter(({ player }) => holding?.has(player) ?? true);

  // The players whose ✕ was pressed just now.
  const taken = useRef(new Set<string>());
  const remove = async (player: string) => {
    // A second press on the same ✕ would take the new name away too.
    if (taken.current.has(player)) return;
    taken.current.add(player);
    setTimeout(() => taken.current.delete(player), GUARD_MS);
    if (await onRename(player)) reread();
  };

  return (
    <div className="grid min-w-0 gap-2">
      <p className="text-xs text-[#94a3b8]">
        Remove a name and that person gets a suggested one instead.
      </p>
      {failed && (
        <p role="alert" className="text-xs text-[#fca5a5]">
          {QUIZ_NAMES_FAILED}
        </p>
      )}
      <div
        ref={root}
        role="group"
        aria-label="Names"
        tabIndex={-1}
        onPointerEnter={() => setPointerIn(true)}
        onPointerLeave={() => setPointerIn(false)}
        onFocus={() => setFocusIn(true)}
        onBlur={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget)) setFocusIn(false);
        }}
        // On a tablet the panel's own box scrolls, so the list doesn't scroll inside it.
        className={`min-w-0 p-1 outline-none focus-visible:outline-2 focus-visible:outline-indigo-300 ${tablet ? '' : 'max-h-56 overflow-y-auto'}`}
      >
        {list !== null && list.players.length === 0 && (
          <p className="text-xs text-[#94a3b8] italic">Nobody has a name yet.</p>
        )}
        <ul className="flex flex-wrap gap-1.5">
          {players?.map(({ player, name }) => (
            <li
              key={player}
              data-testid={testIds.player}
              className="flex max-w-full min-w-0 items-center gap-1 rounded-full bg-white/10 py-0.5 pr-0.5 pl-2.5 text-xs forced-colors:border forced-colors:border-[CanvasText]"
            >
              <span
                dir="auto"
                className={`min-w-0 ${tablet ? 'wrap-anywhere' : 'truncate'}`}
                title={name}
              >
                {name}
              </span>
              <button
                type="button"
                data-testid={testIds.remove}
                aria-label={`Remove the name ${name}`}
                aria-disabled={busy || undefined}
                className="size-6 shrink-0 rounded-full text-[#94a3b8] hover:bg-white/10 hover:text-slate-100 focus-visible:outline-2 focus-visible:outline-indigo-300 aria-disabled:opacity-60"
                onFocus={() => {
                  focused.current = player;
                }}
                // Not when the button goes: the name it was is what the list then takes the focus for.
                onBlur={(event) => {
                  if (event.target.isConnected) focused.current = null;
                }}
                // A held Enter is one press.
                onKeyDown={(event) => {
                  if (event.repeat) event.preventDefault();
                }}
                // A double click's second would take the new name away too.
                onClick={(event) => {
                  if (event.detail <= 1) void remove(player);
                }}
              >
                ✕
              </button>
            </li>
          ))}
        </ul>
        {list !== null && list.more > 0 && (
          <p data-testid={testIds.playersMore} className="pt-1.5 text-xs text-[#94a3b8]">
            and {list.more} more
          </p>
        )}
      </div>
    </div>
  );
}
