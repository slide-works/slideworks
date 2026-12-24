type PreviewNotesProps = {
  id: string;
  // Null while the server's setting isn't known: nothing is said about where the slides are drawn.
  serverPreviews: boolean | null;
  // The folder name of the pictures on the person's computer.
  shortName: string;
};

// What happens to the slides and their pictures once the message is pasted.
export function PreviewNotes({ id, serverPreviews, shortName }: PreviewNotesProps) {
  return (
    // As tall as the longest of the lists from the start, so the dialog doesn't jump when the answer comes.
    <ul
      id={id}
      className="grid min-h-[calc(8lh+0.5rem+2px)] list-disc content-start gap-1 pl-5 text-meta text-ink-muted sm:min-h-[calc(5lh+0.5rem+1px)]"
    >
      {serverPreviews === null && <li>No deck is made.</li>}
      {serverPreviews === true && (
        <>
          <li>SlideWorks draws the slides on its server. No deck is made.</li>
          <li>Your agent gives you a link to the pictures. Only you can open it.</li>
          <li>
            The slides, their images and the pictures are deleted after 24 hours, or at the next
            preview of this page.
          </li>
        </>
      )}
      {serverPreviews === false && (
        <>
          <li>Your agent draws the slides on this computer. No deck is made.</li>
          <li>
            The pictures stay in <code className="font-mono">slideworks-previews/{shortName}</code>{' '}
            until the next preview of this page.
          </li>
          <li>
            The first run can take several minutes, because your agent may have to download a
            browser.
          </li>
        </>
      )}
    </ul>
  );
}
