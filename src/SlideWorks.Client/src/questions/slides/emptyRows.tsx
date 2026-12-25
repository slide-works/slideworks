import { ResultRow } from './ResultRows';

// Every text in written order with an empty track and no number, as the children of ResultRows: hatched while the
// results are hidden. `ranked` keeps the empty place column of a ranked list.
export function emptyRows(texts: string[], hidden: boolean, ranked = false) {
  return texts.map((text, position) => (
    <ResultRow
      key={position}
      position={position}
      place={ranked ? null : undefined}
      label={text}
      value={null}
      hatched={hidden}
    />
  ));
}
