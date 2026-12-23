// The limits of a page's files, checked before an upload, and how sizes and names are written.
export const FILE_BYTES_MAX = 10 * 1024 * 1024;
export const FILES_MAX = 10;

// "1 file" or "{n} files".
export const filesText = (n: number) => (n === 1 ? '1 file' : `${n} files`);

export function fileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

// "a", "a and b", "a, b and c".
export function joinNames(names: string[]): string {
  if (names.length < 2) return names.join('');
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}
