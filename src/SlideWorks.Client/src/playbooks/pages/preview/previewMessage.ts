// The message the preview dialog gives people to paste into their agent (contract C2).

export type PreviewSubject = {
  // Null on a page that was never saved.
  page: { id: string; shortName: string } | null;
  // The ref of the chosen template; null for the default one.
  templateRef: string | null;
  // The text as it is in the form, when it isn't what is saved; null otherwise. Always given for a new page.
  unsavedText: string | null;
};

export function previewMessage({ page, templateRef, unsavedText }: PreviewSubject): string {
  const subject = page === null ? 'a new page' : `the page "${page.shortName}" (${page.id})`;
  const template = templateRef === null ? '' : ` on the template "${templateRef}"`;
  const start = `Use SlideWorks to preview ${subject}${template}:`;
  if (unsavedText === null) return `${start} call try_page and follow its steps.`;
  return `${start} call try_page with the text below as text, and follow its steps.\n\nUse this text, which isn't saved yet:\n\n${unsavedText}`;
}
