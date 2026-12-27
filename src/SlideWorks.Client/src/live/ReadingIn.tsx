import { HeadphonesIcon } from '../guest/listen/HeadphonesIcon';
import { languageOf } from '../translations/languages';
import { useLiveSessionContext } from './LiveSessionProvider';
import { READING_IN_TEST_IDS } from './testIds';

// The most languages drawn; the rest collapse into "+n".
const MAX_DRAWN = 4;
// The most languages drawn in the compact form (SW-886 D17), when the presenter's top bar is short of room.
const MAX_DRAWN_COMPACT = 2;

// Classes for a part drawn only in the full form, or only in the compact one (D17). The compact form hides the
// "Reading in" label and draws two entries and +n. It is drawn while the presenter's top bar (the `topbar` container
// in PresenterTopBar.tsx) has less than 1440 px of content width, where the full form would wrap the bar with the live
// chip, the timer and two device chips. Anywhere else, with no such container, the full form is drawn.
const FULL_ONLY = '@max-[1440px]/topbar:hidden';
const COMPACT_ONLY = 'hidden @max-[1440px]/topbar:inline';

// The presenter's Reading in counter (SW-886 K11): guests connected now by the language they read, from the live
// session, in the order the server sent them. Mounted only in the presenter window's top bar. Not a live region, like
// the live chip's count. On a tablet, in the More panel, it names every language and wraps onto more lines.
export function ReadingIn({ tablet = false }: { tablet?: boolean }) {
  const { live, readingIn } = useLiveSessionContext();
  if (!live || readingIn === null) return null;

  const named = readingIn.map(({ code, count, listeners }) => ({
    short: languageOf(code)?.short ?? code,
    englishName: languageOf(code)?.englishName ?? code,
    code,
    count,
    listeners,
  }));
  const drawn = tablet ? named : named.slice(0, MAX_DRAWN);
  const more = named.length - drawn.length;
  const moreCompact = tablet ? 0 : named.length - Math.min(named.length, MAX_DRAWN_COMPACT);
  const fullOnly = tablet ? '' : FULL_ONLY;
  const label = `Reading in: ${named.map((entry) => `${entry.englishName} ${entry.count}${entry.listeners > 0 ? ` (${entry.listeners} listening)` : ''}`).join(', ')}`;

  return (
    <span
      role="group"
      aria-label={label}
      data-testid={READING_IN_TEST_IDS.group}
      className={`inline-flex items-center gap-2 whitespace-nowrap rounded-md bg-violet-500/20 px-2.5 py-1.5 font-medium leading-none text-violet-200 ${tablet ? 'max-w-full flex-wrap text-[0.75rem]' : 'text-[11.5px]'}`}
    >
      <span aria-hidden="true" className={fullOnly || undefined}>
        Reading in
      </span>
      {drawn.map((entry, index) => (
        <span
          key={entry.code}
          aria-hidden="true"
          className={`inline-flex items-center gap-1 ${index < MAX_DRAWN_COMPACT ? '' : fullOnly}`}
        >
          <b data-testid={READING_IN_TEST_IDS.count} className="font-semibold text-white">
            {`${entry.short} ${entry.count}`}
          </b>
          {entry.listeners > 0 && (
            <span
              data-testid={READING_IN_TEST_IDS.listeners}
              className="inline-flex items-center gap-0.5 font-semibold text-violet-200"
            >
              <HeadphonesIcon />
              {entry.listeners}
            </span>
          )}
        </span>
      ))}
      {more > 0 && (
        <b
          aria-hidden="true"
          data-testid={READING_IN_TEST_IDS.more}
          className={`font-semibold text-white ${FULL_ONLY}`}
        >
          {`+${more}`}
        </b>
      )}
      {moreCompact > 0 && (
        <b
          aria-hidden="true"
          data-testid={READING_IN_TEST_IDS.more}
          className={`font-semibold text-white ${COMPACT_ONLY}`}
        >
          {`+${moreCompact}`}
        </b>
      )}
    </span>
  );
}
