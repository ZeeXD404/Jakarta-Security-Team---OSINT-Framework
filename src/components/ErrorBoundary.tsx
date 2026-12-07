import React from "react";
import { AlertTriangle, RotateCcw, Home } from "lucide-react";

interface ErrorBoundaryProps {
  children: React.ReactNode;
  moduleName?: string;
  onResetToHome?: () => void;
}

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  declare props: ErrorBoundaryProps;
  declare state: ErrorBoundaryState;
  declare setState: (
    nextState: Partial<ErrorBoundaryState> | ((prevState: ErrorBoundaryState) => Partial<ErrorBoundaryState>)
  ) => void;

  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = {
      hasError: false,
      errorMessage: ""
    };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error?.message || "Terjadi kesalahan render yang tidak terduga."
    };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error(`[ErrorBoundary:${this.props.moduleName || "App"}]`, error, info.componentStack);
  }

  private handleRetry = () => {
    this.setState({ hasError: false, errorMessage: "" });
  };

  private handleBackHome = () => {
    this.setState({ hasError: false, errorMessage: "" });
    this.props.onResetToHome?.();
  };

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div className="min-h-[320px] flex items-center justify-center p-4 sm:p-6">
        <div className="max-w-lg w-full tactical-card border-cyber-red/60 bg-black/90 p-6 space-y-4 font-mono">
          <div className="flex items-start gap-3">
            <AlertTriangle className="size-6 text-cyber-red shrink-0 mt-0.5" />
            <div className="space-y-1 min-w-0">
              <h3 className="text-sm font-bold text-white uppercase tracking-wider">
                Pemulihan Modul · {this.props.moduleName || "Antarmuka"}
              </h3>
              <p className="text-xs text-gray-300 leading-relaxed">
                Modul mengalami gangguan sementara saat memproses respons atau data. Sistem telah mengisolasi error agar aplikasi tetap berjalan normal.
              </p>
            </div>
          </div>

          <div className="bg-black/70 border border-cyber-border p-3 text-[11px] text-red-300 break-words">
            {this.state.errorMessage}
          </div>

          <div className="flex flex-wrap items-center gap-2.5 pt-1">
            <button
              type="button"
              onClick={this.handleRetry}
              className="min-h-[40px] px-4 py-2 bg-cyber-red text-black font-bold text-xs uppercase tracking-wider hover:bg-white transition-colors flex items-center gap-2 cursor-pointer"
            >
              <RotateCcw className="size-3.5" />
              <span>Muat Ulang Modul</span>
            </button>

            {this.props.onResetToHome ? (
              <button
                type="button"
                onClick={this.handleBackHome}
                className="min-h-[40px] px-4 py-2 border border-cyber-border bg-black text-gray-200 hover:border-cyber-red hover:text-white text-xs uppercase tracking-wider flex items-center gap-2 transition-colors cursor-pointer"
              >
                <Home className="size-3.5" />
                <span>Pohon Framework</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="min-h-[40px] px-4 py-2 border border-cyber-border bg-black text-gray-200 hover:border-cyber-red hover:text-white text-xs uppercase tracking-wider flex items-center gap-2 transition-colors cursor-pointer"
              >
                <RotateCcw className="size-3.5" />
                <span>Muat Ulang Halaman</span>
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }
}

export default ErrorBoundary;
