// The binding returns no token probabilities, so confidence is a script check: the share of letters in the decoder
// language's script, scaled down for very short output (fewer than four tokens).
const SCRIPTS: Record<string, RegExp> = {
  th: /\p{Script=Thai}/u,
  en: /\p{Script=Latin}/u,
};

export function scriptConfidence(lang: string, text: string, tokenCount: number): number {
  const script = SCRIPTS[lang];
  if (script === undefined) throw new Error(`No script is known for the language "${lang}".`);
  let letters = 0;
  let inScript = 0;
  for (const char of text) {
    if (!/\p{L}|\p{M}/u.test(char)) continue;
    letters++;
    if (script.test(char)) inScript++;
  }
  if (letters === 0) return 0;
  return (inScript / letters) * Math.min(1, tokenCount / 4);
}
