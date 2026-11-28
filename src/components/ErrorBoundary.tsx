import { Component, type ErrorInfo, type ReactNode } from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error.message || 'An unexpected error occurred.',
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('Application ErrorBoundary caught:', error, info.componentStack);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="h-screen w-screen flex items-center justify-center p-6 bg-[#ECEEF2] dark:bg-[#050507] text-zinc-900 dark:text-zinc-100">
          <div className="max-w-md w-full rounded-2xl border border-zinc-200 dark:border-white/[0.1] bg-white dark:bg-[#101016] p-6 shadow-xl space-y-4">
            <div className="flex items-center gap-2.5 text-amber-600 dark:text-amber-400">
              <AlertTriangle className="w-5 h-5 shrink-0" />
              <h1 className="text-sm font-semibold">Something went wrong</h1>
            </div>
            <p className="text-xs text-zinc-600 dark:text-zinc-400 leading-relaxed break-words">
              {this.state.message.startsWith('{')
                ? 'A cloud permissions or sync error occurred. Try reloading or signing in again.'
                : this.state.message}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg btn-primary-platinum text-xs font-semibold"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reload Prompt Studio</span>
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
