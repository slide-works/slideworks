import { useState } from 'react';
import { draftPartsOf, type DraftPart } from '../partsModel';
import type { PlaybookEditorView } from '../../../types';
import { PartsEditor } from '../PartsEditor';

// Component tests only: the parts list with the state the form keeps for it, and what it holds as text for the specs to read.
export function PartsEditorHarness({
  view,
  readOnly = false,
}: {
  view: PlaybookEditorView;
  readOnly?: boolean;
}) {
  const [parts, setParts] = useState<DraftPart[]>(() => draftPartsOf(view));
  const [ownText, setOwnText] = useState(view.prompt);
  return (
    <>
      <PartsEditor
        parts={parts}
        ownText={ownText}
        readOnly={readOnly}
        playbookName={view.name}
        ownTextError={null}
        ownTextInvalid={false}
        onParts={setParts}
        onOwnText={setOwnText}
      />
      <output data-testid="harness-parts">
        {parts.map((part) => (part.kind === 'page' ? part.pageId : 'prompt')).join(',')}
      </output>
    </>
  );
}
