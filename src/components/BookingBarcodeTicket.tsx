import { useEffect, useMemo, useState } from 'react';
import { Check, Copy, Download, Link2, Printer } from 'lucide-react';
import QRCode from 'qrcode';
import type { Booking } from '../types.ts';
import { formatIsoDateArabic } from '../utils/dates.ts';
import { getPublicBookingUrl } from '../utils/portalUrl.ts';

import { DEFAULT_CENTER_LOGO } from '../data/clinics.ts';

interface BookingBarcodeTicketProps {
  booking: Booking;
  compact?: boolean;
  centerName?: string;
  logoUrl?: string;
}

function generateDeterministicBars(code: string): { x: number; width: number }[] {
  const bars: { x: number; width: number }[] = [];
  let cursor = 4;

  // Start guard bars
  bars.push({ x: cursor, width: 2 });
  cursor += 4;
  bars.push({ x: cursor, width: 2 });
  cursor += 5;

  for (let i = 0; i < code.length; i++) {
    const charCode = code.charCodeAt(i);
    const pattern = [
      (charCode % 3) + 1,
      ((charCode >> 1) % 2) + 1,
      ((charCode >> 2) % 3) + 1,
      ((charCode >> 3) % 2) + 1,
    ];
    for (let j = 0; j < pattern.length; j++) {
      const w = pattern[j];
      if (j % 2 === 0) {
        bars.push({ x: cursor, width: w });
      }
      cursor += w + 1.5;
    }
    cursor += 1.5;
  }

  // End guard bars
  bars.push({ x: cursor, width: 2 });
  cursor += 4;
  bars.push({ x: cursor, width: 2 });

  return bars;
}

export function getBookingShareUrl(referenceCode: string): string {
  return getPublicBookingUrl(`/book?ref=${encodeURIComponent(referenceCode)}`);
}

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

