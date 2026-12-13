import { useEffect, useMemo, useState } from 'react';
import { Check, Copy, Download, ExternalLink, Globe, Link2, X } from 'lucide-react';
import QRCode from 'qrcode';
import type { Clinic } from '../types.ts';
import { getPublicBookingUrl, getStandaloneAppUrl } from '../utils/portalUrl.ts';

interface ClinicLinkModalProps {
  clinic?: Clinic | null;
  visitType?: string;
  onClose: () => void;
}

export function ClinicLinkModal({ clinic, visitType, onClose }: ClinicLinkModalProps) {
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [copied, setCopied] = useState(false);
  const [linkMode, setLinkMode] = useState<'portal' | 'app'>('portal');

  const bookingPortalUrl = useMemo(() => {
    if (!clinic && linkMode === 'app') {
      return getStandaloneAppUrl('/');
    }
    if (!clinic) {
      return getPublicBookingUrl('/book');
    }
    const params = new URLSearchParams({ clinic: clinic.id });
    if (visitType) params.set('visit', visitType);
    return getPublicBookingUrl(`/book?${params.toString()}`);
  }, [clinic, visitType, linkMode]);

  useEffect(() => {
    let active = true;
    QRCode.toDataURL(bookingPortalUrl, {
      margin: 1,
      width: 280,
      color: { dark: '#0f172a', light: '#ffffff' },
    })
      .then((dataUrl) => {
        if (active) setQrDataUrl(dataUrl);
      })
      .catch(() => {
        if (active) setQrDataUrl('');
      });
    return () => {
      active = false;
    };
  }, [bookingPortalUrl]);

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(bookingPortalUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Ignore clipboard permission errors
    }
  }

  function handleDownload() {
    if (!qrDataUrl) return;
    const link = document.createElement('a');
    link.href = qrDataUrl;
    link.download = clinic
      ? `booking-${clinic.id}-qr.png`
      : linkMode === 'app'
      ? 'clinic-web-app-qr.png'
      : 'booking-portal-qr.png';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="clinic-link-title"
      className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4"
    >
      <div className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6 space-y-5">
        <div className="flex items-start justify-between gap-4 pb-3 border-b border-slate-200">
          <div>
            <h3 id="clinic-link-title" className="font-display text-lg font-bold text-slate-900">
              {clinic
                ? 'باركود ورابط حجز العيادة المستقل'
                : linkMode === 'app'
                ? 'رابط الويب المستقل للبرنامج'
                : 'رابط وباركود الحجز المستقل للمرضى'}
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              {clinic
                ? `${clinic.name}${visitType ? ` · ${visitType}` : ''} (صفحة حجز مستقلة بدون دخول للتطبيق)`
                : linkMode === 'app'
                ? 'فتح البرنامج مباشرة على متصفح الويب أو الهاتف بشكل مستقل عن AI Studio'
                : 'صفحة حجز مستقلة للمرضى فقط دون عرض الإعدادات أو سجل الحجوزات'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق النافذة"
            className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {!clinic && (
          <div
            role="tablist"
            aria-label="نوع الرابط المستقل"
            className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg"
          >
            <button
              type="button"
              role="tab"
              aria-selected={linkMode === 'portal'}
              onClick={() => setLinkMode('portal')}
              className={`py-2 px-3 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                linkMode === 'portal'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              بوابة حجز المرضى
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={linkMode === 'app'}
              onClick={() => setLinkMode('app')}
              className={`inline-flex items-center justify-center gap-1.5 py-2 px-3 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                linkMode === 'app'
                  ? 'bg-white text-teal-800 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Globe className="w-3.5 h-3.5" aria-hidden="true" />
              <span>رابط الويب للبرنامج</span>
            </button>
          </div>
        )}

        <div className="flex flex-col items-center justify-center bg-slate-50 border border-slate-200 rounded-xl p-5">
          {qrDataUrl ? (
            <img
              src={qrDataUrl}
              alt={clinic ? `باركود حجز ${clinic.name}` : 'باركود الرابط المستقل'}
              className="w-44 h-44 bg-white p-2 rounded-lg border border-slate-200 object-contain"
            />
          ) : (
            <div className="w-44 h-44 bg-slate-100 rounded-lg flex items-center justify-center text-xs text-slate-400">
              جاري التوليد...
            </div>
          )}
          <p className="text-xs text-slate-600 mt-3 text-center leading-relaxed">
            {linkMode === 'app' && !clinic
              ? 'افتح هذا الرابط من أي متصفح ويب على الكمبيوتر أو الهاتف للعمل على البرنامج مباشرة بشكل مستقل خارج AI Studio.'
              : 'عند فتح الرابط الدائم أو مسح الباركود يدخل المريض على صفحة الحجز المستقلة مباشرة دون الوصول لباقي التطبيق، وتظل مفتوحة للمرضى حتى عند قفل لوحة الإدارة.'}
          </p>
        </div>

        <div className="space-y-1.5">
          <label className="flex items-center gap-1.5 text-xs font-medium text-slate-700">
            <Link2 className="w-3.5 h-3.5 text-teal-700" aria-hidden="true" />
            <span>
              {linkMode === 'app' && !clinic
                ? 'رابط الويب المستقل للبرنامج'
                : 'رابط الحجز الدائم المستقل'}
            </span>
          </label>
          <div className="flex items-stretch gap-2">
            <input
              type="text"
              readOnly
              dir="ltr"
              value={bookingPortalUrl}
              onFocus={(e) => e.currentTarget.select()}
              className="flex-1 min-w-0 bg-slate-50 border border-slate-300 rounded-lg px-3 py-2 text-xs font-mono text-slate-700 focus:outline-none focus:border-teal-700"
            />
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {copied ? (
                <>
                  <Check className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>تم النسخ</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>نسخ</span>
                </>
              )}
            </button>
          </div>
        </div>

        <div className="pt-3 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleDownload}
              disabled={!qrDataUrl}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-800 border border-slate-300 hover:border-slate-400 rounded-lg transition-colors cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              <span>تحميل QR</span>
            </button>

            <a
              href={bookingPortalUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-teal-800 bg-teal-50 hover:bg-teal-100 rounded-lg transition-colors"
            >
              <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{linkMode === 'app' && !clinic ? 'فتح رابط الويب' : 'فتح صفحة الحجز'}</span>
            </a>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="px-3 py-2 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
          >
            إغلاق
          </button>
        </div>
      </div>
    </div>
  );
}
