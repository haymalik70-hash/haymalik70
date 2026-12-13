import { Component, type ErrorInfo, type ReactNode } from 'react';

interface ErrorBoundaryProps {
  children: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = {
    hasError: false,
    message: '',
  };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error.message || 'حدث خطأ غير متوقع في التطبيق.',
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Application ErrorBoundary:', error, info);
  }

  render() {
    if (this.state.hasError) {
      let friendly = 'حدث خطأ أثناء الاتصال بقاعدة البيانات أو معالجة الطلب.';
      if (this.state.message.includes('Missing or insufficient permissions')) {
        friendly = 'ليس لديك صلاحية تنفيذ هذا الإجراء في قاعدة البيانات.';
      }
      return (
        <div
          dir="rtl"
          className="min-h-screen flex items-center justify-center bg-slate-50 p-6 text-slate-900"
        >
          <div className="max-w-md w-full bg-white border border-rose-200 rounded-xl p-6 space-y-4 text-center shadow-sm">
            <h1 className="font-display text-lg font-bold text-rose-800">
              تعذر إتمام العملية
            </h1>
            <p className="text-sm text-slate-600 leading-relaxed">{friendly}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-5 py-2.5 text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg cursor-pointer"
            >
              إعادة تحميل الصفحة
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
