'use client';

import { Component, type ErrorInfo, type ReactNode } from 'react';
import { getDictionary } from '@/lib/i18n';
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
      const isEn =
        typeof document !== 'undefined' && /(?:^|; )kfj-lang=en(?:;|$)/.test(document.cookie);
      const t = getDictionary(isEn ? 'en' : 'id');
      return (
        <ErrorState
          title={this.props.title ?? t.errors.genericTitle}
          description={this.props.description ?? t.errors.genericBody}
          action={
            <Button
              variant="secondary"
              size="sm"
              onClick={() => this.setState({ hasError: false })}
            >
              {this.props.retryLabel ?? t.common.retry}
            </Button>
          }
        />
      );
    }

    return this.props.children;
  }
}
