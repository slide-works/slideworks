// The words of whatever was thrown. A drawing or a check may throw a string, or nothing at all, and the page must show
// that and carry on, not fail again while it reports.
export function reasonOf(thrown: unknown): string {
  if (thrown instanceof Error) return thrown.message;
  return typeof thrown === 'string' ? thrown : String(thrown);
}
