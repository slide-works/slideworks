// A language's own name for itself (th → ไทย), from its code.
// Hermes does not ship Intl.DisplayNames: without it, or if it throws, this table names the languages the app ships,
// and any other code stands in as itself.
const OWN_NAMES: Record<string, string> = {
  en: 'English',
  th: 'ไทย',
  ja: '日本語',
  zh: '中文',
  ko: '한국어',
  vi: 'Tiếng Việt',
  id: 'Bahasa Indonesia',
  es: 'Español',
  fr: 'Français',
  de: 'Deutsch',
};

export function languageName(code: string): string {
  try {
    if (typeof Intl === 'undefined' || typeof Intl.DisplayNames !== 'function') {
      return OWN_NAMES[code] ?? code;
    }
    const name = new Intl.DisplayNames([code], { type: 'language' }).of(code) ?? code;
    // An engine without the language's data answers with the code itself.
    if (name.toLowerCase() === code.toLowerCase()) return OWN_NAMES[code] ?? code;
    return name.charAt(0).toLocaleUpperCase(code) + name.slice(1);
  } catch {
    return OWN_NAMES[code] ?? code;
  }
}
