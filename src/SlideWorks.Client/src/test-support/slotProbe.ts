import type { Page } from 'playwright/test';

// Reads and drives a component's props from React's own tree, so that a spec can say what the decks page hands each
// slot, whether the slot is still a stub or draws something.

type Find = { name: string; deckId?: string };

function findProps({ name, deckId }: Find) {
  type Fiber = {
    type: unknown;
    memoizedProps: Record<string, unknown>;
    child: Fiber | null;
    sibling: Fiber | null;
    return: Fiber | null;
    stateNode: { current: Fiber };
  };
  const element = document.querySelector('[data-testid="decks-page"]')!;
  const key = Object.keys(element).find((each) => each.startsWith('__reactFiber$'))!;
  let root = (element as unknown as Record<string, Fiber>)[key]!;
  while (root.return) root = root.return;
  const found: Record<string, unknown>[] = [];
  const walk = (fiber: Fiber | null) => {
    for (let at = fiber; at; at = at.sibling) {
      if (typeof at.type === 'function' && at.type.name === name) {
        const deck = at.memoizedProps.deck as { id: string } | undefined;
        if (deckId === undefined || deck?.id === deckId) found.push(at.memoizedProps);
      }
      walk(at.child);
    }
  };
  walk(root.stateNode.current);
  return found;
}

// Every mounted instance's props as data, with each function as the word "function".
export async function propsOf(page: Page, name: string, deckId?: string) {
  const json = await page.evaluate(
    ([source, find]) => {
      const found = (0, eval)(`(${source})`)(find) as unknown[];
      return JSON.stringify(found, (_, value) =>
        typeof value === 'function' ? 'function' : value,
      );
    },
    [findProps.toString(), { name, deckId }] as const,
  );
  return JSON.parse(json) as Record<string, unknown>[];
}

// Calls the function at `path` in the first instance's props. The argument '$deck' stands for that instance's deck.
export async function callProp(
  page: Page,
  { name, deckId }: Find,
  path: string,
  ...args: unknown[]
) {
  await page.evaluate(
    ([source, find, path, args]) => {
      const [props] = (0, eval)(`(${source})`)(find) as Record<string, unknown>[];
      const names = path.split('.');
      const last = names.pop()!;
      const owner = names.reduce(
        (at, each) => at[each] as Record<string, unknown>,
        props as Record<string, unknown>,
      );
      const call = owner[last] as (...given: unknown[]) => unknown;
      // Not awaited: a spec may hold the answer the call waits for.
      void call(...args.map((each) => (each === '$deck' ? props!.deck : each)));
    },
    [findProps.toString(), { name, deckId }, path, args] as const,
  );
}

// A hook leaves nothing in the tree to read, so this wraps it in the built bundle to record what it was last called
// with. Call before mount. The hook has to stay a `function` declaration.
export async function recordHook(page: Page, hook: string) {
  await page.route('**/*.js', async (route) => {
    const response = await route.fetch();
    const body = await response.text();
    const declaration = `function ${hook}(`;
    await route.fulfill({
      response,
      body: body.replace(
        declaration,
        `function ${hook}(...args) { window.hookArgs = args; return ${hook}_real(...args); }\nfunction ${hook}_real(`,
      ),
    });
  });
}
