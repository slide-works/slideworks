import { Component, type ErrorInfo, type ReactNode } from 'react';
import { ADMIN_TRANSLATIONS_TEST_IDS as IDS } from './testIds';

// Catches what a part of the translations page throws on data that breaks the view contract (the every-pair map throws on
// a route that names no model), so the admin sees which part failed and why instead of a blank page.
export class PartErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state: { error: Error | null } = { error: null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Admin translations failed', error, info.componentStack);
  }

  render() {
    const { error } = this.state;
    if (error === null) return this.props.children;
    return (
      <div
        role="alert"
        data-testid={IDS.partError}
        className="panel grid gap-1 px-4 py-3 text-meta"
      >
        <p className="font-semibold text-bad">This part of the page couldn't be shown.</p>
        <p className="text-ink-muted">{error.message}</p>
        <p className="text-ink-muted">
          Reload the page. If it keeps happening, the server's answer is wrong.
        </p>
      </div>
    );
  }
}
