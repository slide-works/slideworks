import { useEffect, useMemo, useState } from 'react';
import { templatesApi } from '../api';
import type { LayoutReviewView, TemplateEditorView, TemplateManifest } from '../types';
import { BASE_PALETTE } from './basePalette';
import { lookFromManifest } from './preview/lookFromManifest';

// The reads that are out, so that the two previews of one editor share each.
const reading = new Map<string, Promise<LayoutReviewView>>();

function read(id: string, name: string, file: string): Promise<LayoutReviewView> {
  const key = JSON.stringify([id, name, file]);
  let out = reading.get(key);
  if (out === undefined) {
    out = templatesApi.layoutReview(id, name).finally(() => reading.delete(key));
    reading.set(key, out);
  }
  return out;
}

// The draft's custom layouts as compiled by the server, each with its sample slide. One that
// cannot be read is left out: the checklist says what is wrong with it.
function useDraftLayouts(
  id: string,
  entries: TemplateManifest['customLayouts'],
): LayoutReviewView[] {
  const [layouts, setLayouts] = useState<LayoutReviewView[]>([]);
  const wanted = JSON.stringify(entries.map(({ name, file }) => [name, file]));
  useEffect(() => {
    let active = true;
    const files = JSON.parse(wanted) as [string, string][];
    void Promise.allSettled(files.map(([name, file]) => read(id, name, file))).then(
      (results) =>
        active &&
        setLayouts(
          results.flatMap((result) => (result.status === 'fulfilled' ? [result.value] : [])),
        ),
    );
    return () => {
      active = false;
    };
  }, [id, wanted]);
  return layouts;
}

// The look the draft on screen is drawn in, and its custom layouts. `saved` is the draft as the
// server holds it: it compiles the custom layouts, so they are read for this.
export function useDraftLook(draft: TemplateEditorView, saved: TemplateEditorView) {
  const layouts = useDraftLayouts(draft.id, saved.manifest.customLayouts);
  const look = useMemo(
    () => ({
      ...lookFromManifest(draft.manifest, draft.assets, BASE_PALETTE),
      customLayouts: layouts.map((review) => review.layout),
    }),
    [draft.manifest, draft.assets, layouts],
  );
  return { look, layouts };
}
