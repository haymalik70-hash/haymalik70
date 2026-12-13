import { useMemo } from 'react';
import { BedDouble, Download, FileText, Printer, X } from 'lucide-react';
import type { Room } from '../types.ts';

interface RoomReportModalProps {
  room: Room;
  centerName: string;
  hotline: string;
  onClose: () => void;
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function RoomReportModal({
  room,
  centerName,
  hotline,
  onClose,
}: RoomReportModalProps) {
  const hasPatient = Boolean(room.patientName && room.patientName.trim().length > 0);

  const generatedAt = useMemo(
    () =>
      new Date().toLocaleString('ar-EG', {
        year: 'numeric',
        month: 'long',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      }),
    []
  );

  const isPaid =
    room.isBooked &&
    (room.paymentStatus === 'paid' ||
      (room.price > 0 && (room.paidAmount ?? 0) >= room.price) ||
      ((room.paidAmount ?? 0) > 0 && room.price === 0));
  const isPartialPaid = room.isBooked && !isPaid && (room.paidAmount ?? 0) > 0;
  const paymentStatusLabel = !room.isBooked
    ? 'غير محجوزة'
    : isPaid
    ? 'تم تأكيد الدفع من خلال الحسابات'
    : isPartialPaid
    ? 'تم تأكيد دفعة من الحسابات'
    : 'بانتظار تأكيد الدفع من الحسابات';

  function handlePrint() {
    document.body.classList.add('printing-room-report');
    const cleanup = () => {
      document.body.classList.remove('printing-room-report');
      window.removeEventListener('afterprint', cleanup);
    };
    window.addEventListener('afterprint', cleanup);
    window.print();
    window.setTimeout(cleanup, 1000);
  }

  function handleDownloadHtml() {
    const patientSectionHtml = hasPatient
      ? `
      <h2 class="section-title">بيانات المريض المسجل بالغرفة</h2>
      <div class="grid">
        <div class="item"><label>اسم المريض</label><strong>${escapeHtml(room.patientName ?? '')}</strong></div>
        <div class="item"><label>السن</label><strong>${typeof room.patientAge === 'number' ? `${room.patientAge} سنة` : '—'}</strong></div>
        <div class="item"><label>المهنة</label><strong>${escapeHtml(room.profession?.trim() || '—')}</strong></div>
        <div class="item"><label>رقم التليفون</label><strong dir="ltr">${escapeHtml(room.patientPhone ?? '—')}</strong></div>
        <div class="item"><label>رقم البطاقة (14 رقم)</label><strong dir="ltr">${escapeHtml(room.nationalId ?? '—')}</strong></div>
        <div class="item"><label>الطبيب المعالج</label><strong>${escapeHtml(room.treatingDoctor?.trim() || '—')}</strong></div>
        <div class="item"><label>رقم تليفون الطبيب</label><strong dir="ltr">${escapeHtml(room.doctorPhone?.trim() || '—')}</strong></div>
        <div class="item" style="grid-column: 1 / -1;"><label>العنوان</label><strong>${escapeHtml(room.address ?? '—')}</strong></div>
        <div class="item" style="grid-column: 1 / -1;"><label>التشخيص الطبي</label><strong>${escapeHtml(room.diagnosis ?? '—')}</strong></div>
      </div>`
      : `
      <h2 class="section-title">بيانات المريض المسجل بالغرفة</h2>
      <div class="empty-box">لا يوجد مريض مسجل في هذه الغرفة حالياً.</div>`;

    const html = `<!doctype html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="UTF-8" />
  <title>تقرير غرفة رقم ${escapeHtml(room.roomNumber)}</title>
  <style>
    body { font-family: Tahoma, Arial, sans-serif; color: #0f172a; margin: 32px; background: #fff; }
    .header { border-bottom: 2px solid #0f766e; padding-bottom: 16px; margin-bottom: 24px; display: flex; justify-content: space-between; align-items: flex-end; gap: 16px; }
    .header h1 { margin: 0 0 6px; font-size: 22px; color: #0f172a; }
    .header p { margin: 0; font-size: 13px; color: #475569; }
    .section-title { font-size: 15px; font-weight: bold; color: #0f766e; margin: 20px 0 10px; }
    .grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: 12px; background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 8px; padding: 16px; margin-bottom: 20px; }
    .item label { display: block; font-size: 11px; color: #64748b; margin-bottom: 4px; }
    .item strong { font-size: 14px; color: #0f172a; display: block; word-break: break-word; }
    .empty-box { padding: 16px; border: 1px dashed #cbd5e1; border-radius: 8px; background: #f8fafc; color: #475569; font-size: 13px; }
    .footer { margin-top: 28px; padding-top: 12px; border-top: 1px solid #e2e8f0; font-size: 12px; color: #64748b; display: flex; justify-content: space-between; }
  </style>
</head>
<body>
  <div class="header">
    <div>
      <h1>${escapeHtml(centerName)}</h1>
      <p>تقرير غرفة رقم ${escapeHtml(room.roomNumber)}</p>
    </div>
    <p>تاريخ التقرير: ${escapeHtml(generatedAt)}</p>
  </div>

  <h2 class="section-title">بيانات الغرفة</h2>
  <div class="grid">
    <div class="item"><label>رقم الغرفة</label><strong>${escapeHtml(room.roomNumber)}</strong></div>
    <div class="item"><label>حالة الدفع بالحسابات</label><strong>${escapeHtml(paymentStatusLabel)}</strong></div>
    <div class="item"><label>حالة القفل</label><strong>${room.isLocked ? 'مقفولة' : 'مفتوحة'}</strong></div>
    <div class="item"><label>حالة الحجز</label><strong>${room.isBooked ? 'محجوزة' : 'غير محجوزة'}</strong></div>
    <div class="item" style="grid-column: 1 / -1;"><label>ملاحظات الغرفة</label><strong>${escapeHtml(room.notes?.trim() || 'لا توجد ملاحظات')}</strong></div>
  </div>

  ${patientSectionHtml}

  <div class="footer">
    <span>${escapeHtml(centerName)}</span>
    <span>هاتف الاستعلامات: ${escapeHtml(hotline)}</span>
  </div>
</body>
</html>`;

    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `تقرير-غرفة-${room.roomNumber.replace(/\s+/g, '-')}.html`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="room-report-modal-title"
      className="fixed inset-0 z-50 bg-slate-950/55 backdrop-blur-[2px] flex items-center justify-center p-4 overflow-y-auto print:static print:bg-white print:p-0"
    >
      <div className="room-report-printable bg-white border border-slate-200 rounded-2xl shadow-2xl max-w-2xl w-full my-6 overflow-hidden flex flex-col max-h-[90vh] print:max-h-none print:shadow-none print:border-0 print:my-0">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 bg-slate-50 flex items-start justify-between gap-4 shrink-0 print:bg-white">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-teal-700 text-white flex items-center justify-center shrink-0 print:hidden">
              <FileText className="w-5 h-5" aria-hidden="true" />
            </div>
            <div>
              <h2
                id="room-report-modal-title"
                className="font-display text-lg sm:text-xl font-bold text-slate-900"
              >
                تقرير غرفة رقم <span className="tabular-nums">{room.roomNumber}</span>
              </h2>
              <p className="text-xs text-slate-600 mt-0.5">
                {centerName} · تاريخ الإصدار: {generatedAt}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق تقرير الغرفة"
            className="p-2 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer print:hidden"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        {/* Body */}
        <div className="p-6 overflow-y-auto flex-1 space-y-5 print:overflow-visible">
          {/* Room Summary */}
          <div className="space-y-2.5">
            <h3 className="text-xs font-bold text-teal-800 flex items-center gap-1.5">
              <BedDouble className="w-4 h-4" aria-hidden="true" />
              <span>بيانات الغرفة</span>
            </h3>
            <dl className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-slate-50 border border-slate-200 rounded-xl p-4 text-sm">
              <div>
                <dt className="text-[11px] text-slate-500">رقم الغرفة</dt>
                <dd className="font-display font-bold text-slate-900 mt-0.5 tabular-nums">
                  {room.roomNumber}
                </dd>
              </div>
              <div>
                <dt className="text-[11px] text-slate-500">حالة الدفع بالحسابات</dt>
                <dd
                  className={`text-xs font-bold mt-0.5 ${
                    !room.isBooked
                      ? 'text-slate-500'
                      : isPaid
                      ? 'text-emerald-700'
                      : isPartialPaid
                      ? 'text-amber-700'
                      : 'text-rose-700'
                  }`}
                >
                  {paymentStatusLabel}
                </dd>
              </div>
              <div>
                <dt className="text-[11px] text-slate-500">حالة القفل</dt>
                <dd
                  className={`font-semibold mt-0.5 ${
                    room.isLocked ? 'text-rose-700' : 'text-teal-800'
                  }`}
                >
                  {room.isLocked ? 'مقفولة' : 'مفتوحة'}
                </dd>
              </div>
              <div>
                <dt className="text-[11px] text-slate-500">حالة الحجز</dt>
                <dd
                  className={`font-semibold mt-0.5 ${
                    room.isBooked ? 'text-amber-800' : 'text-emerald-700'
                  }`}
                >
                  {room.isBooked ? 'محجوزة' : 'غير محجوزة'}
                </dd>
              </div>
              <div className="col-span-2 sm:col-span-4 pt-2 border-t border-slate-200">
                <dt className="text-[11px] text-slate-500">ملاحظات الغرفة</dt>
                <dd className="text-xs sm:text-sm font-medium text-slate-800 mt-0.5 break-words">
                  {room.notes && room.notes.trim().length > 0 ? room.notes : 'لا توجد ملاحظات'}
                </dd>
              </div>
            </dl>
          </div>

          {/* Patient Summary */}
          <div className="space-y-2.5">
            <h3 className="text-xs font-bold text-teal-800">بيانات المريض المسجل بالغرفة</h3>
            {hasPatient ? (
              <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 bg-slate-50 border border-slate-200 rounded-xl p-4 text-sm">
                <div>
                  <dt className="text-[11px] text-slate-500">اسم المريض</dt>
                  <dd className="font-bold text-slate-900 mt-0.5">{room.patientName}</dd>
                </div>
                <div>
                  <dt className="text-[11px] text-slate-500">السن</dt>
                  <dd className="font-semibold text-slate-900 mt-0.5 tabular-nums">
                    {typeof room.patientAge === 'number' && room.patientAge > 0
                      ? `${room.patientAge} سنة`
                      : '—'}
                  </dd>
                </div>
                <div>
                  <dt className="text-[11px] text-slate-500">رقم التليفون</dt>
                  <dd
                    dir="ltr"
                    className="font-mono font-semibold text-slate-900 mt-0.5 tabular-nums text-right"
                  >
                    {room.patientPhone || '—'}
                  </dd>
                </div>
                <div>
                  <dt className="text-[11px] text-slate-500">رقم البطاقة (14 رقم)</dt>
                  <dd
                    dir="ltr"
                    className="font-mono font-semibold text-slate-900 mt-0.5 tabular-nums text-right"
                  >
                    {room.nationalId || '—'}
                  </dd>
                </div>
                <div>
                  <dt className="text-[11px] text-slate-500">المهنة</dt>
                  <dd className="font-medium text-slate-900 mt-0.5 break-words">
                    {room.profession?.trim() || '—'}
                  </dd>
                </div>
                <div>
                  <dt className="text-[11px] text-slate-500">الطبيب المعالج</dt>
                  <dd className="font-semibold text-slate-900 mt-0.5 break-words">
                    {room.treatingDoctor?.trim() || '—'}
                  </dd>
                </div>
                <div>
                  <dt className="text-[11px] text-slate-500">رقم تليفون الطبيب</dt>
                  <dd
                    dir="ltr"
                    className="font-mono font-semibold text-slate-900 mt-0.5 tabular-nums text-right"
                  >
                    {room.doctorPhone?.trim() || '—'}
                  </dd>
                </div>
                <div className="sm:col-span-2">
                  <dt className="text-[11px] text-slate-500">العنوان</dt>
                  <dd className="font-medium text-slate-900 mt-0.5 break-words">
                    {room.address || '—'}
                  </dd>
                </div>
                <div className="sm:col-span-2 pt-2 border-t border-slate-200">
                  <dt className="text-[11px] text-slate-500">التشخيص الطبي</dt>
                  <dd className="font-medium text-slate-900 mt-0.5 whitespace-pre-line break-words">
                    {room.diagnosis || '—'}
                  </dd>
                </div>
              </dl>
            ) : (
              <div className="p-4 rounded-xl border border-dashed border-slate-300 bg-slate-50 text-xs sm:text-sm text-slate-600 text-center">
                لا يوجد مريض مسجل في هذه الغرفة حالياً.
              </div>
            )}
          </div>

          <div className="pt-3 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
            <span>{centerName}</span>
            <span>هاتف الاستعلامات: {hotline}</span>
          </div>
        </div>

        {/* Footer Actions */}
        <div className="px-6 py-4 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-3 shrink-0 print:hidden">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handlePrint}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors cursor-pointer"
            >
              <Printer className="w-4 h-4" aria-hidden="true" />
              <span>طباعة</span>
            </button>
            <button
              type="button"
              onClick={handleDownloadHtml}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs sm:text-sm font-medium text-slate-800 bg-white border border-slate-300 hover:border-slate-400 rounded-lg transition-colors cursor-pointer"
            >
              <Download className="w-4 h-4" aria-hidden="true" />
              <span>تحميل التقرير</span>
            </button>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs sm:text-sm font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
          >
            إغلاق
          </button>
        </div>
      </div>
    </div>
  );
}
