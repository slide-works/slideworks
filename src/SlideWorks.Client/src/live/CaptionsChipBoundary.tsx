import { Component, type ErrorInfo, type ReactNode } from 'react';

type Props = { resetKey: unknown; children: ReactNode };
type State = { failed: boolean; key: unknown };

// Containment for the presenter's subtitles chip: when it throws (a language code the catalogue lacks), the chip alone
// draws nothing, so malformed room data can't blank the presenter window. It is not a fallback label: nothing is shown
// in its place. A new resetKey (the next room event) lets the chip try again.
export class CaptionsChipBoundary extends Component<Props, State> {
  state: State = { failed: false, key: this.props.resetKey };

  static getDerivedStateFromError(): Partial<State> {
    return { failed: true };
  }

  static getDerivedStateFromProps(props: Props, state: State): Partial<State> | null {
    return props.resetKey === state.key ? null : { failed: false, key: props.resetKey };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Subtitles chip failed', error, info.componentStack);
  }

  render() {
    return this.state.failed ? null : this.props.children;
  }
}
