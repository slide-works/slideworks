import { useT } from '../../i18n/useT';
import { GUEST_CLOCK_TEST_IDS } from '../testIds';
import { lateAnswer } from '../texts';

// Under an answer that came after time ran out. The card says it to screen readers itself, from a region already there.
export function LateNote() {
  const t = useT();
  return (
    <p
      data-testid={GUEST_CLOCK_TEST_IDS.late}
      className="rounded-lg bg-(--sw-bad-soft) px-2.5 py-2 text-[0.75rem] leading-snug text-(--sw-bad-ink)"
    >
      {lateAnswer(t)}
    </p>
  );
}
