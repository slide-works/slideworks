import { DECK_FILES_TEST_IDS as IDS } from './testIds';
import { useDeckFilesContext } from './useDeckFiles';

// The Files window's list of files and uploads.
// TODO: a stub. The rows, states and drop area of the design replace it, with the same test ids.
export function FileList() {
  const files = useDeckFilesContext()!;
  return (
    <div data-testid={IDS.list} className="grid grid-cols-1 gap-3 text-meta wrap-anywhere">
      <input
        type="file"
        multiple
        aria-label="Add files"
        data-testid={IDS.input}
        onChange={(event) => {
          files.add(event.target.files ?? []);
          event.target.value = '';
        }}
      />
      {files.window?.message && <p data-testid={IDS.notice}>{files.window.message}</p>}
      <ul>
        {files.uploads.map((upload) => (
          <li key={upload.key} data-testid={IDS.upload} data-state={upload.state}>
            <span data-testid={IDS.uploadName}>{upload.name}</span>{' '}
            <span data-testid={IDS.uploadProgress}>{upload.percent}%</span>
          </li>
        ))}
      </ul>
      <ul>
        {files.items.map((file) => (
          <li key={file.id} data-testid={IDS.row}>
            <button type="button" data-testid={IDS.rowOpen} onClick={() => files.open(file.id)}>
              {file.name}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
