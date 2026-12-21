import React from 'react';
import { useGameStore } from '../core/gameStore';

interface ErrorBoundaryProps {
  children: React.ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error?.message || 'Unexpected runtime error',
    };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error('[ErrorBoundary] Caught error:', error, info.componentStack);
  }

  handleSafeRecover = () => {
    // Reset FSM back to IDLE without wiping localStorage save data
    useGameStore.getState().resetToIdleSafe();
    this.setState({ hasError: false, errorMessage: '' });
  };

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#0B1020] text-slate-100 flex items-center justify-center p-6">
          <div className="w-full max-w-[380px] rounded-2xl border border-[#FF2E54]/40 bg-[#131B33] p-6 shadow-xl">
            <div className="text-xs font-mono uppercase tracking-widest text-[#FF2E54] mb-2">
              RUNTIME EXCEPTION CAUGHT
            </div>
            <h1 className="text-lg font-bold mb-2">안전 복구 모드가 활성화되었습니다</h1>
            <p className="text-xs text-slate-300 mb-4 leading-relaxed">
              일시적인 화면 오류가 발생했지만 세이브 데이터는 안전하게 보존되었습니다.
            </p>
            <pre className="text-[11px] font-mono bg-[#0B1020] text-[#FF2E54] p-3 rounded-lg overflow-x-auto mb-5">
              {this.state.errorMessage}
            </pre>
            <button
              type="button"
              onClick={this.handleSafeRecover}
              className="w-full py-3 rounded-xl bg-[#00F0FF] text-[#0B1020] font-bold text-sm active:scale-95 transition"
            >
              세이브 유지하고 IDLE로 복구
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
