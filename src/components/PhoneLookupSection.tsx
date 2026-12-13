import { useState } from 'react';
import {
  Check,
  CheckCircle2,
  Phone,
  QrCode,
  Search,
  XCircle,
} from 'lucide-react';
import type { Booking, BookingStatus, Clinic } from '../types.ts';
import { formatIsoDateArabic } from '../utils/dates.ts';
import { parseJsonResponseSafe } from '../utils/safeFetch.ts';
import { BookingBarcodeTicket } from './BookingBarcodeTicket.tsx';

interface PhoneLookupSectionProps {
  id?: string;
  clinics?: Clinic[];
  centerName?: string;
  logoUrl?: string;
  onSearchByPhone?: (phone: string) => Promise<Booking[]>;
  onBookingUpdated?: (booking: Booking) => void;
}

export function PhoneLookupSection({
  id = 'phone-lookup',
  clinics: _clinics = [],
  centerName,
  logoUrl,
  onSearchByPhone,
  onBookingUpdated: _onBookingUpdated,
}: PhoneLookupSectionProps) {
  const [phoneInput, setPhoneInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [results, setResults] = useState<Booking[] | null>(null);
  const [expandedTicketId, setExpandedTicketId] = useState<string | null>(null);

  async function fetchByPhone(phone: string) {
    if (onSearchByPhone) {
      return onSearchByPhone(phone);
    }
    const res = await fetch(
      `/api/bookings/by-phone?phone=${encodeURIComponent(phone)}`,
      { cache: 'no-store' }
    );
    const parsed = await parseJsonResponseSafe<{ bookings?: Booking[]; error?: string }>(
      res,
      'تعذر تنفيذ الاستعلام.'
    );
    if (!parsed.ok) {
      throw new Error(parsed.errorMessage || 'تعذر تنفيذ الاستعلام.');
    }
    return parsed.data?.bookings ?? [];
  }

  async function handleSearch(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg('');
    setExpandedTicketId(null);

    const cleanPhone = phoneInput.trim();
    const digits = cleanPhone.replace(/[^\d]/g, '');
    if (digits.length < 8) {
      setErrorMsg('يرجى إدخال رقم تليفون صحيح مكون من 8 أرقام على الأقل.');
      return;
    }

    setLoading(true);
    try {
      const rawList = await fetchByPhone(cleanPhone);
      const list = rawList.filter(
        (b) => b.status !== 'completed' && b.receptionStage !== 'completed'
      );
      setResults(list);
      if (list.length === 1) {
        setExpandedTicketId(list[0].id);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'حدث خطأ أثناء البحث برقم التليفون.');
    } finally {
      setLoading(false);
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
            الاستعلام عن الحجز برقم التليفون
          </h2>
          <p className="text-sm text-slate-600">
            أدخل رقم التليفون المسجل به الحجز لمعرفة رقم الدور، موعد الكشف، وعرض الباركود.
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
              aria-label="رقم التليفون للاستعلام"
              className="w-full text-right bg-white border border-slate-300 rounded-lg pr-10 pl-4 py-2.5 text-sm font-mono text-slate-900 tabular-nums placeholder:text-slate-400 focus:outline-none focus:border-teal-700 focus:ring-1 focus:ring-teal-700"
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="inline-flex items-center justify-center gap-2 px-6 py-2.5 text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:bg-slate-300"
          >
            <Search className="w-4 h-4" aria-hidden="true" />
            <span>{loading ? 'جاري البحث...' : 'استعلام عن الحجز'}</span>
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

        {results !== null && (
          <div className="space-y-4">
            {results.length === 0 ? (
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-8 text-center space-y-1.5">
                <p className="text-base font-semibold text-slate-800">
                  لا توجد حجوزات نشطة مسجلة برقم التليفون هذا
                </p>
                <p className="text-xs text-slate-500">
                  تأكد من كتابة رقم التليفون الصحيح، وإذا تم إتمام الكشف السابق سيظهر الحجز مجدداً عند التسجيل في موعد جديد.
                </p>
              </div>
            ) : (
              results.map((booking) => {
                const isExpanded = expandedTicketId === booking.id;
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
                              · أنت رقم {booking.queueNumber}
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

                        <button
                          type="button"
                          onClick={() =>
                            setExpandedTicketId(isExpanded ? null : booking.id)
                          }
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-teal-800 bg-teal-50 hover:bg-teal-100 rounded-lg transition-colors cursor-pointer"
                        >
                          <QrCode className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>{isExpanded ? 'إخفاء الباركود' : 'عرض الباركود'}</span>
                        </button>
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

                    {isExpanded && (
                      <div className="space-y-4 pt-2">
                        <BookingBarcodeTicket
                          booking={booking}
                          compact
                          centerName={centerName}
                          logoUrl={logoUrl}
                        />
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
