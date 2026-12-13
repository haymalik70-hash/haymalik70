import { DEFAULT_CENTER_LOGO } from '../data/clinics.ts';

interface FooterProps {
  centerName: string;
  logoUrl?: string;
  hotline: string;
  onOpenHome?: () => void;
  onOpenComplaints?: () => void;
  onJumpToPhoneLookup?: () => void;
  onJumpToPhoneCancel?: () => void;
}

export function Footer({
  centerName,
  logoUrl,
  hotline,
  onOpenHome,
  onOpenComplaints,
  onJumpToPhoneLookup,
  onJumpToPhoneCancel,
}: FooterProps) {
  return (
    <footer className="bg-white border-t border-slate-200 py-10">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col md:flex-row items-start md:items-center justify-between gap-6 text-sm text-slate-600">
        <div className="flex items-start gap-3">
          <img
            src={logoUrl || DEFAULT_CENTER_LOGO}
            onError={(e) => {
              e.currentTarget.src = DEFAULT_CENTER_LOGO;
            }}
            alt={`شعار ${centerName}`}
            className="w-11 h-11 rounded-lg object-contain bg-white border border-slate-200 p-0.5 shrink-0"
          />
          <div className="space-y-1">
            <p className="font-display text-base font-bold text-slate-900">{centerName}</p>
            <p className="text-xs text-slate-500">
              حجز المواعيد الطبية أونلاين · الباطنة، الجراحة، الجلدية، العظام، الأسنان، العلاج
              الطبيعي، النساء، تنظيم الأسرة، الروماتيد، الرمد (العيون)، تخاطب وسلوك، أنف وأذن
              وحنجرة، ومعمل التحاليل
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-6 text-xs text-slate-500">
          <button
            type="button"
            onClick={onOpenHome}
            className="hover:text-slate-900 transition-colors cursor-pointer"
          >
            الصفحة الرئيسية
          </button>
          <button
            type="button"
            onClick={onJumpToPhoneLookup}
            className="hover:text-slate-900 transition-colors cursor-pointer"
          >
            الاستعلام برقم التليفون
          </button>
          <button
            type="button"
            onClick={onJumpToPhoneCancel}
            className="hover:text-rose-700 transition-colors cursor-pointer"
          >
            إلغاء الكشف برقم التليفون
          </button>
          <button
            type="button"
            onClick={onOpenComplaints}
            className="hover:text-slate-900 transition-colors cursor-pointer"
          >
            متابعة رد الإدارة
          </button>
          <span className="tabular-nums">هاتف الاستعلامات: {hotline}</span>
        </div>
      </div>
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 mt-6 pt-5 border-t border-slate-100 text-center">
        <p className="inline-flex flex-wrap items-center justify-center gap-x-2 gap-y-1 text-xs text-slate-600">
          <span className="font-medium">مسئول تكنولوجيا المعلومات: م . محمد راشد</span>
          <span aria-hidden="true" className="text-slate-300">|</span>
          <span dir="ltr" className="font-mono font-semibold text-teal-800 tabular-nums">
            01284833995 - 01018883648
          </span>
        </p>
      </div>
    </footer>
  );
}
