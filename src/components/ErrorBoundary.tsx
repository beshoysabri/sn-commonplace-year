import { Component, type ReactNode } from 'react';

interface Props {
  children: ReactNode;
  /** The note's text, shown when nothing else can be. */
  text?: () => string;
  /** Trying again starts afresh when this changes. */
  resetKey?: unknown;
}

/** If drawing fails, the note's text stays readable instead of a blank page. */
export class ErrorBoundary extends Component<Props, { failed: boolean; key: unknown }> {
  state = { failed: false, key: this.props.resetKey };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  static getDerivedStateFromProps(props: Props, state: { failed: boolean; key: unknown }) {
    return props.resetKey === state.key ? null : { failed: false, key: props.resetKey };
  }

  render() {
    if (!this.state.failed) return this.props.children;
    const text = this.props.text?.();
    return (
      <div className="cp-plain">
        <h2 className="cp-plain-title">This part could not be shown</h2>
        <p className="cp-plain-line">Your lessons are safe in the note.</p>
        <button type="button" className="cp-btn cp-btn-primary" onClick={() => this.setState({ failed: false })}>
          Try again
        </button>
        {text && <pre className="cp-plain-text">{text}</pre>}
      </div>
    );
  }
}
