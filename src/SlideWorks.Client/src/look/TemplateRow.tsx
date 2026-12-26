import type { ReactNode } from 'react';
import type { LooksTemplate } from '../api/types';

export type TemplateRowProps = {
  // The radio group's name and this row's value in it.
  group: string;
  value: string;
  checked: boolean;
  testId: string;
  radioTestId: string;
  title: string;
  tag?: ReactNode;
  hint: string;
  onChoose(): void;
};

// One choice in a list of templates: a radio with the template's name, whose it is and what it is for.
export function TemplateRow(props: TemplateRowProps) {
  return (
    <label
      data-testid={props.testId}
      data-template={props.value}
      className={`grid cursor-pointer grid-cols-[16px_minmax(0,1fr)] gap-2.5 rounded-md border px-3 py-2 ${
        props.checked ? 'border-accent bg-accent-soft' : 'border-edge'
      }`}
    >
      <input
        type="radio"
        data-testid={props.radioTestId}
        name={props.group}
        value={props.value}
        checked={props.checked}
        onChange={props.onChoose}
        className="mt-1 accent-accent"
      />
      <span>
        <span className="flex flex-wrap items-center gap-x-2">
          <b className="text-meta font-semibold wrap-anywhere text-ink">{props.title}</b>
          {props.tag}
        </span>
        <span className="block text-meta text-ink-muted">{props.hint}</span>
      </span>
    </label>
  );
}

// Who a template that isn't built in belongs to.
export function OwnerTag({ template }: { template: LooksTemplate }) {
  if (template.builtIn) return null;
  return (
    <span className="rounded-full bg-accent-soft px-2 py-0.5 text-xs font-semibold text-accent-dark">
      {template.owner === null ? 'yours' : `shared by ${template.owner}`}
    </span>
  );
}
