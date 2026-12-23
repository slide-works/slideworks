import type { PlaybookInput } from '../types';
import { badInputRows } from './promptStarter';

export const MISSING_TEXT = 'Fill this in to save.';

// A field of the form that can hold Save back: the form's own names, or one input row's name or description.
export type FieldKey =
  | 'name'
  | 'shortName'
  | 'purpose'
  | 'template'
  | 'prompt'
  | 'inputs'
  | `input-${number}-name`
  | `input-${number}-description`;

export type Problem = { key: FieldKey; label: string; kind: 'missing' | 'bad' };

export type Checked = {
  name: string;
  shortName: string;
  purpose: string;
  // False when there is neither a page nor any own text to run.
  promptOk: boolean;
  inputs: PlaybookInput[];
};

// What holds Save back, in the order the form shows the fields.
export function problemsOf({ name, shortName, purpose, promptOk, inputs }: Checked): Problem[] {
  const problems: Problem[] = [];
  const missing = (key: FieldKey, label: string) => problems.push({ key, label, kind: 'missing' });
  if (name.trim() === '') missing('name', 'Name');
  if (shortName.trim() === '') missing('shortName', 'Short name');
  if (purpose.trim() === '') missing('purpose', 'What it is for');
  if (!promptOk) missing('prompt', 'Prompt');
  const bad = badInputRows(inputs);
  inputs.forEach((row, index) => {
    const n = index + 1;
    if (row.name === '') missing(`input-${n}-name`, `Input ${n} name`);
    else if (bad.includes(index))
      problems.push({ key: `input-${n}-name`, label: `Input ${n} name`, kind: 'bad' });
    if (row.description.trim() === '') missing(`input-${n}-description`, `Input ${n} description`);
  });
  return problems;
}

// The line at the top after a click that sent nothing.
export function problemsLine(problems: Problem[]): string {
  const list = (kind: Problem['kind'], lead: string) => {
    const labels = problems.filter((entry) => entry.kind === kind).map((entry) => entry.label);
    return labels.length === 0 ? '' : ` ${lead}: ${labels.join(', ')}.`;
  };
  return `Not saved yet.${list('missing', 'Fill in')}${list('bad', 'Fix')}`;
}
