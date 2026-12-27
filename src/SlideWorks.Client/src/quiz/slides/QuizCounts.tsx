import { T } from '../../i18n/T';

// The quiz slide's footer counts, with the number in bold as AnswersCount has it.
export function ReadyCount({ count }: { count: number }) {
  return (
    <T
      text="{count, plural, one {<b>#</b> ready} other {<b>#</b> ready}}"
      values={{ count }}
      components={{ b: <b /> }}
    />
  );
}

export function PlayingCount({ count }: { count: number }) {
  return (
    <T
      text="{count, plural, one {<b>#</b> playing} other {<b>#</b> playing}}"
      values={{ count }}
      components={{ b: <b /> }}
    />
  );
}

export function PlayedCount({ count }: { count: number }) {
  return (
    <T
      text="{count, plural, one {<b>#</b> played} other {<b>#</b> played}}"
      values={{ count }}
      components={{ b: <b /> }}
    />
  );
}
