const HEADING = 'text-base font-bold text-ink';

// The side cards that say what a playbook is to an agent, and that its pages stay their owners'.
export function AgentCards({ templateName }: { templateName: string | null }) {
  return (
    <>
      <aside className="panel grid gap-2 p-3 text-meta">
        <h2 className={HEADING}>What an agent does with this</h2>
        <ol className="grid list-decimal gap-1 pl-4 text-ink-muted">
          <li>
            Reads it with <code>get_playbook</code>. The parts arrive already joined, in this order
          </li>
          <li>Asks the person for required inputs they didn&apos;t give</li>
          <li>Gathers the data with its own tools</li>
          <li>
            Builds the deck on {templateName ?? 'the default template'} and runs{' '}
            <code>check_deck</code>
          </li>
        </ol>
      </aside>
      <aside className="panel grid gap-2 p-3 text-meta">
        <h2 className={HEADING}>Pages follow their owners</h2>
        <p className="text-ink-muted">
          When a page&apos;s owner edits it, your next run gets the new text. Nothing changes in
          decks already made. If someone else&apos;s page you use goes private or is deleted, it
          shows as missing here and runs skip it.
        </p>
      </aside>
    </>
  );
}
