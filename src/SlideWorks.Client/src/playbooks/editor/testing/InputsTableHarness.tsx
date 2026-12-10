import { useState } from 'react';
import type { PlaybookInput } from '../../types';
import { InputsTable } from '../InputsTable';

// Component tests only: the table holding its own rows, as the form does.
export function InputsTableHarness({ start }: { start: PlaybookInput[] }) {
  const [inputs, setInputs] = useState(start);
  return <InputsTable inputs={inputs} readOnly={false} onChange={setInputs} />;
}
