import { useEffect, useRef, useState, type ReactNode } from 'react';
import { PagePicker } from '../../pages/PagePicker';
import { PageViewPanel } from '../../pages/PageViewPanel';
import type { PageRowView } from '../../pages/types';
import { LengthMeter } from './LengthMeter';
import { MissingPartRow } from './MissingPartRow';
import { OwnTextPart } from './OwnTextPart';
import { PartRow } from './PartRow';
import {
  PARTS_LIMIT,
  fileCount,
  hasOwnText,
  joinedLength,
  movePart,
  newPartKey,
  pageIdsOf,
  partKey,
  placePage,
  type DraftPart,
  type PagePart,
} from './partsModel';
import { PARTS_TEST_IDS } from './testIds';

export type PartsEditorProps = {
  parts: DraftPart[];
  ownText: string;
  readOnly: boolean;
  playbookName: string;
  // The server's message for the own text, shown under it.
  ownTextError: ReactNode;
  // Whether the own text's box is marked invalid, and the id of the text that says why.
  ownTextInvalid: boolean;
  ownTextDescribedBy?: string;
  onParts(next: DraftPart[]): void;
  onOwnText(text: string): void;
};

const LABEL = 'text-xs font-semibold tracking-wider text-ink-muted uppercase';
const FULL_TEXT = 'A playbook can have up to 20 parts.';

// Where the picker's pick goes: at the end (Add), or in place of a missing part.
type PickTarget = { replace: number } | 'add' | null;

// Where focus goes once a button that held it is gone: a row (by index), the Add button or the new own-text textarea.
type FocusNext = { row: number } | 'add' | 'ownText' | null;

const asPart = (row: PageRowView): PagePart => ({
  kind: 'page',
  key: newPartKey(),
  pageId: row.id,
  shortName: row.shortName,
  name: row.name,
  owner: row.owner,
  visibility: row.visibility,
  revision: null,
  length: row.length,
  missing: null,
  files: row.files,
  filesChanged: null,
  purpose: row.purpose,
});

// The playbook's prompt as an ordered list of parts (D6): pages and the own text, each movable and removable, with the
// joined length meter under it.
export function PartsEditor({
  parts,
  ownText,
  readOnly,
  playbookName,
  ownTextError,
  ownTextInvalid,
  ownTextDescribedBy,
  onParts,
  onOwnText,
}: PartsEditorProps) {
  const [target, setTarget] = useState<PickTarget>(null);
  const [viewing, setViewing] = useState<string | null>(null);
  const focusNext = useRef<FocusNext>(null);
  const list = useRef<HTMLOListElement>(null);
  const addButton = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const wanted = focusNext.current;
    if (wanted === null) return;
    focusNext.current = null;
    const rows = list.current?.children ?? [];
    const target =
      wanted === 'add'
        ? addButton.current
        : wanted === 'ownText'
          ? list.current?.querySelector<HTMLElement>('textarea')
          : rows[wanted.row]?.querySelector<HTMLElement>('textarea, button:not(:disabled)');
    (target ?? addButton.current)?.focus();
  }, [parts]);

  const move = (index: number, by: -1 | 1) => onParts(movePart(parts, index, by));
  const remove = (index: number) => {
    // Taking the own text out clears it: adding it back starts an empty block.
    if (parts[index].kind === 'prompt') onOwnText('');
    onParts(parts.filter((_, i) => i !== index));
    focusNext.current = parts.length > 1 ? { row: Math.min(index, parts.length - 2) } : 'add';
  };
  const pick = (row: PageRowView) => {
    if (target !== null) onParts(placePage(parts, target, asPart(row)));
    setTarget(null);
  };
  const full = parts.length >= PARTS_LIMIT;

  return (
    <section data-testid={PARTS_TEST_IDS.editor} className="grid grid-cols-1 gap-2">
      <span className={LABEL}>Prompt</span>
      <ol ref={list} className="grid grid-cols-1 gap-2">
        {parts.map((part, index) => {
          const common = {
            index,
            last: index === parts.length - 1,
            readOnly,
            onMove: (by: -1 | 1) => move(index, by),
            onRemove: () => remove(index),
          };
          if (part.kind === 'prompt') {
            return (
              <OwnTextPart
                key={partKey(part)}
                {...common}
                text={ownText}
                error={ownTextError}
                invalid={ownTextInvalid}
                describedBy={ownTextDescribedBy}
                onText={onOwnText}
              />
            );
          }
          return part.missing === null ? (
            <PartRow
              key={partKey(part)}
              {...common}
              part={part}
              onView={() => setViewing(part.pageId)}
            />
          ) : (
            <MissingPartRow
              key={partKey(part)}
              {...common}
              part={part}
              onFindAnother={() => setTarget({ replace: index })}
            />
          );
        })}
      </ol>

      {!readOnly && (
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            ref={addButton}
            data-testid={PARTS_TEST_IDS.add}
            className="btn-ghost"
            disabled={full}
            onClick={() => setTarget('add')}
          >
            + Add a page
          </button>
          {full && (
            <span data-testid={PARTS_TEST_IDS.addHint} className="text-meta text-ink-muted">
              {FULL_TEXT}
            </span>
          )}
          {!hasOwnText(parts) && (
            <button
              type="button"
              data-testid={PARTS_TEST_IDS.addOwn}
              className="btn-ghost"
              disabled={full}
              onClick={() => {
                onParts([...parts, { kind: 'prompt', key: newPartKey() }]);
                focusNext.current = 'ownText';
              }}
            >
              + Add this playbook&apos;s own text
            </button>
          )}
        </div>
      )}

      <LengthMeter length={joinedLength(parts, ownText)} files={fileCount(parts)} />

      <PagePicker
        open={target !== null}
        playbookName={playbookName}
        inPlaybook={pageIdsOf(parts)}
        onPick={pick}
        onClose={() => setTarget(null)}
      />
      <PageViewPanel pageId={viewing} onClose={() => setViewing(null)} />
    </section>
  );
}
