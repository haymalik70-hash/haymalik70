import { useEffect, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { CheckCircle2, Download, FlaskConical, Printer, X } from 'lucide-react';
import { DEFAULT_CENTER_LOGO } from '../data/clinics.ts';
import type { TreasuryPaymentMethod } from '../types.ts';
import { formatIsoDateArabic } from '../utils/dates.ts';

export interface LabReceiptData {
  receiptCode: string;
  patientName: string;
  patientPhone?: string;
  testTitle: string;
  labName?: string;
  date: string;
  paidNow: number;
  totalAmount?: number;
  discountAmount?: number;
  totalPaid?: number;
  remainingAmount?: number;
  paymentMethod: TreasuryPaymentMethod;
  notes?: string;
  cashierName?: string;
  confirmedToLab: boolean;
  receiptTitle?: string;
  modalTitle?: string;
  itemLabel?: string;
  entityLabel?: string;
  entityDefaultValue?: string;
  confirmationText?: string;
  downloadPrefix?: string;
  totalLabel?: string;
}

interface LabPaymentReceiptModalProps {
  receipt: LabReceiptData;
  centerName: string;
  hotline: string;
  logoUrl?: string;
  autoPrint?: boolean;
  onClose: () => void;
}

const PAYMENT_METHOD_AR: Record<TreasuryPaymentMethod, string> = {
  cash: 'نقدي (خزنة)',
  transfer: 'تحويل بنكي / محفظة',
  card: 'بطاقة بنكية',
};

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function LabPaymentReceiptModal({
  receipt,
  centerName,
  hotline,
  logoUrl,
  autoPrint = false,
  onClose,
}: LabPaymentReceiptModalProps) {
  const effectiveLogo = logoUrl || DEFAULT_CENTER_LOGO;
  const modalTitle = receipt.modalTitle || 'وصل دفع حساب المعمل';
  const receiptTitle = receipt.receiptTitle || 'إيصال سداد حساب المعمل';
  const itemLabel = receipt.itemLabel || 'التحليل / البيان';
  const entityLabel = receipt.entityLabel || 'المعمل';
  const entityValue = receipt.labName || receipt.entityDefaultValue || 'معمل المركز الداخلي';
  const confirmBannerText =
    receipt.confirmationText ||
    (receipt.confirmedToLab
      ? 'تم تأكيد الدفع والتحويل إلى قسم المعمل'
      : 'تم استلام المبلغ وترحيله للخزنة');
  const downloadPrefix = receipt.downloadPrefix || 'وصل-معمل';
  const totalLabel = receipt.totalLabel || 'إجمالي المطلوب';

  const printedAt = useMemo(
    () =>
      new Date().toLocaleString('ar-EG', {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      }),
    []
  );

  function handlePrint() {
    document.body.classList.add('printing-lab-receipt');
    const cleanup = () => {
      document.body.classList.remove('printing-lab-receipt');
      window.removeEventListener('afterprint', cleanup);
    };
    window.addEventListener('afterprint', cleanup);
    window.print();
    window.setTimeout(cleanup, 1200);
  }

  useEffect(() => {
    if (!autoPrint) return;
    const timer = window.setTimeout(() => {
      handlePrint();
    }, 220);
    return () => window.clearTimeout(timer);
  }, [autoPrint, receipt.receiptCode]);

  function handleDownloadHtml() {
    const resolvedLogo =
      effectiveLogo.startsWith('data:') || /^https?:\/\//i.test(effectiveLogo)
        ? effectiveLogo
        : `${window.location.origin}${effectiveLogo.startsWith('/') ? effectiveLogo : `/${effectiveLogo}`}`;

    const html = `<!doctype html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="UTF-8" />
  <title>${escapeHtml(receiptTitle)} - ${escapeHtml(receipt.patientName)}</title>
  <style>
    @page { size: A5 portrait; margin: 10mm; }
    body { font-family: Tahoma, Arial, sans-serif; color: #0f172a; margin: 0; padding: 20px; background: #fff; }
    .card { border: 2px solid #0f766e; border-radius: 12px; padding: 18px; max-width: 520px; margin: 0 auto; }
    .header { display: flex; justify-content: space-between; align-items: center; border-bottom: 1.5px solid #cbd5e1; padding-bottom: 12px; margin-bottom: 14px; gap: 12px; }
    .brand { display: flex; align-items: center; gap: 10px; }
    .brand img { width: 46px; height: 46px; object-fit: contain; border-radius: 8px; border: 1px solid #e2e8f0; padding: 3px; }
    .brand h1 { margin: 0; font-size: 16px; color: #0f172a; }
    .brand p { margin: 2px 0 0; font-size: 12px; color: #0f766e; font-weight: bold; }
    .meta { text-align: left; font-size: 11px; color: #475569; }
    .badge { background: #ecfdf5; border: 1px solid #a7f3d0; color: #065f46; border-radius: 8px; padding: 8px 12px; font-size: 12px; font-weight: bold; margin-bottom: 14px; text-align: center; }
    .amount-box { background: #f0fdfa; border: 1.5px solid #5eead4; border-radius: 10px; padding: 12px; text-align: center; margin-bottom: 14px; }
    .amount-box span { display: block; font-size: 11px; color: #0f766e; }
    .amount-box strong { display: block; font-size: 24px; color: #0f172a; margin-top: 4px; }
    .grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: 10px; font-size: 12px; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 12px; }
    .grid div label { display: block; font-size: 10px; color: #64748b; margin-bottom: 2px; }
    .grid div strong { color: #0f172a; }
    .footer { margin-top: 14px; padding-top: 10px; border-top: 1px dashed #cbd5e1; display: flex; justify-content: space-between; font-size: 11px; color: #475569; }
  </style>
</head>
<body>
  <div class="card">
    <div class="header">
      <div class="brand">
        <img src="${escapeHtml(resolvedLogo)}" alt="" />
        <div>
          <h1>${escapeHtml(centerName)}</h1>
          <p>${escapeHtml(receiptTitle)}</p>
        </div>
      </div>
      <div class="meta">
        <div>رقم الإيصال: <strong>${escapeHtml(receipt.receiptCode)}</strong></div>
        <div>${escapeHtml(printedAt)}</div>
      </div>
    </div>

    <div class="badge">✓ ${escapeHtml(confirmBannerText)}</div>

    <div class="amount-box">
      <span>القيمة المدفوعة بهذا الإيصال</span>
      <strong>${receipt.paidNow.toLocaleString('en-US', { maximumFractionDigits: 2 })} ج.م</strong>
    </div>

    <div class="grid">
      <div><label>اسم المريض</label><strong>${escapeHtml(receipt.patientName)}</strong></div>
      <div><label>رقم التليفون</label><strong dir="ltr">${escapeHtml(receipt.patientPhone || '—')}</strong></div>
      <div><label>${escapeHtml(itemLabel)}</label><strong>${escapeHtml(receipt.testTitle)}</strong></div>
      <div><label>${escapeHtml(entityLabel)}</label><strong>${escapeHtml(entityValue)}</strong></div>
      <div><label>طريقة الدفع</label><strong>${escapeHtml(PAYMENT_METHOD_AR[receipt.paymentMethod])}</strong></div>
      <div><label>التاريخ</label><strong>${escapeHtml(formatIsoDateArabic(receipt.date))}</strong></div>
      ${
        typeof receipt.totalAmount === 'number' && receipt.totalAmount > 0
          ? `<div><label>${escapeHtml(totalLabel)}</label><strong>${receipt.totalAmount.toLocaleString('en-US', { maximumFractionDigits: 2 })} ج.م</strong></div>
             <div><label>المتبقي</label><strong>${(receipt.remainingAmount ?? 0) > 0 ? `${(receipt.remainingAmount ?? 0).toLocaleString('en-US', { maximumFractionDigits: 2 })} ج.م` : 'خالص السداد'}</strong></div>`
          : ''
      }
      ${
        typeof receipt.discountAmount === 'number' && receipt.discountAmount > 0
          ? `<div><label>قيمة الخصم على الوصل</label><strong style="color:#b45309">${receipt.discountAmount.toLocaleString('en-US', { maximumFractionDigits: 2 })} ج.م</strong></div>`
          : ''
      }
      ${
        receipt.notes
          ? `<div style="grid-column: 1 / -1;"><label>ملاحظات</label><strong>${escapeHtml(receipt.notes)}</strong></div>`
          : ''
      }
    </div>

    <div class="footer">
      <span>المسئول: ${escapeHtml(receipt.cashierName || 'الحسابات والخزنة')}</span>
      <span>هاتف الاستعلامات: ${escapeHtml(hotline)}</span>
    </div>
  </div>
</body>
</html>`;

    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${downloadPrefix}-${receipt.receiptCode}.html`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }

  return createPortal(
    <div
      id="lab-payment-receipt-modal"
      role="dialog"
      aria-modal="true"
      aria-labelledby="lab-receipt-title"
      className="fixed inset-0 z-[70] bg-slate-950/60 backdrop-blur-[2px] flex items-center justify-center p-4 overflow-y-auto print:static print:bg-white print:p-0 print:block"
    >
      <div className="bg-white border border-slate-200 rounded-2xl shadow-2xl max-w-md w-full overflow-hidden print:shadow-none print:border-2 print:border-teal-800 print:max-w-none print:mx-auto">
        {/* Top Modal Controls (hidden on print) */}
        <div className="px-5 py-3.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2 print:hidden">
          <div className="flex items-center gap-2">
            <FlaskConical className="w-4 h-4 text-teal-700" aria-hidden="true" />
            <h2 id="lab-receipt-title" className="font-display text-sm font-bold text-slate-900">
              {modalTitle}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق الوصل"
            className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Printable Receipt Body */}
        <div className="p-5 space-y-4">
          {/* Center Brand & Receipt ID */}
          <div className="flex items-center justify-between gap-3 pb-3 border-b border-slate-200">
            <div className="flex items-center gap-2.5 min-w-0">
              <img
                src={effectiveLogo}
                onError={(e) => {
                  e.currentTarget.src = DEFAULT_CENTER_LOGO;
                }}
                alt=""
                className="w-11 h-11 rounded-xl border border-slate-200 p-1 object-contain bg-white shrink-0"
              />
              <div className="min-w-0">
                <p className="font-display text-sm font-extrabold text-slate-900 truncate">
                  {centerName}
                </p>
                <p className="text-xs font-bold text-teal-800">{receiptTitle}</p>
              </div>
            </div>
            <div className="text-left text-[11px] text-slate-500 shrink-0">
              <p className="font-mono font-bold text-slate-800 tabular-nums">
                #{receipt.receiptCode}
              </p>
              <p className="mt-0.5">{printedAt}</p>
            </div>
          </div>

          {/* Payment Confirmation Banner */}
          <div className="px-3.5 py-2 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs font-bold flex items-center justify-center gap-1.5">
            <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" aria-hidden="true" />
            <span>{confirmBannerText}</span>
          </div>

          {/* Paid Amount Highlight */}
          <div className="rounded-xl bg-teal-50/80 border border-teal-200 p-3.5 text-center">
            <p className="text-[11px] font-semibold text-teal-800">القيمة المدفوعة بهذا الوصل</p>
            <p className="text-2xl font-extrabold text-slate-900 mt-1 tabular-nums">
              {receipt.paidNow.toLocaleString('en-US', { maximumFractionDigits: 2 })} ج.م
            </p>
          </div>

          {/* Receipt Details */}
          <dl className="grid grid-cols-2 gap-3 bg-slate-50 border border-slate-200 rounded-xl p-3.5 text-xs">
            <div>
              <dt className="text-[11px] text-slate-500">اسم المريض</dt>
              <dd className="font-bold text-slate-900 mt-0.5 break-words">{receipt.patientName}</dd>
            </div>
            <div>
              <dt className="text-[11px] text-slate-500">رقم التليفون</dt>
              <dd dir="ltr" className="font-mono font-semibold text-slate-800 mt-0.5 text-right tabular-nums">
                {receipt.patientPhone || '—'}
              </dd>
            </div>
            <div>
              <dt className="text-[11px] text-slate-500">{itemLabel}</dt>
              <dd className="font-semibold text-slate-900 mt-0.5 break-words">{receipt.testTitle}</dd>
            </div>
            <div>
              <dt className="text-[11px] text-slate-500">{entityLabel}</dt>
              <dd className="font-medium text-slate-800 mt-0.5 break-words">
                {entityValue}
              </dd>
            </div>
            <div>
              <dt className="text-[11px] text-slate-500">طريقة السداد</dt>
              <dd className="font-semibold text-slate-900 mt-0.5">
                {PAYMENT_METHOD_AR[receipt.paymentMethod]}
              </dd>
            </div>
            <div>
              <dt className="text-[11px] text-slate-500">التاريخ</dt>
              <dd className="font-medium text-slate-800 mt-0.5">{formatIsoDateArabic(receipt.date)}</dd>
            </div>
            {typeof receipt.totalAmount === 'number' && receipt.totalAmount > 0 && (
              <>
                <div>
                  <dt className="text-[11px] text-slate-500">{totalLabel}</dt>
                  <dd className="font-bold text-slate-900 mt-0.5 tabular-nums">
                    {receipt.totalAmount.toLocaleString('en-US', { maximumFractionDigits: 2 })} ج.م
                  </dd>
                </div>
                <div>
                  <dt className="text-[11px] text-slate-500">المتبقي</dt>
                  <dd
                    className={`font-bold mt-0.5 tabular-nums ${
                      (receipt.remainingAmount ?? 0) > 0 ? 'text-rose-700' : 'text-emerald-700'
                    }`}
                  >
                    {(receipt.remainingAmount ?? 0) > 0
                      ? `${(receipt.remainingAmount ?? 0).toLocaleString('en-US', {
                          maximumFractionDigits: 2,
                        })} ج.م`
                      : 'خالص السداد'}
                  </dd>
                </div>
              </>
            )}
            {typeof receipt.discountAmount === 'number' && receipt.discountAmount > 0 && (
              <div>
                <dt className="text-[11px] text-slate-500">قيمة الخصم</dt>
                <dd className="font-bold text-amber-700 mt-0.5 tabular-nums">
                  {receipt.discountAmount.toLocaleString('en-US', { maximumFractionDigits: 2 })} ج.م
                </dd>
              </div>
            )}
            {receipt.notes && (
              <div className="col-span-2 pt-2 border-t border-slate-200">
                <dt className="text-[11px] text-slate-500">ملاحظات</dt>
                <dd className="font-medium text-slate-800 mt-0.5 break-words">{receipt.notes}</dd>
              </div>
            )}
          </dl>

          {/* Signature Footer */}
          <div className="pt-2.5 border-t border-dashed border-slate-300 flex items-center justify-between text-[11px] text-slate-500">
            <span>المحصل: {receipt.cashierName || 'الحسابات والخزنة'}</span>
            <span className="tabular-nums">الاستعلامات: {hotline}</span>
          </div>
        </div>

        {/* Footer Actions (hidden on print) */}
        <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-2 print:hidden">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handlePrint}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" aria-hidden="true" />
              <span>طباعة الوصل</span>
            </button>
            <button
              type="button"
              onClick={handleDownloadHtml}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:border-slate-400 rounded-lg transition-colors cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              <span>تحميل</span>
            </button>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="px-3.5 py-2 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
          >
            إغلاق
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