export function BookingBarcodeTicket({
  booking,
  compact = false,
  centerName = 'جمعية رعاية المرضى',
  logoUrl,
}: BookingBarcodeTicketProps) {
  const effectiveLogo = logoUrl || DEFAULT_CENTER_LOGO;
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [copied, setCopied] = useState(false);
  const [downloadingTicket, setDownloadingTicket] = useState(false);

  const shareUrl = useMemo(() => getBookingShareUrl(booking.referenceCode), [booking.referenceCode]);
  const bars = useMemo(() => generateDeterministicBars(booking.referenceCode), [booking.referenceCode]);
  const totalBarWidth = useMemo(() => {
    const last = bars[bars.length - 1];
    return last ? last.x + last.width + 6 : 220;
  }, [bars]);

  useEffect(() => {
    let active = true;
    QRCode.toDataURL(shareUrl, {
      margin: 1,
      width: 240,
      color: {
        dark: '#0f172a',
        light: '#ffffff',
      },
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
  }, [shareUrl]);

  async function handleCopyLink() {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard blocked fallback: select nothing silently
    }
  }

  function handleDownloadQr() {
    if (!qrDataUrl) return;
    const link = document.createElement('a');
    link.href = qrDataUrl;
    link.download = `booking-${booking.referenceCode}.png`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  }

  async function handleDownloadTicket() {
    if (downloadingTicket) return;
    setDownloadingTicket(true);

    try {
      if (document.fonts?.ready) {
        await document.fonts.ready;
      }

      const qrDataUrl = await QRCode.toDataURL(shareUrl, {
        width: 320,
        margin: 1,
        color: {
          dark: '#0f172a',
          light: '#ffffff',
        },
      }).catch(() => '');
      const [qrImg, logoImg] = await Promise.all([
        qrDataUrl ? loadImage(qrDataUrl) : Promise.resolve(null),
        loadImage(effectiveLogo).then((img) => img ?? loadImage(DEFAULT_CENTER_LOGO)),
      ]);

      const infoRows: { label: string; value: string; ltr?: boolean; accent?: boolean }[] = [
        { label: 'اسم المريض', value: booking.patientName },
        {
          label: 'السن',
          value: `${booking.patientAge} سنة${booking.patientGender ? ` · ${booking.patientGender}` : ''}`,
        },
        { label: 'رقم التليفون', value: booking.patientPhone, ltr: true },
        { label: 'العيادة', value: booking.clinicName },
        {
          label: booking.clinicId === 'radiology' ? 'نوع الأشعة' : 'نوع الكشف',
          value: booking.visitType,
        },
        {
          label: 'تاريخ وساعة الموعد',
          value: `${formatIsoDateArabic(booking.date)} · ${booking.timeSlot}`,
          accent: true,
        },
      ];

      if (booking.nationalId) {
        infoRows.push({ label: 'رقم البطاقة', value: booking.nationalId, ltr: true });
      }
      if (booking.address) {
        infoRows.push({ label: 'العنوان', value: booking.address });
      }

      const gridRowsCount = Math.ceil(infoRows.length / 2);
      const scale = 2;
      const width = 920;
      const cardPad = 36;
      const headerHeight = 128;
      const gridHeight = gridRowsCount * 92 + 24;
      const barcodeSectionHeight = 250;
      const footerHeight = 56;
      const height = cardPad * 2 + headerHeight + gridHeight + barcodeSectionHeight + footerHeight;

      const canvas = document.createElement('canvas');
      canvas.width = width * scale;
      canvas.height = height * scale;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      ctx.scale(scale, scale);

      // Outer subtle background
      ctx.fillStyle = '#f1f5f9';
      ctx.fillRect(0, 0, width, height);

      // Main ticket card
      const cardX = 20;
      const cardY = 20;
      const cardW = width - 40;
      const cardH = height - 40;

      ctx.save();
      ctx.shadowColor = 'rgba(15, 23, 42, 0.08)';
      ctx.shadowBlur = 18;
      ctx.shadowOffsetY = 6;
      ctx.fillStyle = '#ffffff';
      drawRoundedRect(ctx, cardX, cardY, cardW, cardH, 20);
      ctx.fill();
      ctx.restore();

      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 1.5;
      drawRoundedRect(ctx, cardX, cardY, cardW, cardH, 20);
      ctx.stroke();

      // Top teal banner inside card
      ctx.save();
      drawRoundedRect(ctx, cardX, cardY, cardW, headerHeight, 20);
      ctx.clip();
      ctx.fillStyle = '#0f766e';
      ctx.fillRect(cardX, cardY, cardW, headerHeight);
      ctx.fillStyle = '#115e59';
      ctx.fillRect(cardX, cardY + headerHeight - 8, cardW, 8);
      ctx.restore();

      // Header logo & text (RTL right-aligned)
      let headerTextX = cardX + cardW - cardPad;
      if (logoImg) {
        const logoBoxSize = 76;
        const logoBoxX = cardX + cardW - cardPad - logoBoxSize;
        const logoBoxY = cardY + 24;
        ctx.fillStyle = '#ffffff';
        drawRoundedRect(ctx, logoBoxX, logoBoxY, logoBoxSize, logoBoxSize, 12);
        ctx.fill();
        const pad = 4;
        const avail = logoBoxSize - pad * 2;
        const ratio = Math.min(avail / logoImg.naturalWidth, avail / logoImg.naturalHeight);
        const drawW = logoImg.naturalWidth * ratio;
        const drawH = logoImg.naturalHeight * ratio;
        ctx.drawImage(
          logoImg,
          logoBoxX + (logoBoxSize - drawW) / 2,
          logoBoxY + (logoBoxSize - drawH) / 2,
          drawW,
          drawH
        );
        headerTextX = logoBoxX - 18;
      }

      ctx.direction = 'rtl';
      ctx.textAlign = 'right';
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 26px "Cairo", "IBM Plex Sans Arabic", sans-serif';
      ctx.fillText(centerName, headerTextX, cardY + 56);

      ctx.fillStyle = '#ccfbf1';
      ctx.font = '600 16px "IBM Plex Sans Arabic", "Cairo", sans-serif';
      ctx.fillText('تذكرة حجز موعد طبي إلكتروني', headerTextX, cardY + 88);

      // Left side of header: queue number & reference code
      const leftBadgeX = cardX + cardPad;
      ctx.direction = 'rtl';
      ctx.textAlign = 'left';
      if (booking.queueNumber) {
        ctx.fillStyle = '#ffffff';
        ctx.font = 'bold 24px "Cairo", "IBM Plex Sans Arabic", sans-serif';
        ctx.fillText(`أنت رقم ${booking.queueNumber}`, leftBadgeX, cardY + 54);
      }
      ctx.fillStyle = '#f0fdfa';
      ctx.font = 'bold 16px "IBM Plex Mono", monospace';
      ctx.fillText(booking.referenceCode, leftBadgeX, cardY + 86);

      // Status pill in header bottom-left
      const statusLabel =
        booking.status === 'confirmed'
          ? 'الحالة: مؤكد'
          : booking.status === 'completed'
          ? 'الحالة: مكتمل'
          : 'الحالة: ملغي';
      ctx.fillStyle = booking.status === 'cancelled' ? '#fecdd3' : '#99f6e4';
      ctx.font = 'bold 13px "IBM Plex Sans Arabic", sans-serif';
      ctx.fillText(statusLabel, leftBadgeX, cardY + 109);

      // Booking details 2-column grid
      const contentStartY = cardY + headerHeight + 24;
      const colGap = 18;
      const colW = (cardW - cardPad * 2 - colGap) / 2;
      const rowH = 78;
      const rowGap = 14;

      infoRows.forEach((item, index) => {
        const row = Math.floor(index / 2);
        const col = index % 2; // col 0 = right column (RTL), col 1 = left column
        const boxX =
          col === 0 ? cardX + cardW - cardPad - colW : cardX + cardPad;
        const boxY = contentStartY + row * (rowH + rowGap);

        ctx.fillStyle = '#f8fafc';
        drawRoundedRect(ctx, boxX, boxY, colW, rowH, 12);
        ctx.fill();
        ctx.strokeStyle = '#e2e8f0';
        ctx.lineWidth = 1;
        drawRoundedRect(ctx, boxX, boxY, colW, rowH, 12);
        ctx.stroke();

        ctx.direction = 'rtl';
        ctx.textAlign = 'right';
        ctx.fillStyle = '#64748b';
        ctx.font = '600 13px "IBM Plex Sans Arabic", sans-serif';
        ctx.fillText(item.label, boxX + colW - 16, boxY + 26);

        ctx.fillStyle = item.accent ? '#0f766e' : '#0f172a';
        ctx.font = item.ltr
          ? 'bold 17px "IBM Plex Mono", monospace'
          : 'bold 17px "IBM Plex Sans Arabic", "Cairo", sans-serif';
        if (item.ltr) {
          ctx.direction = 'ltr';
          ctx.textAlign = 'right';
        } else {
          ctx.direction = 'rtl';
          ctx.textAlign = 'right';
        }
        ctx.fillText(item.value, boxX + colW - 16, boxY + 56, colW - 32);
      });

      // Ticket tear-line divider
      const dividerY = contentStartY + gridRowsCount * (rowH + rowGap) + 6;
      ctx.save();
      ctx.setLineDash([7, 6]);
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(cardX + 24, dividerY);
      ctx.lineTo(cardX + cardW - 24, dividerY);
      ctx.stroke();
      ctx.restore();

      // Barcode + QR section
      const qrSectionY = dividerY + 24;
      const qrBoxSize = 186;
      const qrBoxX = cardX + cardPad;

      ctx.fillStyle = '#ffffff';
      drawRoundedRect(ctx, qrBoxX, qrSectionY, qrBoxSize, qrBoxSize + 24, 14);
      ctx.fill();
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 1.2;
      drawRoundedRect(ctx, qrBoxX, qrSectionY, qrBoxSize, qrBoxSize + 24, 14);
      ctx.stroke();

      if (qrImg) {
        ctx.drawImage(qrImg, qrBoxX + 16, qrSectionY + 12, qrBoxSize - 32, qrBoxSize - 32);
      }

      ctx.direction = 'rtl';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#475569';
      ctx.font = '600 12px "IBM Plex Sans Arabic", sans-serif';
      ctx.fillText('امسح الرمز لفتح التذكرة', qrBoxX + qrBoxSize / 2, qrSectionY + qrBoxSize + 8);

      // Right side: Linear barcode card + instructions
      const barBoxX = qrBoxX + qrBoxSize + 24;
      const barBoxW = cardX + cardW - cardPad - barBoxX;
      const barBoxH = qrBoxSize + 24;

      ctx.fillStyle = '#f8fafc';
      drawRoundedRect(ctx, barBoxX, qrSectionY, barBoxW, barBoxH, 14);
      ctx.fill();
      ctx.strokeStyle = '#e2e8f0';
      ctx.lineWidth = 1.2;
      drawRoundedRect(ctx, barBoxX, qrSectionY, barBoxW, barBoxH, 14);
      ctx.stroke();

      // White inner strip for linear barcode
      const innerPad = 22;
      const stripX = barBoxX + innerPad;
      const stripY = qrSectionY + 22;
      const stripW = barBoxW - innerPad * 2;
      const stripH = 104;

      ctx.fillStyle = '#ffffff';
      drawRoundedRect(ctx, stripX, stripY, stripW, stripH, 10);
      ctx.fill();
      ctx.strokeStyle = '#e2e8f0';
      drawRoundedRect(ctx, stripX, stripY, stripW, stripH, 10);
      ctx.stroke();

      // Draw bars centered inside strip
      const desiredBarWidth = Math.min(stripW - 48, 360);
      const barScale = desiredBarWidth / totalBarWidth;
      const barOriginX = stripX + (stripW - desiredBarWidth) / 2;
      const barOriginY = stripY + 14;
      ctx.fillStyle = '#0f172a';
      bars.forEach((bar) => {
        ctx.fillRect(
          barOriginX + bar.x * barScale,
          barOriginY,
          Math.max(1.5, bar.width * barScale),
          54
        );
      });

      ctx.direction = 'ltr';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#334155';
      ctx.font = 'bold 15px "IBM Plex Mono", monospace';
      ctx.fillText(booking.referenceCode, stripX + stripW / 2, stripY + 90);

      // Reception instruction text
      ctx.direction = 'rtl';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#0f172a';
      ctx.font = 'bold 15px "IBM Plex Sans Arabic", "Cairo", sans-serif';
      ctx.fillText(
        'اعرض هذه التذكرة عند شباك الاستقبال لتسجيل الدخول الفوري',
        barBoxX + barBoxW / 2,
        qrSectionY + 158
      );

      ctx.fillStyle = '#64748b';
      ctx.font = '500 13px "IBM Plex Sans Arabic", sans-serif';
      ctx.fillText(
        'نتمنى لكم الشفاء العاجل · منظومة الحجز الإلكتروني',
        barBoxX + barBoxW / 2,
        qrSectionY + 184
      );

      // Bottom subtle caption inside card
      ctx.direction = 'rtl';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#64748b';
      ctx.font = '500 12px "IBM Plex Sans Arabic", sans-serif';
      ctx.fillText(
        `${centerName} · كود التذكرة: ${booking.referenceCode}`,
        cardX + cardW / 2,
        cardY + cardH - 18
      );

      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob((b) => resolve(b), 'image/png')
      );

      const downloadUrl = blob ? URL.createObjectURL(blob) : canvas.toDataURL('image/png');
      const link = document.createElement('a');
      link.href = downloadUrl;
      link.download = `ticket-${booking.referenceCode}.png`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      if (blob) {
        window.setTimeout(() => URL.revokeObjectURL(downloadUrl), 1000);
      }
    } finally {
      setDownloadingTicket(false);
    }
  }

  return (
    <div className="bg-slate-50 border border-slate-200 rounded-xl p-5 space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-200">
        <div className="flex items-center gap-3">
          <img
            src={effectiveLogo}
            onError={(e) => {
              e.currentTarget.src = DEFAULT_CENTER_LOGO;
            }}
            alt={`شعار ${centerName}`}
            className="w-11 h-11 rounded-lg object-contain bg-white border border-slate-200 p-0.5 shrink-0"
          />
          <div>
            <h4 className="font-display text-base font-bold text-slate-900">
              باركود ورابط الحجز الإلكتروني
            </h4>
            <p className="text-xs text-slate-500">
              اعرض رمز الباركود عند الاستقبال لتسجيل الدخول الفوري
            </p>
          </div>
        </div>

        <div className="text-right sm:text-left tabular-nums">
          {booking.queueNumber && (
            <span className="block text-sm font-bold text-slate-900">
              أنت رقم {booking.queueNumber}
            </span>
          )}
          <span className="font-mono text-xs font-semibold text-teal-800">
            {booking.referenceCode}
          </span>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-12 gap-5 items-center">
        {/* QR Code Box */}
        <div className="md:col-span-4 flex flex-col items-center justify-center bg-white border border-slate-200 rounded-lg p-4">
          {qrDataUrl ? (
            <img
              src={qrDataUrl}
              alt={`رمز QR للحجز ${booking.referenceCode}`}
              className="w-36 h-36 object-contain"
            />
          ) : (
            <div className="w-36 h-36 bg-slate-100 rounded flex items-center justify-center text-xs text-slate-400">
              جاري التوليد...
            </div>
          )}
          <span className="text-[11px] text-slate-500 mt-1.5">امسح الرمز لفتح تفاصيل الحجز</span>
        </div>

        {/* Linear Barcode + Link */}
        <div className="md:col-span-8 space-y-4">
          <div className="bg-white border border-slate-200 rounded-lg p-4 flex flex-col items-center justify-center">
            <svg
              viewBox={`0 0 ${totalBarWidth} 48`}
              className="w-full max-w-[280px] h-12"
              role="img"
              aria-label={`باركود المرجع ${booking.referenceCode}`}
            >
              {bars.map((bar, idx) => (
                <rect
                  key={`${bar.x}-${idx}`}
                  x={bar.x}
                  y={2}
                  width={bar.width}
                  height={40}
                  fill="#0f172a"
                />
              ))}
            </svg>
            <span className="font-mono text-xs tracking-[0.22em] text-slate-700 mt-1 tabular-nums">
              {booking.referenceCode}
            </span>
          </div>

          <div className="space-y-1.5">
            <label className="flex items-center gap-1.5 text-xs font-medium text-slate-700">
              <Link2 className="w-3.5 h-3.5 text-teal-700" aria-hidden="true" />
              <span>رابط الحجز المباشر</span>
            </label>
            <div className="flex items-stretch gap-2">
              <input
                type="text"
                readOnly
                dir="ltr"
                value={shareUrl}
                onFocus={(e) => e.currentTarget.select()}
                aria-label="رابط الحجز المباشر"
                className="flex-1 min-w-0 bg-white border border-slate-300 rounded-lg px-3 py-2 text-xs font-mono text-slate-700 focus:outline-none focus:border-teal-700"
              />
              <button
                type="button"
                onClick={handleCopyLink}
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
                    <span>نسخ الرابط</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {!compact && (
            <p className="text-xs text-slate-500">
              الموعد: {formatIsoDateArabic(booking.date)} · {booking.timeSlot} ·{' '}
              {booking.clinicName}
            </p>
          )}
        </div>
      </div>

      <div className="pt-3 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={handleDownloadTicket}
            disabled={downloadingTicket}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:bg-slate-400 rounded-lg shadow-xs transition-colors cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{downloadingTicket ? 'جاري تجهيز التذكرة...' : 'تحميل تذكرة الحجز (صورة)'}</span>
          </button>

          <button
            type="button"
            onClick={handleDownloadQr}
            disabled={!qrDataUrl}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-800 bg-white border border-slate-300 hover:border-slate-400 rounded-lg transition-colors cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            <span>تحميل الباركود (PNG)</span>
          </button>
        </div>

        <button
          type="button"
          onClick={() => window.print()}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 hover:text-slate-900 cursor-pointer"
        >
          <Printer className="w-3.5 h-3.5" aria-hidden="true" />
          <span>طباعة التذكرة</span>
        </button>
      </div>
    </div>
  );
}
