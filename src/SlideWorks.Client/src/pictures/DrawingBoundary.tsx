import { Component, type ReactNode } from 'react';
import { reasonOf } from './reason';

// A drawing that throws while it renders would take the whole page with it, and the agent would wait for a page that
// never settles. This ends it with the reason instead.
export class DrawingBoundary extends Component<
  { onDone: (error: string) => void; children: ReactNode },
  { failed: boolean }
> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(thrown: unknown) {
    this.props.onDone(`Rendering failed: ${reasonOf(thrown)}`);
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}
