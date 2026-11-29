// Display helpers for the Speech to text tab. Sizes and times are numbers on the wire; the server words every label.

const MB = 1024 * 1024;

// "639 MB", or "1.7 MB" under 10 MB; "—" is not needed here because a model always has a size.
export function formatBytes(bytes: number): string {
  if (bytes >= 1024 * MB) return `${(bytes / (1024 * MB)).toFixed(1)} GB`;
  if (bytes >= 10 * MB) return `${Math.round(bytes / MB)} MB`;
  if (bytes >= MB) return `${(bytes / MB).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

// "240 ms", or "—" for a stage that did not run.
export function formatMs(ms: number | null): string {
  return ms === null ? '—' : `${ms} ms`;
}
