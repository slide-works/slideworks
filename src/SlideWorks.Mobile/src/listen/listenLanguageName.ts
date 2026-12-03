import { languageName } from '../speech/languageName';

// The language's name in the Listen sheets (C12). Hermes can't name zh-Hant, so it is spelled out here.
export function listenLanguageName(code: string): string {
  return code === 'zh-Hant' ? '繁體中文' : languageName(code);
}
