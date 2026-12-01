// A language's own name for itself (th → ไทย), from its code.
// Hermes may not ship Intl.DisplayNames: without it, or if it throws, the language code stands in.
export function languageName(code: string): string {
  try {
    if (typeof Intl === 'undefined' || typeof Intl.DisplayNames !== 'function') return code;
    const name = new Intl.DisplayNames([code], { type: 'language' }).of(code) ?? code;
    return name.charAt(0).toLocaleUpperCase(code) + name.slice(1);
  } catch {
    return code;
  }
}
