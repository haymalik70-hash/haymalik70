import { useEffect, useMemo, useState } from 'react';
import { QrCode } from 'lucide-react';
import QRCode from 'qrcode';
import { getPublicBookingUrl } from '../utils/portalUrl.ts';

interface MiniBookingQRProps {
  variant?: 'icon' | 'card';
  onClick?: () => void;
}

export function MiniBookingQR({ variant = 'card', onClick }: MiniBookingQRProps) {
  const [qrDataUrl, setQrDataUrl] = useState<string>('');

  const portalUrl = useMemo(() => getPublicBookingUrl('/book'), []);

  useEffect(() => {
    let active = true;
    QRCode.toDataURL(portalUrl, {
      margin: 1,
      width: 128,
      color: {
        dark: '#0f172a',
        light: '#ffffff',
      },
    })
      .then((url) => {
        if (active) setQrDataUrl(url);
      })
      .catch(() => {
        if (active) setQrDataUrl('');
      });
    return () => {
      active = false;
    };
  }, [portalUrl]);

  if (variant === 'icon') {
    return (
      <button
        type="button"
        onClick={onClick}
        title="باركود صفحة الحجز (اضغط للتكبير أو النسخ)"
        aria-label="باركود صفحة الحجز"
        className="inline-flex items-center gap-1.5 p-1.5 pr-2 bg-white hover:bg-teal-50 border border-slate-200 hover:border-teal-300 rounded-lg transition-colors cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-700"
      >
        {qrDataUrl ? (
          <img
            src={qrDataUrl}
            alt="باركود صفحة الحجز المصغر"
            className="w-6 h-6 object-contain shrink-0 rounded-xs"
          />
        ) : (
          <QrCode className="w-5 h-5 text-teal-700 shrink-0" aria-hidden="true" />
        )}
        <span className="hidden sm:inline text-xs font-semibold text-slate-700 whitespace-nowrap">
          باركود الحجز
        </span>
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={onClick}
      className="group flex items-center gap-3 text-right rounded-lg p-1.5 -m-1.5 hover:bg-teal-50/70 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-700"
      title="اضغط لتكبير باركود صفحة الحجز أو نسخ الرابط"
    >
      <div className="w-14 h-14 bg-white border border-slate-200 group-hover:border-teal-400 rounded-lg p-1 flex items-center justify-center shrink-0 shadow-2xs transition-colors">
        {qrDataUrl ? (
          <img
            src={qrDataUrl}
            alt="باركود صفحة الحجز المباشر"
            className="w-full h-full object-contain"
          />
        ) : (
          <QrCode className="w-7 h-7 text-teal-700" aria-hidden="true" />
        )}
      </div>
      <div className="space-y-0.5 min-w-0">
        <p className="text-sm font-display font-bold text-slate-900 group-hover:text-teal-800 transition-colors">
          باركود صفحة الحجز
        </p>
        <p className="text-xs text-slate-600 leading-snug">
          مصغر للمسح السريع أو اضغط للتكبير
        </p>
      </div>
    </button>
  );
}
