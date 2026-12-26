// The checked layout written back as markup and CSS, for the owner to read on the review page. It is
// built from what the server compiled, never from the uploaded files, and it is only ever drawn as
// text. Classes lose the server's prefix (cl-<scope>-<layout name>__), so they read as written.
import type { LayoutTree, TreeNode } from '../../slides/custom/layoutTree';

const PREFIX = /\bcl-[0-9a-f]{8}-[a-z0-9-]+?__/g;

export const cssText = (css: string) => css.replace(PREFIX, '').trim();

function attributesOf(node: TreeNode): string {
  const attributes: [string, string | undefined][] = [
    ['class', node.classes.join(' ').replace(PREFIX, '') || undefined],
    ['data-slot', node.slot],
    ['data-each', node.each],
    ['data-if', node.if],
    ['data-step', node.step === undefined ? undefined : node.step === 0 ? 'each' : `${node.step}`],
    ['data-var', node.vars.map(({ name, slot }) => `${name}: ${slot}`).join('; ') || undefined],
    ['data-variant', node.variants.map(({ slot }) => slot).join(' ') || undefined],
  ];
  return attributes
    .filter(([, value]) => value !== undefined)
    .map(([name, value]) => ` ${name}="${value}"`)
    .join('');
}

export function markupText(tree: LayoutTree): string {
  const lines: string[] = [];
  const walk = (nodes: TreeNode[], indent: string) => {
    for (const node of nodes) {
      const open = `${indent}<${node.tag}${attributesOf(node)}>`;
      if (node.children.length === 0) {
        lines.push(`${open}</${node.tag}>`);
        continue;
      }
      lines.push(open);
      walk(node.children, `${indent}  `);
      lines.push(`${indent}</${node.tag}>`);
    }
  };
  walk(tree.root, '');
  return lines.join('\n');
}
