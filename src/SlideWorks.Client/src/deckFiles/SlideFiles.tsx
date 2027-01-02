import type { KeyboardEvent } from 'react';
import { DECK_FILES_TEST_IDS as IDS } from './testIds';
import { useDeckFilesContext } from './useDeckFiles';

// The arrows are the section's own: they don't turn the slide.
function keepArrows(event: KeyboardEvent) {
  if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') event.stopPropagation();
}

// One slide's files, under its speaker notes. Draws nothing for a person who can't edit the deck.
// TODO: a stub. The slide's files, uploads, Add and "Use one from this deck" replace it, with the same test ids.
export function SlideFiles({ slideId }: { slideId: string }) {
  const files = useDeckFilesContext();
  if (files === null) return null;
  const linked = files.items.filter((file) => file.slides.some((slide) => slide.id === slideId));
  return (
    <div data-testid={IDS.section} className="grid grid-cols-1 gap-2" onKeyDown={keepArrows}>
      <ul>
        {linked.map((file) => (
          <li key={file.id} data-testid={IDS.sectionRow}>
            <button type="button" data-testid={IDS.sectionOpen} onClick={() => files.open(file.id)}>
              {file.name}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
