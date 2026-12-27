import type { CustomListSlotType, CustomSlotType } from '../../slides/custom/layoutTree';

type SlotTypes = { [name: string]: CustomSlotType | CustomListSlotType };
type Values = { [name: string]: unknown };

const isObject = (value: unknown): value is Values =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

// The set values (enum slots, at any depth) that none of `renders` holds, so no picture and no check
// has seen them: one "slot: value, value" per slot, a list's field as "list.field".
export function undrawnValuesOf(types: SlotTypes, renders: unknown[], path = ''): string[] {
  return Object.entries(types).flatMap(([name, type]) => {
    const found = renders.map((render) => (isObject(render) ? render[name] : undefined));
    const at = path === '' ? name : `${path}.${name}`;
    if (type.type === 'enum') {
      const missing = type.values.filter((value) => !found.includes(value));
      return missing.length === 0 ? [] : [`${at}: ${missing.join(', ')}`];
    }
    if (type.type !== 'list') return [];
    const items = found.flatMap((list) => (Array.isArray(list) ? (list as unknown[]) : []));
    // A list of one scalar type holds the values themselves; otherwise each item holds fields.
    return typeof type.of.type === 'string'
      ? undrawnValuesOf(
          { [name]: type.of as CustomSlotType },
          items.map((item) => ({ [name]: item })),
          path,
        )
      : undrawnValuesOf(type.of as SlotTypes, items, at);
  });
}
