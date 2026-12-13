import { ArrowRight, Lock, LogOut } from 'lucide-react';

interface StationAccessGateProps {
  stationTitle: string;
  requiredStationLabel: string;
  currentStationLabel: string;
  isEditor?: boolean;
  onSwitchFromLogin: () => void;
  onBackHome: () => void;
}

export function StationAccessGate({
  stationTitle,
  requiredStationLabel,
  currentStationLabel,
  isEditor = false,
  onSwitchFromLogin,
  onBackHome,
}: StationAccessGateProps) {
  return (
    <section
      aria-label={`قفل ${stationTitle}`}
      className="flex-1 flex items-center justify-center p-6 sm:p-10 min-h-[420px]"
    >
      <div className="max-w-lg w-full bg-slate-50 border border-slate-200 rounded-2xl p-6 sm:p-8 text-center space-y-5 shadow-xs">
        <div className="w-14 h-14 rounded-2xl bg-[#0B3B3C] text-[#5EEAD4] flex items-center justify-center mx-auto shadow-sm">
          <Lock className="w-7 h-7" aria-hidden="true" />
        </div>

        <div className="space-y-2">
          <h1 className="font-display text-xl sm:text-2xl font-extrabold text-slate-900">
            {stationTitle}
          </h1>
          <p className="text-sm text-slate-600 leading-relaxed">
            هذه الشاشة مقفلة حالياً في الجلسة الحالية ({currentStationLabel}).
            <br />
            {isEditor ? (
              <>
                الدخول إلى <strong>{stationTitle}</strong> متاح عند تسجيل الدخول كـ{' '}
                <strong className="text-[#0B3B3C]">إدارة</strong> أو اختيار محطة{' '}
                <strong className="text-[#0B3B3C]">{requiredStationLabel}</strong> من شاشة الدخول الرئيسية، وهو مقفول لحساب المحرر.
              </>
            ) : (
              <>
                الدخول إلى <strong>{stationTitle}</strong> متاح فقط عند اختيار محطة{' '}
                <strong className="text-[#0B3B3C]">{requiredStationLabel}</strong> من شاشة تسجيل الدخول الرئيسية خارج النظام.
              </>
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
          <button
            type="button"
            onClick={onSwitchFromLogin}
            className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-[#0B3B3C] hover:bg-[#114E50] rounded-xl transition-colors cursor-pointer whitespace-nowrap"
          >
            <LogOut className="w-4 h-4" aria-hidden="true" />
            <span>
              {isEditor
                ? `الخروج والدخول كإدارة أو (${requiredStationLabel})`
                : `الخروج والدخول كـ (${requiredStationLabel})`}
            </span>
          </button>

          <button
            type="button"
            onClick={onBackHome}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 text-sm font-semibold text-slate-700 bg-white hover:bg-slate-100 border border-slate-300 rounded-xl transition-colors cursor-pointer whitespace-nowrap"
          >
            <ArrowRight className="w-4 h-4" aria-hidden="true" />
            <span>العودة للرئيسية</span>
          </button>
        </div>
      </div>
    </section>
  );
}

