import { Component, type ReactNode } from 'react';

interface Props {
  /** What the box says: already translated. */
  title: string;
  detail: string;
  retry: string;
  testId: string;
  /** A new value (another document, another selection) tries again by itself. */
  resetKey?: unknown;
  children: ReactNode;
}

interface State {
  error: Error | null;
  resetKey: unknown;
}

/**
 * A part of the interface that fails shows a box instead of taking the whole window down (GEN-7): the
 * document lives in the editor's store, outside the failed part, and can still be saved.
 */
export class ErrorBoundary extends Component<Props, State> {
  override state: State = { error: null, resetKey: undefined };

  static getDerivedStateFromError(error: unknown): Partial<State> {
    return { error: error instanceof Error ? error : new Error(String(error)) };
  }

  static getDerivedStateFromProps(props: Props, state: State): Partial<State> | null {
    if (props.resetKey !== state.resetKey) return { resetKey: props.resetKey, error: null };
    return null;
  }

  override componentDidCatch(error: unknown): void {
    console.error('[music-writer] a part of the interface failed', error);
  }

  override render(): ReactNode {
    if (!this.state.error) return this.props.children;
    return (
      <div className="error-box" role="alert" data-testid={this.props.testId}>
        <strong>{this.props.title}</strong>
        <p>{this.props.detail}</p>
        <p className="muted">{this.state.error.message}</p>
        <button
          type="button"
          onClick={() => {
            this.setState({ error: null });
          }}
        >
          {this.props.retry}
        </button>
      </div>
    );
  }
}
