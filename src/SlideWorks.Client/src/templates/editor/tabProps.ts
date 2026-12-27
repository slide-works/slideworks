import { useEffect, type FocusEvent } from 'react';
import type { EditorTab, TemplateEditorView, TemplateManifest } from '../types';
import type { ChangeOutcome } from '../useTemplateDraft';

// What every editor tab and the publish checklist take (frozen: the tabs are filled against it).
// `change` merges top-level manifest keys and saves through the editor's one useTemplateDraft, and
// resolves to `{ ok: true }` or `{ ok: false, code, message, path? }`: a tab shows `message` next
// to the field at `path` and moves focus there. After a `stale_revision` refusal the draft has
// already been read again. `reload` reads the editor view again (after an upload or a publish).
export type EditorTabProps = {
  draft: TemplateEditorView;
  change(patch: Partial<TemplateManifest>): Promise<ChangeOutcome>;
  reload(): Promise<void>;
  saving: boolean;
  // Goes up when the frame has sent again, by itself, what had no answer, and been answered.
  settled?: number;
  // Says whether the tab still shows a typed value the server refused: Publish waits for it.
  hold?(held: boolean): void;
  // A refusal came for a value the box no longer holds: the frame's alert about it goes.
  dropRefusal?(): void;
  // A tab calls it with true while a text box holds something that differs from the saved value and has not been sent,
  // and with false once it no longer does.
  typing?(typing: boolean): void;
};

// Whether the box has moved on from the text that was sent, so that its refusal marks nothing.
// A box that is not on screen has not: the refusal is still the only word on it.
export function movedOn(boxId: string, stillSent: (text: string) => boolean): boolean {
  const box = document.getElementById(boxId) as HTMLInputElement | HTMLTextAreaElement | null;
  return box !== null && !stillSent(box.value);
}

export function useHold(hold: EditorTabProps['hold'], held: boolean) {
  useEffect(() => hold?.(held), [hold, held]);
  // A tab that closes drops what was typed, so it holds nothing back.
  useEffect(() => () => hold?.(false), [hold]);
}

// Reports `typing`. `isTyping` is asked after every render, so it may read what was sent from a ref.
export function useTyping(typing: EditorTabProps['typing'], isTyping: () => boolean) {
  useEffect(() => typing?.(isTyping()));
  // A tab that closes drops what was typed.
  useEffect(() => () => typing?.(false), [typing]);
}

// A box saves when it loses focus, but not to a dialog that opens over it: "Leave without saving?" would save what it
// asks about, and then leave by itself.
export const leftForDialog = (event: FocusEvent) => Boolean(event.relatedTarget?.closest('dialog'));

// The open tab is the `tab` search parameter of /templates/:id/edit.
export const TAB_PARAM = 'tab';
export const DEFAULT_TAB: EditorTab = 'basics';

// The id of a tab's panel.
export const panelId = (tab: EditorTab) => `template-editor-panel-${tab}`;

export const EDITOR_TABS: readonly { tab: EditorTab; label: string }[] = [
  { tab: 'basics', label: 'Basics' },
  { tab: 'fonts', label: 'Fonts' },
  { tab: 'logo-art', label: 'Logo and art' },
  { tab: 'palette', label: 'Palette' },
  { tab: 'layouts', label: 'Custom layouts' },
];

// The tab a search string asks for among the tabs on offer: `basics` when it names none of them.
export function tabOf(search: URLSearchParams, offered: readonly EditorTab[]): EditorTab {
  const asked = search.get(TAB_PARAM);
  return offered.find((tab) => tab === asked) ?? DEFAULT_TAB;
}
