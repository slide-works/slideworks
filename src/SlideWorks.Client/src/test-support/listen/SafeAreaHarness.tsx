import type { ReactNode } from 'react';
import { SafeAreaContext } from '../../guest/listen/safeArea';

// Gives its children the safe-area insets a phone with the island or punch hole on one side would report.
export function SafeAreaHarness({
  left,
  right,
  children,
}: {
  left: number;
  right: number;
  children: ReactNode;
}): ReactNode {
  return <SafeAreaContext value={{ left, right }}>{children}</SafeAreaContext>;
}
