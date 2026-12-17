'use client';

import { Component, type ErrorInfo, type ReactNode } from 'react';
import { Button, ErrorState } from './Primitives';

interface Props {
  children: ReactNode;
  title?: string;
  description?: string;
  retryLabel?: string;
}

interface State {
  hasError: boolean;
}

export class SectionErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false };

  static getDerivedStateFromError(): State {
    return { hasError: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('SectionErrorBoundary caught error:', error, info.componentStack);
  }

  render() {
    if (this.state.hasError) {
      return (
        <ErrorState
          title={this.props.title ?? 'Bagian ini mengalami kendala sementara'}
          description={
            this.props.description ??
            'Komponen lain tetap dapat digunakan. Klik coba lagi untuk memuat ulang.'
          }
          action={
            <Button
              variant="secondary"
              size="sm"
              onClick={() => this.setState({ hasError: false })}
            >
              {this.props.retryLabel ?? 'Coba lagi'}
            </Button>
          }
        />
      );
    }

    return this.props.children;
  }
}
