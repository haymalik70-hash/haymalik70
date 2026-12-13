import { useState } from 'react';
import { Check, Copy, Download, ExternalLink, Share, Smartphone, WifiOff, X } from 'lucide-react';
import { useOnlineStatus } from '../hooks/useOnlineStatus.ts';
import { usePWAInstall } from '../hooks/usePWAInstall.ts';
import { getPublicBookingUrl } from '../utils/portalUrl.ts';

function InstallGuideModal({
  isIOS,
  isInIframe,
  onClose,
}: {
  isIOS: boolean;
  isInIframe: boolean;
  onClose: () => void;
}) {
  const [copied, setCopied] = useState(false);
  const bookingAppUrl = getPublicBookingUrl('/?mode=book');

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(bookingAppUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Ignore clipboard failures
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="pwa-install-guide-title"
      className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/60 p-4"
    >
      <div className="w-full max-w-md rounded-2xl bg-white border border-slate-200 p-6 shadow-xl space-y-5 text-right">
        <div className="flex items-start justify-between gap-4 pb-3 border-b border-slate-200">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-lg bg-teal-50 text-teal-700 shrink-0">
              <Smartphone className="w-5 h-5" aria-hidden="true" />
            </div>
            <div>
              <h3 id="pwa-install-guide-title" className="font-display text-lg font-bold text-slate-900">
                تثبيت صفحة الحجز على الموبايل
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                لتشغيل صفحة الحجز كتطبيق مستقل على شاشة الهاتف
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
            className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-3.5 rounded-xl bg-teal-50 border border-teal-200 text-xs text-teal-950 space-y-2">
          <p className="font-semibold">
            {isInIframe
              ? 'للتثبيت المباشر على الموبايل، افتح رابط صفحة الحجز في متصفح الهاتف (Chrome أو Safari):'
              : 'رابط صفحة الحجز للتثبيت أو الفتح من متصفح الهاتف (Chrome أو Safari):'}
          </p>
          <div className="flex items-center gap-2">
            <input
              type="text"
              readOnly
              dir="ltr"
              value={bookingAppUrl}
              onFocus={(e) => e.currentTarget.select()}
              className="flex-1 min-w-0 bg-white border border-teal-200 rounded-lg px-2.5 py-1.5 text-xs font-mono text-slate-700"
            />
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg cursor-pointer shrink-0"
            >
              {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copied ? 'تم النسخ' : 'نسخ'}</span>
            </button>
          </div>
        </div>

        {isIOS ? (
          <ol className="space-y-2.5 text-sm text-slate-700 list-decimal list-inside leading-relaxed">
            <li>
              افتح صفحة الحجز في متصفح <strong>Safari</strong> على هاتف iPhone أو iPad.
            </li>
            <li className="flex flex-wrap items-center gap-1.5">
              <span>اضغط على أيقونة المشاركة</span>
              <Share className="w-4 h-4 text-teal-700 inline" aria-hidden="true" />
              <span>في شريط المتصفح بالأسفل.</span>
            </li>
            <li>
              مرر للأسفل واختر <strong>«إضافة إلى الشاشة الرئيسية» (Add to Home Screen)</strong> ثم اضغط <strong>«إضافة»</strong>.
            </li>
          </ol>
        ) : (
          <ol className="space-y-2.5 text-sm text-slate-700 list-decimal list-inside leading-relaxed">
            <li>
              افتح صفحة الحجز في متصفح <strong>Google Chrome</strong> أو <strong>Edge</strong> على الموبايل.
            </li>
            <li>
              اضغط على قائمة المتصفح (<strong>⋮</strong>) في الأعلى.
            </li>
            <li>
              اختر <strong>«تثبيت التطبيق» (Install app)</strong> أو <strong>«إضافة إلى الشاشة الرئيسية»</strong> ليظهر رمز العيادة كتطبيق على موبايلك.
            </li>
          </ol>
        )}

        <div className="pt-3 border-t border-slate-200 flex items-center justify-between gap-3">
          <a
            href={bookingAppUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-teal-800 bg-teal-50 hover:bg-teal-100 rounded-lg transition-colors"
          >
            <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
            <span>فتح صفحة الحجز في نافذة مستقلة</span>
          </a>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
          >
            إغلاق
          </button>
        </div>
      </div>
    </div>
  );
}

export function PWAInstallButton({
  compact = false,
  subtle = false,
  showWhenInstalled = false,
}: {
  compact?: boolean;
  subtle?: boolean;
  showWhenInstalled?: boolean;
}) {
  const { isInstallable, isInstalled, isIOS, isInIframe, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled && !showWhenInstalled) {
    return null;
  }

  async function handleClick() {
    if (!isInstalled && isInstallable) {
      const accepted = await install();
      if (accepted) return;
    }
    setShowGuide(true);
  }

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        className={`inline-flex items-center justify-center gap-1.5 font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
          compact
            ? 'px-3 py-2 text-xs text-teal-800 bg-teal-50 hover:bg-teal-100 border border-teal-200 rounded-lg'
            : subtle
            ? 'px-5 py-2.5 text-xs sm:text-sm text-teal-800 bg-teal-50 hover:bg-teal-100 border border-teal-200 rounded-xl'
            : 'px-4 py-2.5 text-xs sm:text-sm text-white bg-teal-700 hover:bg-teal-800 rounded-lg shadow-sm'
        }`}
      >
        {compact || subtle ? (
          <Smartphone className="w-4 h-4 shrink-0" aria-hidden="true" />
        ) : (
          <Download className="w-4 h-4 shrink-0" aria-hidden="true" />
        )}
        <span>
          {isInstalled
            ? 'مثبت على الجهاز (عرض الرابط)'
            : compact
            ? 'تثبيت التطبيق'
            : isInstallable
            ? 'تثبيت صفحة الحجز كتطبيق الآن'
            : 'تثبيت صفحة الحجز على الموبايل'}
        </span>
      </button>

      {showGuide && (
        <InstallGuideModal
          isIOS={isIOS}
          isInIframe={isInIframe}
          onClose={() => setShowGuide(false)}
        />
      )}
    </>
  );
}

