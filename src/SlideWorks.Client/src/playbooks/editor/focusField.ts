import { PLAYBOOKS_TEST_IDS } from '../testIds';
import type { FieldKey } from './formProblems';
import { PARTS_TEST_IDS } from './parts/testIds';

// The test ids of the control each field is, first one found wins: without its own text, the prompt is the Add button.
function idsOf(key: FieldKey): string[] {
  const input = /^input-(\d+)-(name|description)$/.exec(key);
  if (input !== null) {
    const n = Number(input[1]);
    return [
      input[2] === 'name'
        ? PLAYBOOKS_TEST_IDS.inputName(n)
        : PLAYBOOKS_TEST_IDS.inputDescription(n),
    ];
  }
  if (key === 'prompt') return [PLAYBOOKS_TEST_IDS.prompt, PARTS_TEST_IDS.add];
  if (key === 'inputs') return [PLAYBOOKS_TEST_IDS.inputName(1)];
  if (key === 'name' || key === 'shortName' || key === 'purpose' || key === 'template')
    return [PLAYBOOKS_TEST_IDS[key]];
  return [];
}

// Scrolls a field of the form into view and focuses it. False when the form has no control for it.
export function focusField(form: HTMLElement, key: FieldKey): boolean {
  for (const id of idsOf(key)) {
    const control = form.querySelector<HTMLElement>(`[data-testid="${id}"]`);
    if (control === null) continue;
    control.scrollIntoView({ block: 'center' });
    control.focus({ preventScroll: true });
    return true;
  }
  return false;
}
