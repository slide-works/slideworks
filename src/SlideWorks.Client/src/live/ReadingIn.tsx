import { languageOf } from '../translations/languages';
import { useLiveSessionContext } from './LiveSessionProvider';
import { READING_IN_TEST_IDS } from './testIds';

// The most languages drawn; the rest collapse into "+n".
const MAX_DRAWN = 4;

// The presenter's Reading in counter (SW-886 K11): guests connected now by the language they read, from the live
// session, in the order the server sent them. Mounted only in the presenter window's top bar. Not a live region, like
// the live chip's count.
export function ReadingIn() {
  const { live, readingIn } = useLiveSessionContext();
  if (!live || readingIn === null) return null;

  const named = readingIn.map(({ code, count }) => ({
    short: languageOf(code)?.short ?? code,
    englishName: languageOf(code)?.englishName ?? code,
    code,
    count,
  }));
  const drawn = named.slice(0, MAX_DRAWN);
  const more = named.length - drawn.length;
  const label = `Reading in: ${named.map((entry) => `${entry.englishName} ${entry.count}`).join(', ')}`;

  return (
    <span
      role="group"
      aria-label={label}
      data-testid={READING_IN_TEST_IDS.group}
      className="inline-flex items-center gap-2 whitespace-nowrap rounded-md bg-violet-500/20 px-2.5 py-1.5 text-[11.5px] font-medium leading-none text-violet-200"
    >
      <span aria-hidden="true">Reading in</span>
      {drawn.map((entry) => (
        <b
          key={entry.code}
          aria-hidden="true"
          data-testid={READING_IN_TEST_IDS.count}
          className="font-semibold text-white"
        >
          {`${entry.short} ${entry.count}`}
        </b>
      ))}
      {more > 0 && (
        <b
          aria-hidden="true"
          data-testid={READING_IN_TEST_IDS.more}
          className="font-semibold text-white"
        >
          {`+${more}`}
        </b>
      )}
    </span>
  );
}
