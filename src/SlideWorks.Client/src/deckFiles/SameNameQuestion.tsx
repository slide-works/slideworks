import { DECK_FILES_TEST_IDS as IDS } from './testIds';

type SameNameQuestionProps = {
  name: string;
  // The sentence that names the file the deck has.
  message: string | null;
  answer(answer: 'replace' | 'both' | 'cancel'): void;
};

export function SameNameQuestion({ name, message, answer }: SameNameQuestionProps) {
  return (
    <div className="grid w-full grid-cols-1 gap-2">
      <div role="alert">
        <b className="block font-semibold">Replace the file?</b>
        <p data-testid={IDS.uploadMessage}>
          {message} Replacing it keeps its slide and its earlier versions.
        </p>
      </div>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          data-testid={IDS.uploadReplace}
          aria-label={`Replace ${name}`}
          className="btn-primary"
          onClick={() => answer('replace')}
        >
          Replace
        </button>
        <button
          type="button"
          data-testid={IDS.uploadKeepBoth}
          aria-label={`Keep both, ${name}`}
          className="btn-ghost"
          onClick={() => answer('both')}
        >
          Keep both
        </button>
        <button
          type="button"
          data-testid={IDS.uploadCancel}
          aria-label={`Cancel ${name}`}
          className="btn-ghost"
          onClick={() => answer('cancel')}
        >
          Cancel
        </button>
      </div>
    </div>
  );
}
