// A label with `hidden` is read by screen readers but not shown, for a column
// whose cells explain themselves (the Present link). The th is `relative` so that
// hidden label stays inside the table's scroll box. An `optional` column is left
// out on a narrow laptop screen; its cells take the same class (OPTIONAL_CELL).
type Column = { label: string; align?: 'right'; hidden?: boolean; optional?: boolean };

export const OPTIONAL_CELL = 'list:max-lg:hidden';

// A word too long for a column would widen its table past the screen: the cell holding one may break inside words.
// Only that cell, since allowing it changes how the browser shares out the columns.
// Thai, Chinese, Japanese and the like are written without spaces but the browser breaks them by itself, so their
// characters are not counted.
const LONG_WORD =
  /[^\s\-\p{scx=Thai}\p{scx=Lao}\p{scx=Khmer}\p{scx=Myanmar}\p{scx=Han}\p{scx=Hiragana}\p{scx=Katakana}]{24}/u;
export const hasLongWord = (...texts: (string | null)[]) =>
  texts.some((text) => text !== null && LONG_WORD.test(text));
export const breaksLongWords = (...texts: (string | null)[]) =>
  hasLongWord(...texts) ? 'list:wrap-anywhere' : '';

// A ledger table's header row: small uppercase labels on the grey band.
export function LedgerHead({ columns }: { columns: Column[] }) {
  return (
    <thead>
      <tr>
        {columns.map((column, index) => (
          <th
            key={index}
            className={`relative ${column.optional ? OPTIONAL_CELL : ''} border-b border-edge bg-panel-2 px-3 py-2 text-[11px] font-semibold tracking-wider whitespace-nowrap text-ink-muted uppercase ${column.align === 'right' ? 'text-right' : 'text-left'}`}
          >
            {column.hidden ? <span className="sr-only">{column.label}</span> : column.label}
          </th>
        ))}
      </tr>
    </thead>
  );
}
