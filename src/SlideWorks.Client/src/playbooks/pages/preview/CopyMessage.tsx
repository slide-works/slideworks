import { useRef } from 'react';
import { useCopyText } from '../../../components/useCopyText';
import { PAGE_PREVIEW_TEST_IDS } from './testIds';

// The message in its read-only box, with Copy. When the browser refuses, the text is selected for the person to copy by
// hand. The caller keys it by the message, so a changed message starts at "Copy" again.
export function CopyMessage({ message }: { message: string }) {
  const boxRef = useRef<HTMLDivElement>(null);
  const copy = useCopyText(boxRef);
  return (
    <>
      <div className="grid gap-1">
        <span className="text-xs font-semibold tracking-wider text-ink-muted uppercase">
          Paste this into your agent
        </span>
        <div
          ref={boxRef}
          role="textbox"
          aria-label="Message for your agent"
          aria-readonly="true"
          aria-multiline="true"
          tabIndex={0}
          data-testid={PAGE_PREVIEW_TEST_IDS.message}
          className="max-h-48 overflow-y-auto rounded-lg border border-edge bg-panel-2 px-3 py-2.5 font-mono text-[12.5px] break-words whitespace-pre-wrap text-ink"
        >
          {message}
        </div>
      </div>
      {copy.state === 'failed' && (
        <p role="alert" data-testid={PAGE_PREVIEW_TEST_IDS.refused} className="text-meta text-bad">
          Your browser didn&apos;t allow copying. Select the text above and copy it yourself.
        </p>
      )}
      <div>
        <button
          type="button"
          data-testid={PAGE_PREVIEW_TEST_IDS.copy}
          className="btn-primary"
          onClick={() => copy.copy(message)}
        >
          {copy.state === 'copied' ? 'Copied' : 'Copy'}
        </button>
      </div>
    </>
  );
}
