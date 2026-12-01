// A joined count can carry the revision it was read at. Two pods may send in either order, so the owner's screen keeps the
// highest revision it has shown and drops a count with a lower one. The revision is optional: a count without one (an older
// server) is always shown, and does not move the highest.
export function acceptJoinedCount(
  highest: number,
  event: { revision?: number | null },
): number | null {
  const revision = event.revision;
  if (revision === undefined || revision === null) return highest;
  return revision < highest ? null : revision;
}
