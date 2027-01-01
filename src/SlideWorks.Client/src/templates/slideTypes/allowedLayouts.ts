import { LAYOUT_NAMES, type LayoutName } from '../../slides/slots';

// The layouts of the live room, which every template allows though none lists them: the client's
// copy of Template.EveryTemplate on the server, held to it by allowedLayouts.test.ts.
export const EVERY_TEMPLATE: readonly LayoutName[] = [
  'join',
  'poll',
  'qa',
  'word-cloud',
  'open-text',
  'scales',
  'ranking',
  'points',
  'grid',
  'guess',
  'pin',
  'quiz',
  'timer',
  'wheel',
];

// The built-in layouts a template allows, in catalogue order, as the server's Template.Allows has
// it: the live room's, then whatever its `layouts` names. An empty list leaves only the live room's.
// A custom layout is not among them: it comes with the template's compiled layouts.
export function allowedLayouts(layouts: readonly string[]): LayoutName[] {
  return LAYOUT_NAMES.filter((name) => EVERY_TEMPLATE.includes(name) || layouts.includes(name));
}
