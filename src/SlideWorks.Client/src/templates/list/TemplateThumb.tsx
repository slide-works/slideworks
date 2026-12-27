import { useEffect, useState } from 'react';
import { api } from '../../api/client';
import type { LookView, LooksView } from '../../api/types';
import { lookOf } from '../../look/lookOf';
import { useFitWidth } from '../../pages/deck/useFitWidth';
import { useNearScreen } from '../../pages/decks/DeckThumb';
import { OPTIONAL_CELL } from '../../pages/decks/LedgerHead';
import { SlideRenderer } from '../../slides/SlideRenderer';
import { templatesApi } from '../api';
import { PREVIEW_SLIDES } from '../editor/EditorPreview';
import { lookFromManifest } from '../editor/preview/lookFromManifest';
import { BASE_PALETTE } from '../editor/EditorPreview';
import type { TemplateRow } from '../types';
import type { RowKind } from './TemplateRowView';

const SLIDE_WIDTH = 1920;
const TITLE_SLIDE = PREVIEW_SLIDES[0];

// The look a row's template draws in: the caller's own from its draft, a shared one from its page, a built-in from
// the look list.
function readLook(
  row: TemplateRow,
  kind: RowKind,
  looks: () => Promise<LooksView>,
): Promise<LookView> {
  if (kind === 'mine')
    return templatesApi
      .get(row.id)
      .then((draft) => lookFromManifest(draft.manifest, draft.assets, BASE_PALETTE));
  if (kind === 'shared') return templatesApi.publicPage(row.id).then((page) => page.look);
  return looks().then((view) => {
    const template = view.templates.find((candidate) => candidate.ref === row.id);
    const palette = view.palettes.find((candidate) =>
      template?.lockedPalette ? candidate.name === template.lockedPalette : candidate.isDefault,
    );
    if (!template || !palette) throw new Error(`No look for ${row.id}`);
    return lookOf(template, palette, '');
  });
}

// One read per row of one list answer, and one of the look list for all of them.
const read = new WeakMap<TemplateRow, Promise<LookView>>();
let looksRead: Promise<LooksView> | null = null;
const looks = () => (looksRead ??= api.get<LooksView>('/api/looks'));

// A row's picture of the template's title slide. It is read when the row nears the screen and drawn only while it is
// near, so a long list never draws dozens of live slides at once.
export function TemplateThumb({ row, kind }: { row: TemplateRow; kind: RowKind }) {
  const { ref, scale } = useFitWidth<HTMLDivElement>(SLIDE_WIDTH);
  const near = useNearScreen(ref);
  const [seen, setSeen] = useState(false);
  const [look, setLook] = useState<LookView | 'failed' | null>(null);
  if (near && !seen) setSeen(true);

  useEffect(() => {
    if (!seen) return;
    let active = true;
    let asked = read.get(row);
    if (asked === undefined) {
      asked = readLook(row, kind, looks);
      read.set(row, asked);
    }
    asked.then(
      (view) => active && setLook(view),
      () => {
        read.delete(row);
        looksRead = null;
        if (active) setLook('failed');
      },
    );
    return () => {
      active = false;
    };
  }, [seen, row, kind]);

  return (
    <div
      ref={ref}
      data-testid="template-thumb"
      data-state={look === null ? 'loading' : look === 'failed' ? 'failed' : 'loaded'}
      className={`relative grid aspect-video w-20 shrink-0 place-items-center overflow-hidden rounded-md border border-edge text-center text-[10px] text-ink-muted ${OPTIONAL_CELL} ${look === null ? 'animate-pulse bg-panel-2' : ''}`}
    >
      {look === 'failed' && <span>No preview</span>}
      {look !== null && look !== 'failed' && near && scale > 0 && (
        // A picture of the slide: hidden from assistive tech and inert.
        <div
          aria-hidden
          inert
          className="pointer-events-none absolute top-0 left-0 origin-top-left text-left"
          style={{ transform: `scale(${scale})` }}
        >
          <SlideRenderer
            slide={TITLE_SLIDE}
            deck={{ title: '', author: null, parts: [], look, deepDives: [], interactive: false }}
            total={1}
            step={0}
          />
        </div>
      )}
    </div>
  );
}
