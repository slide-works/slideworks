// A source's line: 'Source: ' before it, unless the author wrote that already.
export function sourceLine(source: string): string {
  return /^\s*source\s*:/i.test(source) ? source : `Source: ${source}`;
}
