import { useMemo } from 'react';
import { Download, FileText, Printer, X } from 'lucide-react';
import type { Booking } from '../types.ts';
import { formatIsoDateArabic } from '../utils/dates.ts';

interface PatientReportModalProps {
  patientName: string;
  patientPhone: string;
  bookings: Booking[];
  centerName: string;
  hotline: string;
  showPaymentValues?: boolean;
  onClose: () => void;
}

function formatAmount(amount?: number): string {
  if (typeof amount !== 'number' || Number.isNaN(amount)) return '—';
  return `${amount.toLocaleString('en-US', { maximumFractionDigits: 2 })} ج.م`;
}

function getStatusArabic(status: Booking['status']): string {
  if (status === 'completed') return 'مكتمل';
  if (status === 'cancelled') return 'ملغي';
  return 'مؤكد';
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function PatientReportModal({
  patientName,
  patientPhone,
  bookings,
  centerName,
  hotline,
  showPaymentValues = false,
  onClose,
}: PatientReportModalProps) {
  const sortedBookings = useMemo(
    () =>
      [...bookings].sort(
        (a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()
      ),
    [bookings]
  );

  const summary = useMemo(() => {
    const latest = sortedBookings[0];
    const completedCount = sortedBookings.filter((b) => b.status === 'completed').length;
    const totalPaid = sortedBookings.reduce(
      (sum, b) =>
        sum + (b.status === 'completed' && typeof b.paidAmount === 'number' ? b.paidAmount : 0),
      0
    );
    const clinicsVisited = Array.from(new Set(sortedBookings.map((b) => b.clinicName)));
    return {
      age: latest?.patientAge,
      gender: latest?.patientGender,
      nationalId: sortedBookings.find((b) => b.nationalId)?.nationalId,
      address: sortedBookings.find((b) => b.address)?.address,
      medicalHistory: sortedBookings.find((b) => b.medicalHistory)?.medicalHistory,
      totalVisits: sortedBookings.length,
      completedCount,
      totalPaid: Math.round(totalPaid * 100) / 100,
      clinicsVisited,
    };
  }, [sortedBookings]);

  function handlePrint() {
    document.body.classList.add('printing-patient-report');
    window.print();
    window.setTimeout(() => {
      document.body.classList.remove('printing-patient-report');
    }, 300);
  }

  function handleDownloadHtml() {
    const generatedAt = new Date().toLocaleDateString('ar-EG', {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    });

    const rowsHtml = sortedBookings
      .map((b) => {
        const paidLabel = showPaymentValues
          ? b.status === 'completed' && typeof b.paidAmount === 'number'
            ? `${b.paidAmount} ج.م`
            : typeof b.paidAmount === 'number' && b.paidAmount > 0
            ? `${b.paidAmount} ج.م`
            : '—'
          : b.status === 'cancelled'
          ? 'ملغي'
          : (b.paidAmount ?? 0) > 0
          ? `تم تأكيد الدفع من خلال الحسابات · ${formatAmount(b.paidAmount)}`
          : 'بانتظار تأكيد الدفع من الحسابات';
        const notesCombined =
          [
            b.medicalHistory ? `التاريخ المرضي: ${b.medicalHistory}` : '',
            b.notes,
            b.paymentNotes,
            b.createdByName ? `بواسطة: ${b.createdByName}` : '',
          ]
            .filter(Boolean)
            .join(' · ') || '—';
        return `
          <tr>
            <td>${escapeHtml(b.referenceCode)}${b.queueNumber ? `<br><small>دور ${b.queueNumber}</small>` : ''}</td>
            <td>${escapeHtml(b.clinicName)}<br><small>${escapeHtml(b.visitType)}</small></td>
            <td>${escapeHtml(formatIsoDateArabic(b.date))}<br><small>${escapeHtml(b.timeSlot)}</small></td>
            <td>${escapeHtml(getStatusArabic(b.status))}</td>
            <td><strong>${escapeHtml(paidLabel)}</strong></td>
            <td>${escapeHtml(notesCombined)}</td>
          </tr>
        `;
      })
      .join('');

    const html = `<!doctype html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="UTF-8" />
  <title>تقرير المريض - ${escapeHtml(patientName)}</title>
  <style>
    body { font-family: Tahoma, Arial, sans-serif; color: #0f172a; margin: 32px; background: #fff; }
    .header { border-bottom: 2px solid #0f766e; padding-bottom: 16px; margin-bottom: 24px; display: flex; justify-content: space-between; align-items: flex-end; }
    .header h1 { margin: 0 0 6px; font-size: 22px; color: #0f172a; }
    .header p { margin: 0; font-size: 13px; color: #475569; }
    .grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px; background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 8px; padding: 16px; margin-bottom: 24px; }
    .item label { display: block; font-size: 11px; color: #64748b; margin-bottom: 4px; }
    .item strong { font-size: 15px; color: #0f172a; }
    table { width: 100%; border-collapse: collapse; font-size: 13px; }
    th, td { border: 1px solid #cbd5e1; padding: 10px 12px; text-align: right; vertical-align: top; }
    th { background: #f1f5f9; font-weight: bold; }
    small { color: #64748b; }
    .footer { margin-top: 24px; padding-top: 12px; border-top: 1px solid #e2e8f0; font-size: 12px; color: #64748b; display: flex; justify-content: space-between; }
  </style>
</head>
<body>
  <div class="header">
    <div>
      <h1>${escapeHtml(centerName)}</h1>
      <p>${showPaymentValues ? 'تقرير المريض المفصل للكشوفات والمبالغ المدفوعة' : 'تقرير المريض المفصل للكشوفات وحالة الدفع من الحسابات'}</p>
    </div>
    <p>تاريخ التقرير: ${escapeHtml(generatedAt)}</p>
  </div>
  <div class="grid">
    <div class="item"><label>اسم المريض</label><strong>${escapeHtml(patientName)}</strong></div>
    <div class="item"><label>رقم التليفون</label><strong dir="ltr">${escapeHtml(patientPhone)}</strong></div>
    <div class="item"><label>السن والنوع</label><strong>${summary.age ? `${summary.age} سنة` : '—'}${summary.gender ? ` · ${escapeHtml(summary.gender)}` : ''}</strong></div>
    ${summary.nationalId ? `<div class="item"><label>رقم البطاقة</label><strong dir="ltr">${escapeHtml(summary.nationalId)}</strong></div>` : ''}
    ${summary.address ? `<div class="item"><label>العنوان</label><strong>${escapeHtml(summary.address)}</strong></div>` : ''}
    ${summary.medicalHistory ? `<div class="item" style="grid-column: 1 / -1;"><label>التاريخ المرضي</label><strong>${escapeHtml(summary.medicalHistory)}</strong></div>` : ''}
    <div class="item"><label>عدد الزيارات المسجلة</label><strong>${summary.totalVisits}</strong></div>
    <div class="item"><label>الكشوفات المكتملة</label><strong>${summary.completedCount}</strong></div>
    ${showPaymentValues ? `<div class="item"><label>إجمالي المبلغ المدفوع</label><strong>${escapeHtml(formatAmount(summary.totalPaid))}</strong></div>` : ''}
  </div>
  <table>
    <thead>
      <tr>
        <th>المرجع والدور</th>
        <th>العيادة ونوع الكشف</th>
        <th>التاريخ والساعة</th>
        <th>الحالة</th>
        <th>${showPaymentValues ? 'المبلغ المدفوع' : 'حالة الدفع بالحسابات'}</th>
        <th>الملاحظات</th>
      </tr>
    </thead>
    <tbody>${rowsHtml}</tbody>
  </table>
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
    link.download = `تقرير-${patientName.replace(/\s+/g, '-')}.html`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="patient-report-title"
      className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4 overflow-y-auto print:static print:bg-white print:p-0"
    >
      <div className="patient-report-printable bg-white border border-slate-200 rounded-xl max-w-4xl w-full my-6 overflow-hidden flex flex-col max-h-[90vh] print:max-h-none print:border-0 print:my-0">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 flex items-start justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3">
            <FileText className="w-5 h-5 text-teal-700 shrink-0 print:hidden" aria-hidden="true" />
            <div>
              <h2
                id="patient-report-title"
                className="font-display text-xl font-bold text-slate-900"
              >
                تقرير المريض: {patientName}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {centerName} ·{' '}
                {showPaymentValues
                  ? 'سجل الكشوفات والمبالغ المدفوعة بعد انتهاء الكشف'
                  : 'سجل الكشوفات وحالة تأكيد الدفع من الحسابات'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق تقرير المريض"
            className="p-2 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer print:hidden"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-6 overflow-y-auto flex-1 space-y-6 print:overflow-visible">
          {/* Patient Summary */}
          <dl className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4 bg-slate-50 border border-slate-200 rounded-xl p-4 text-sm">
            <div>
              <dt className="text-xs text-slate-500">اسم المريض</dt>
              <dd className="font-bold text-slate-900 mt-0.5">{patientName}</dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">رقم التليفون</dt>
              <dd
                dir="ltr"
                className="font-mono font-semibold text-slate-900 mt-0.5 tabular-nums text-right"
              >
                {patientPhone}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">السن / النوع</dt>
              <dd className="font-semibold text-slate-900 mt-0.5 tabular-nums">
                {summary.age ? `${summary.age} سنة` : '—'}
                {summary.gender ? ` · ${summary.gender}` : ''}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">إجمالي الزيارات</dt>
              <dd className="font-bold text-slate-900 mt-0.5 tabular-nums">
                {summary.totalVisits}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-slate-500">الكشوفات المكتملة</dt>
              <dd className="font-bold text-teal-800 mt-0.5 tabular-nums">
                {summary.completedCount}
              </dd>
            </div>
            {showPaymentValues && (
              <div>
                <dt className="text-xs text-slate-500">إجمالي المبلغ المدفوع</dt>
                <dd className="font-extrabold text-teal-800 mt-0.5 tabular-nums">
                  {formatAmount(summary.totalPaid)}
                </dd>
              </div>
            )}
            {summary.nationalId && (
              <div className="col-span-2 sm:col-span-3">
                <dt className="text-xs text-slate-500">رقم البطاقة (14 رقم)</dt>
                <dd
                  dir="ltr"
                  className="font-mono font-semibold text-slate-900 mt-0.5 tabular-nums text-right"
                >
                  {summary.nationalId}
                </dd>
              </div>
            )}
            {summary.address && (
              <div className="col-span-2 sm:col-span-3">
                <dt className="text-xs text-slate-500">العنوان</dt>
                <dd className="font-semibold text-slate-900 mt-0.5">{summary.address}</dd>
              </div>
            )}
            {summary.medicalHistory && (
              <div className="col-span-2 sm:col-span-3 lg:col-span-6">
                <dt className="text-xs text-slate-500">التاريخ المرضي</dt>
                <dd className="font-semibold text-slate-900 mt-0.5 whitespace-pre-line">
                  {summary.medicalHistory}
                </dd>
              </div>
            )}
          </dl>

          {summary.clinicsVisited.length > 0 && (
            <p className="text-xs text-slate-600">
              العيادات التي تمت زيارتها:{' '}
              <span className="font-semibold text-slate-900">
                {summary.clinicsVisited.join('، ')}
              </span>
            </p>
          )}

          {/* Visits History Table */}
          <div className="border border-slate-200 rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-right border-collapse text-sm">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-xs font-semibold text-slate-600">
                    <th className="py-3 px-3.5 whitespace-nowrap">المرجع والدور</th>
                    <th className="py-3 px-3.5 whitespace-nowrap">العيادة ونوع الكشف</th>
                    <th className="py-3 px-3.5 whitespace-nowrap">التاريخ والساعة</th>
                    <th className="py-3 px-3.5 whitespace-nowrap">الحالة</th>
                    <th className="py-3 px-3.5 whitespace-nowrap">
                      {showPaymentValues ? 'المبلغ المدفوع' : 'حالة الدفع بالحسابات'}
                    </th>
                    <th className="py-3 px-3.5 whitespace-nowrap">ملاحظات الكشف</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {sortedBookings.map((b) => (
                    <tr key={b.id}>
                      <td className="py-3 px-3.5 font-mono text-xs tabular-nums whitespace-nowrap">
                        <div className="font-semibold text-slate-800">{b.referenceCode}</div>
                        {b.queueNumber && (
                          <div className="font-sans text-[11px] text-teal-800 font-medium">
                            دور {b.queueNumber}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-3.5">
                        <div className="font-semibold text-slate-900">{b.clinicName}</div>
                        <div className="text-xs text-slate-500">{b.visitType}</div>
                      </td>
                      <td className="py-3 px-3.5 whitespace-nowrap">
                        <div className="text-slate-900">{formatIsoDateArabic(b.date)}</div>
                        <div className="text-xs text-teal-800 font-medium tabular-nums">
                          {b.timeSlot}
                        </div>
                      </td>
                      <td className="py-3 px-3.5 whitespace-nowrap text-xs font-semibold">
                        <span
                          className={
                            b.status === 'completed'
                              ? 'text-teal-800'
                              : b.status === 'cancelled'
                              ? 'text-rose-700'
                              : 'text-slate-700'
                          }
                        >
                          {getStatusArabic(b.status)}
                        </span>
                      </td>
                      <td className="py-3 px-3.5 whitespace-nowrap text-xs">
                        {showPaymentValues ? (
                          <span className="font-bold text-slate-900 tabular-nums">
                            {b.status === 'completed' || (b.paidAmount ?? 0) > 0
                              ? formatAmount(b.paidAmount)
                              : '—'}
                          </span>
                        ) : b.status === 'cancelled' ? (
                          <span className="text-slate-400">ملغي</span>
                        ) : (b.paidAmount ?? 0) > 0 ? (
                          <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md border bg-emerald-50 text-emerald-800 border-emerald-200 font-bold">
                            <span>تم تأكيد الدفع من خلال الحسابات</span>
                            <span className="text-emerald-950 font-extrabold tabular-nums">
                              · {formatAmount(b.paidAmount)}
                            </span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center px-2 py-0.5 rounded-md border bg-amber-50 text-amber-800 border-amber-200 font-bold">
                            بانتظار تأكيد الدفع من الحسابات
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-3.5 text-xs text-slate-600 max-w-xs">
                        {b.medicalHistory && (
                          <div className="text-teal-900 font-medium mb-0.5">
                            التاريخ المرضي: {b.medicalHistory}
                          </div>
                        )}
                        <div>{[b.notes, b.paymentNotes].filter(Boolean).join(' · ') || '—'}</div>
                        {b.createdByName && (
                          <div className="text-[11px] text-slate-500 mt-0.5">
                            بواسطة: {b.createdByName}
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-3 shrink-0 print:hidden">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handlePrint}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors cursor-pointer"
            >
              <Printer className="w-4 h-4" aria-hidden="true" />
              <span>طباعة التقرير</span>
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
