import { SlideTypes } from '../slideTypes/SlideTypes';
import type { TemplateEditorView } from '../types';
import { useDraftLook } from './useDraftLook';

// Every layout the draft allows, in the look on screen. See EditorPreview for `draft` and `saved`.
export function EditorSlideTypes({
  draft,
  saved = draft,
}: {
  draft: TemplateEditorView;
  saved?: TemplateEditorView;
}) {
  const { look, layouts } = useDraftLook(draft, saved);
  return (
    <SlideTypes
      look={look}
      samples={layouts.map(({ layout, steps, sample }) => ({ name: layout.name, steps, sample }))}
    />
  );
}
