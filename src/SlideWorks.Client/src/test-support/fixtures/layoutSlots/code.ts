import type {
  AssertTrue,
  RequiredKey,
  ListsEveryRequiredKey,
} from '../../../slides/slots/keyChecks';
import type { CodeSlots } from '../../../slides/slots/code';

// One code slide's slots, with every optional slot set, as fixtures.test.ts needs.
// That includes `after`, which the server refuses together with `focus`: this
// fixture is a stand-in that only satisfies the type, not a slide the server
// would accept, so draw it only where the server's rules aren't applied.
export const SLOTS: CodeSlots = {
  kicker: 'Ship it',
  headline: 'One guard clause replaces three nested ifs',
  emphasis: [{ text: 'guard clause', tone: 'positive' }],
  code: {
    text: 'public decimal Total(Order order)\n{\n    if (order is null) return 0;\n    return order.Lines.Sum(l => l.Price);\n}',
    language: 'csharp',
    file: 'Orders.cs',
    label: 'Harbour',
    added: [3],
    removed: [4],
  },
  after: {
    text: 'public decimal Total(Order order)\n{\n    return order.Lines.Sum(l => l.Price);\n}',
    language: 'csharp',
    file: 'Orders.cs',
    label: 'After',
  },
  focus: [
    { from: 3, to: 3 },
    { from: 4, to: 4 },
  ],
  reveal: 'one-by-one',
  callout: { tone: 'good', text: 'Early exits keep the happy path flat.' },
};

// The slot keys the layout can't do without. `satisfies` rejects a key that is
// optional or unknown, and RequiredComplete rejects a required key left out.
export const REQUIRED = ['headline', 'code'] as const satisfies readonly RequiredKey<CodeSlots>[];
export type RequiredComplete = AssertTrue<ListsEveryRequiredKey<CodeSlots, typeof REQUIRED>>;
