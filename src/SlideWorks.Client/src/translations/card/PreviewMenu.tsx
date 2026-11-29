import { useEffect, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
import { TRANSLATIONS_CARD_TEST_IDS as IDS } from './testIds';
import type { TranslationLanguageView } from './translationsView';

// "Preview in": a menu button whose items are each language's own name, opening its previewUrl in a new tab. Escape
// closes it and returns focus to the button; so does a click outside.
export function PreviewMenu({ languages }: { languages: TranslationLanguageView[] }) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const firstRef = useRef<HTMLAnchorElement>(null);

  useEffect(() => {
    if (!open) return;
    firstRef.current?.focus();
    const closeOutside = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', closeOutside);
    return () => document.removeEventListener('pointerdown', closeOutside);
  }, [open]);

  function closeOnEscape(event: KeyboardEvent) {
    if (event.key !== 'Escape' || !open) return;
    setOpen(false);
    buttonRef.current?.focus();
  }

  return (
    <div ref={rootRef} className="relative" onKeyDown={closeOnEscape}>
      <button
        ref={buttonRef}
        type="button"
        data-testid={IDS.preview}
        aria-haspopup="true"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        className="btn-ghost"
      >
        Preview in ▾
      </button>
      {open && (
        <ul className="absolute left-0 z-10 mt-1 grid min-w-40 gap-1 rounded-panel border border-edge bg-panel p-2 shadow-lg">
          {languages.map((language, index) => (
            <li key={language.code}>
              <a
                ref={index === 0 ? firstRef : undefined}
                data-testid={IDS.previewItem}
                href={language.previewUrl}
                target="_blank"
                rel="noopener"
                onClick={() => {
                  setOpen(false);
                  buttonRef.current?.focus();
                }}
                className="btn-ghost w-full justify-start"
              >
                {language.name}
              </a>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
