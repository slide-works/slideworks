import { T } from '../../i18n/T';

// The footer's answer count on a question slide, with the number in bold as the poll slide has it.
export function AnswersCount({ count }: { count: number }) {
  return (
    <T
      text="{count, plural, one {<b>#</b> answer} other {<b>#</b> answers}}"
      values={{ count }}
      components={{ b: <b /> }}
    />
  );
}
