type PreviewNotesProps = {
  id: string;
  // Null while the server's setting isn't known: nothing is said about where the slides are drawn.
  serverPreviews: boolean | null;
  // The folder name of the pictures on the person's computer.
  shortName: string;
};

const LIST = 'grid list-disc gap-1 pl-5 text-meta text-ink-muted';
const SAME_CELL = 'col-start-1 row-start-1';

// What happens to the slides and their pictures once the message is pasted.
export function PreviewNotes({ id, serverPreviews, shortName }: PreviewNotesProps) {
  const off = serverPreviews === false;
  return (
    <div className="grid">
      {/* The setting-off list is the longest, so it is always laid out: unseen and unread unless it is the answer, it
          holds the room and the dialog doesn't jump. */}
      <ul
        id={off ? id : undefined}
        aria-hidden={off ? undefined : true}
        className={`${LIST} ${SAME_CELL} ${off ? '' : 'invisible'}`}
      >
        <li>Your agent draws the slides on this computer. No deck is made.</li>
        <li>
          The pictures stay in <code className="font-mono">slideworks-previews/{shortName}</code>{' '}
          until the next preview of this page.
        </li>
        <li>
          The first run can take several minutes, because your agent may have to download a browser.
        </li>
      </ul>
      {!off && (
        <ul id={id} className={`${LIST} ${SAME_CELL} content-start`}>
          {serverPreviews === null ? (
            <li>No deck is made.</li>
          ) : (
            <>
              <li>SlideWorks draws the slides on its server. No deck is made.</li>
              <li>Your agent gives you a link to the pictures. Only you can open it.</li>
              <li>
                The slides, their images and the pictures are deleted after 24 hours, or at the next
                preview of this page.
              </li>
            </>
          )}
        </ul>
      )}
    </div>
  );
}
