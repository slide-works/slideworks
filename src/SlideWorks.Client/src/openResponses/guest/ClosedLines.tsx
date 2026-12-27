import type { HTMLAttributes, ReactNode, Ref } from 'react';
import { useT } from '../../i18n/useT';
import { questionClosed } from '../../questions/guest/texts';
import { HINT } from './cardLook';

// What a closed card shows where its boxes and Send were: the closed line, then what was typed and not sent, which stays
// readable, and the sentence that says so.
export function ClosedLines({
  line,
  typed,
  unsent,
}: {
  line: HTMLAttributes<HTMLParagraphElement> & { ref: Ref<HTMLParagraphElement> };
  // Null when nothing typed is left unsent.
  typed: ReactNode;
  // Whether to say nothing was sent. A send that failed has its own line.
  unsent: boolean;
}) {
  const t = useT();
  return (
    <>
      <p {...line} className="font-semibold outline-none">
        {questionClosed(t)}
      </p>
      {typed !== null && (
        <blockquote className="rounded-lg border border-dashed border-[#cbd5e1] px-3 py-2 whitespace-pre-wrap [overflow-wrap:anywhere]">
          {typed}
        </blockquote>
      )}
      {/* The button is named by its own label, so the two can't drift apart. */}
      {unsent && (
        <p className={HINT}>
          {t('You didn’t tap {button}, so nothing was sent.', { button: t('Send') })}
        </p>
      )}
    </>
  );
}
