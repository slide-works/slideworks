import type { ReactNode } from 'react';

// Stands where the name goes while a sentence is translated, so the name can be told from the words around it.
const MARK = '\uE000';

// A translated sentence with the name in its own element: a name can run in another direction than the words.
export function withName(say: (name: string) => string, name: ReactNode): ReactNode {
  const [before, after] = say(MARK).split(MARK);
  return (
    <>
      {before}
      {name}
      {after}
    </>
  );
}
