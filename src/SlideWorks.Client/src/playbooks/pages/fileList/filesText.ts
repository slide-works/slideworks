// "1 file" or "{n} files".
export const filesText = (n: number) => (n === 1 ? '1 file' : `${n} files`);

export function sizeText(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export const contentUrl = (id: string) => `/api/page-files/${encodeURIComponent(id)}/content`;
