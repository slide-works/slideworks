import type { ReactNode } from 'react';
import { Brand } from './Brand';

export const AUTH_TITLE = 'text-xl font-bold tracking-tight text-ink';

// The one card of the pages a person meets on the way in or out: sign-in, waiting for approval, consent and unsubscribe.
// `as` is a section for a page that already sits inside the Shell's main.
export function AuthCard({
  testId,
  as: Page = 'main',
  children,
}: {
  testId: string;
  as?: 'main' | 'section';
  children: ReactNode;
}) {
  return (
    <Page data-testid={testId} className="mx-auto w-full max-w-sm px-4 py-12 sm:py-16">
      <div
        data-testid="auth-card"
        className="panel grid grid-cols-1 gap-4 p-6 text-center wrap-anywhere"
      >
        <span className="flex items-center justify-center gap-2 text-ink">
          <Brand />
        </span>
        {children}
      </div>
    </Page>
  );
}
