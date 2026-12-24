// The order is the items' written positions, first place first. A tap gives an item the next place, or takes a ranked
// one out so the ones after it move up. The last of a full list stays, so a guest who taps every item doesn't undo the
// one that filled itself in. A tap that adds and leaves one item fills that one in too; taking out never does.
export function tapItem(order: readonly number[], item: number, count: number) {
  if (order.length === count && order[count - 1] === item) return { order, placed: [item] };
  if (order.includes(item)) return { order: order.filter((other) => other !== item), placed: [] };
  const next = [...order, item];
  if (next.length === count - 1) {
    for (let last = 0; last < count; last++) if (!next.includes(last)) next.push(last);
  }
  // The items to say the place of: those given one now, in that order, or the last one, tapped again.
  return { order: next, placed: next.slice(order.length) };
}