export function PWAInstallCard({ showWhenInstalled = false }: { showWhenInstalled?: boolean }) {
  const { isInstallable, isInstalled, isIOS, isInIframe, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled && !showWhenInstalled) {
    return null;
  }

  async function handleClick() {
    if (!isInstalled && isInstallable) {
      const accepted = await install();
      if (accepted) return;
    }
    setShowGuide(true);
  }

  return (
    <>
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 sm:p-5 rounded-xl bg-white border border-teal-200 shadow-xs">
        <div className="flex items-start gap-3">
          <div className="p-2.5 rounded-xl bg-teal-50 text-teal-700 shrink-0">
            <Smartphone className="w-5 h-5" aria-hidden="true" />
          </div>
          <div className="space-y-1">
            <h3 className="font-display text-sm sm:text-base font-bold text-slate-900">
              تثبيت صفحة الحجز على الموبايل كتطبيق
            </h3>
            <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
              ثبّت بوابة حجز العيادات على شاشة هاتفك الرئيسية لتفتح مباشرة مثل تطبيقات الموبايل دون الحاجة لإعادة إدخال الرابط.
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={handleClick}
          className="inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs sm:text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Download className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>
            {isInstalled
              ? 'مثبت على الجهاز · نسخ رابط الموبايل'
              : isInstallable
              ? 'تثبيت التطبيق الآن'
              : 'تثبيت على الموبايل'}
          </span>
        </button>
      </div>

      {showGuide && (
        <InstallGuideModal
          isIOS={isIOS}
          isInIframe={isInIframe}
          onClose={() => setShowGuide(false)}
        />
      )}
    </>
  );
}

export function OfflineIndicator() {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-4 left-4 z-50 flex items-center gap-2 rounded-lg bg-amber-600 px-3.5 py-2 text-xs font-semibold text-white shadow-lg"
    >
      <WifiOff className="w-4 h-4 shrink-0" aria-hidden="true" />
      <span>لا يوجد اتصال بالإنترنت — يتم عرض البيانات المحفوظة مؤقتاً</span>
    </div>
  );
}
