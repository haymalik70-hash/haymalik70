import { useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Phone,
  Search,
  XCircle,
} from 'lucide-react';
import type { Booking, BookingStatus } from '../types.ts';
import { formatIsoDateArabic } from '../utils/dates.ts';
import { parseJsonResponseSafe } from '../utils/safeFetch.ts';

interface PhoneCancelSectionProps {
  id?: string;
  onBookingCancelled?: () => void;
}

export function PhoneCancelSection({
  id = 'phone-cancel',
  onBookingCancelled,
}: PhoneCancelSectionProps) {
  const [phoneInput, setPhoneInput] = useState('');
  const [searchedPhone, setSearchedPhone] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');
  const [results, setResults] = useState<Booking[] | null>(null);

  const [confirmCancelId, setConfirmCancelId] = useState<string | null>(null);
  const [cancelReasonInput, setCancelReasonInput] = useState('');
  const [cancellingId, setCancellingId] = useState<string | null>(null);

  async function handleSearch(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg('');
    setSuccessMsg('');
    setConfirmCancelId(null);
    setCancelReasonInput('');

    const cleanPhone = phoneInput.trim();
    const digits = cleanPhone.replace(/[^\d]/g, '');
    if (digits.length < 8) {
      setErrorMsg('يرجى إدخال رقم تليفون صحيح مكون من 8 أرقام على الأقل.');
      return;
    }

    setLoading(true);
    try {
      const res = await fetch(
        `/api/bookings/by-phone?phone=${encodeURIComponent(cleanPhone)}`,
        { cache: 'no-store' }
      );
      const parsed = await parseJsonResponseSafe<{ bookings?: Booking[]; error?: string }>(
        res,
        'تعذر البحث عن الكشف برقم التليفون.'
      );
      if (!parsed.ok) {
        throw new Error(parsed.errorMessage || 'تعذر البحث عن الكشف برقم التليفون.');
      }
      setSearchedPhone(cleanPhone);
      setResults(parsed.data?.bookings ?? []);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'حدث خطأ أثناء البحث برقم التليفون.');
    } finally {
      setLoading(false);
    }
  }

  async function handleConfirmCancel(booking: Booking) {
    setErrorMsg('');
    setSuccessMsg('');
    setCancellingId(booking.id);

    try {
      const res = await fetch('/api/bookings/cancel-by-phone', {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: JSON.stringify({
          phone: searchedPhone || phoneInput.trim(),
          bookingId: booking.id,
          referenceCode: booking.referenceCode,
          cancelReason: cancelReasonInput.trim() || undefined,
        }),
      });
      const parsed = await parseJsonResponseSafe<{ booking?: Booking; error?: string }>(
        res,
        'تعذر إلغاء الكشف.'
      );
      if (!parsed.ok || !parsed.data?.booking) {
        throw new Error(parsed.errorMessage || 'تعذر إلغاء الكشف.');
      }

      const updated = parsed.data.booking;
      setResults((prev) =>
        prev ? prev.map((b) => (b.id === updated.id ? updated : b)) : prev
      );
      setConfirmCancelId(null);
      setCancelReasonInput('');
      setSuccessMsg(`تم إلغاء كشف ${updated.clinicName} (${updated.referenceCode}) بنجاح.`);
      onBookingCancelled?.();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر إلغاء الكشف.');
    } finally {
      setCancellingId(null);
    }
  }

  function renderStatus(status: BookingStatus) {
    if (status === 'confirmed') {
      return (
        <span className="inline-flex items-center gap-1 text-xs font-semibold text-teal-800">
          <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
          <span>مؤكد</span>
        </span>
      );
    }
    if (status === 'completed') {
      return (
        <span className="inline-flex items-center gap-1 text-xs font-semibold text-slate-700">
          <Check className="w-3.5 h-3.5" aria-hidden="true" />
          <span>مكتمل</span>
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 text-xs font-semibold text-rose-700">
        <XCircle className="w-3.5 h-3.5" aria-hidden="true" />
        <span>ملغي</span>
      </span>
    );
  }

  return (
    <section id={id} className="py-12 lg:py-14 bg-white border-b border-slate-200">
      <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 space-y-6">
        <div className="space-y-1.5">
          <h2 className="font-display text-2xl font-bold text-slate-900">
            إلغاء الكشف برقم التليفون
          </h2>
          <p className="text-sm text-slate-600">
            أدخل رقم التليفون المسجل به الحجز لعرض المواعيد المؤكدة وإلغاء الكشف المطلوب فوراً.
          </p>
        </div>

        <form
          onSubmit={handleSearch}
          noValidate
          className="flex flex-col sm:flex-row items-stretch gap-3 bg-slate-50 border border-slate-200 rounded-xl p-4"
        >
          <div className="relative flex-1">
            <Phone
              className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="tel"
              dir="ltr"
              value={phoneInput}
              onChange={(e) => setPhoneInput(e.target.value)}
              placeholder="01000000000"
              aria-label="رقم التليفون لإلغاء الكشف"
              className="w-full text-right bg-white border border-slate-300 rounded-lg pr-10 pl-4 py-2.5 text-sm font-mono text-slate-900 tabular-nums placeholder:text-slate-400 focus:outline-none focus:border-rose-700 focus:ring-1 focus:ring-rose-700"
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="inline-flex items-center justify-center gap-2 px-6 py-2.5 text-sm font-semibold text-white bg-rose-700 hover:bg-rose-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:bg-slate-300"
          >
            <Search className="w-4 h-4" aria-hidden="true" />
            <span>{loading ? 'جاري البحث...' : 'بحث عن الكشف للإلغاء'}</span>
          </button>
        </form>

        {errorMsg && (
          <div
            role="alert"
            className="p-3.5 rounded-lg bg-rose-50 border border-rose-200 text-sm text-rose-800"
          >
            {errorMsg}
          </div>
        )}

        {successMsg && (
          <div
            role="status"
            aria-live="polite"
            className="p-3.5 rounded-lg bg-teal-50 border border-teal-200 text-sm text-teal-900 flex items-center gap-2"
          >
            <CheckCircle2 className="w-4 h-4 text-teal-700 shrink-0" aria-hidden="true" />
            <span>{successMsg}</span>
          </div>
        )}

        {results !== null && (
          <div className="space-y-4">
            {results.length === 0 ? (
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-8 text-center space-y-1.5">
                <p className="text-base font-semibold text-slate-800">
                  لا توجد حجوزات مسجلة برقم التليفون هذا
                </p>
                <p className="text-xs text-slate-500">
                  تأكد من كتابة رقم التليفون الصحيح الذي تم إدخاله وقت الحجز.
                </p>
              </div>
            ) : (
              results.map((booking) => {
                const isConfirming = confirmCancelId === booking.id;
                const isCancelling = cancellingId === booking.id;
                return (
                  <div
                    key={booking.id}
                    className="bg-white border border-slate-200 rounded-xl p-5 space-y-4"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2.5">
                          <h3 className="font-display text-lg font-bold text-slate-900">
                            {booking.clinicName}
                          </h3>
                          {booking.queueNumber && (
                            <span className="text-sm font-bold text-teal-800 tabular-nums">
                              · دور رقم {booking.queueNumber}
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-slate-500">
                          {booking.patientName} · {booking.patientAge} سنة · {booking.visitType}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-2.5">
                        <div className="text-right">
                          {renderStatus(booking.status)}
                          {booking.status === 'cancelled' && booking.cancelReason && (
                            <p className="text-[11px] text-rose-700/90 mt-0.5">
                              {booking.cancelReason}
                            </p>
                          )}
                        </div>

                        {booking.status === 'confirmed' && !isConfirming && (
                          <button
                            type="button"
                            onClick={() => {
                              setConfirmCancelId(booking.id);
                              setCancelReasonInput('');
                              setErrorMsg('');
                              setSuccessMsg('');
                            }}
                            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-rose-700 hover:bg-rose-800 rounded-lg transition-colors cursor-pointer"
                          >
                            <XCircle className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>إلغاء الكشف</span>
                          </button>
                        )}
                      </div>
                    </div>

                    <dl className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-sm">
                      <div>
                        <dt className="text-xs text-slate-500">تاريخ الموعد</dt>
                        <dd className="font-semibold text-slate-900 mt-0.5">
                          {formatIsoDateArabic(booking.date)}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-xs text-slate-500">الساعة</dt>
                        <dd className="font-semibold text-teal-800 mt-0.5 tabular-nums">
                          {booking.timeSlot}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-xs text-slate-500">رقم المرجع</dt>
                        <dd className="font-mono font-semibold text-slate-800 mt-0.5 tabular-nums">
                          {booking.referenceCode}
                        </dd>
                      </div>
                    </dl>

                    {isConfirming && booking.status === 'confirmed' && (
                      <div className="bg-rose-50/70 border border-rose-200 rounded-xl p-4 space-y-3">
                        <div className="flex items-start gap-2 text-xs sm:text-sm font-semibold text-rose-900">
                          <AlertTriangle className="w-4 h-4 text-rose-700 shrink-0 mt-0.5" aria-hidden="true" />
                          <span>
                            هل أنت متأكد من إلغاء كشف {booking.clinicName} للمريض {booking.patientName}؟
                          </span>
                        </div>

                        <div className="space-y-1">
                          <label
                            htmlFor={`cancel-reason-${booking.id}`}
                            className="block text-xs font-medium text-slate-700"
                          >
                            سبب الإلغاء (اختياري)
                          </label>
                          <input
                            id={`cancel-reason-${booking.id}`}
                            type="text"
                            maxLength={150}
                            value={cancelReasonInput}
                            onChange={(e) => setCancelReasonInput(e.target.value)}
                            placeholder="مثال: تعذر الحضور في الموعد"
                            className="w-full bg-white border border-rose-200 rounded-lg px-3 py-2 text-xs sm:text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-rose-600"
                          />
                        </div>

                        <div className="flex flex-wrap items-center justify-end gap-2">
                          <button
                            type="button"
                            disabled={isCancelling}
                            onClick={() => {
                              setConfirmCancelId(null);
                              setCancelReasonInput('');
                            }}
                            className="px-3.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg cursor-pointer"
                          >
                            تراجع
                          </button>
                          <button
                            type="button"
                            disabled={isCancelling}
                            onClick={() => void handleConfirmCancel(booking)}
                            className="px-4 py-1.5 text-xs font-semibold text-white bg-rose-700 hover:bg-rose-800 disabled:bg-rose-300 rounded-lg transition-colors cursor-pointer"
                          >
                            {isCancelling ? 'جاري الإلغاء...' : 'تأكيد إلغاء الكشف'}
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        )}
      </div>
    </section>
  );
}
