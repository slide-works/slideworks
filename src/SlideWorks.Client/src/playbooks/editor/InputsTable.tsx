import { PLAYBOOKS_TEST_IDS } from '../testIds';
import type { PlaybookInput } from '../types';

export type InputsTableProps = {
  inputs: PlaybookInput[];
  readOnly: boolean;
  onChange(next: PlaybookInput[]): void;
};

// The inputs table of the form: name, description, required, example; up to 25 rows.
// TODO: the rows, add and remove.
export function InputsTable({ readOnly }: InputsTableProps) {
  return (
    <section data-testid={PLAYBOOKS_TEST_IDS.inputsTable} data-read-only={readOnly}>
      <h2 className="text-base font-bold text-ink">Inputs</h2>
    </section>
  );
}
