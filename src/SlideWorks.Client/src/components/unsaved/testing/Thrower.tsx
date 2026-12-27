// Component tests only: a page that throws while drawing.
export function Thrower(): never {
  throw new Error('This page throws');
}
