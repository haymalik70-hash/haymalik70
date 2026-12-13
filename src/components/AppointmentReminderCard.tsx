import { useMemo, useState } from 'react';
import { CalendarClock, Check, MessageCircle, XCircle } from 'lucide-react';
import type { Booking, BookingStatus, Clinic } from '../types.ts';
import {
  formatIsoDateArabic,
  getUpcomingDays,
  isClinicWorkingOnDay,
  resolveAutoBookingTimeSlot,
} from '../utils/dates.ts';
import { parseJsonResponseSafe } from '../utils/safeFetch.ts';

interface AppointmentReminderCardProps {
  booking: Booking;
  clinics?: Clinic[];
  onBookingUpdated?: (updatedBooking: Booking) => void;
  onStaffUpdateBooking?: (
    id: string,
    updates: {
      status?: BookingStatus;
      date?: string;
      timeSlot?: string;
      cancelReason?: string;
    }
  ) => Promise<void>;
}

const ARABIC_MONTHS = [
  'يناير',
  'فبراير',
  'مارس',
  'أبريل',
  'مايو',
  'يونيو',
  'يوليو',
  'أغسطس',
  'سبتمبر',
  'أكتوبر',
  'نوفمبر',
  'ديسمبر',
];

function extractAvatarInitial(clinicName: string): string {
  const cleaned = clinicName
    .trim()
    .replace(/^(عيادة|قسم|وحدة|معمل|مركز)\s+/u, '')
    .replace(/^(د\.|دكتور|دكتورة|أ\.د\.|أ\.د)\s+/u, '')
    .trim();
  const firstChar = cleaned.charAt(0) || clinicName.trim().charAt(0) || 'ع';
  return firstChar;
}

function formatReminderDayMonth(isoDate: string): string {
  const parts = isoDate.split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) {
    return formatIsoDateArabic(isoDate);
  }
  const [year, month, day] = parts;
  const weekday = formatIsoDateArabic(isoDate).split(' ')[0] ?? '';
  const monthLabel = ARABIC_MONTHS[month - 1] ?? '';
  if (!weekday || !monthLabel || !year) return formatIsoDateArabic(isoDate);
  return `${weekday}، ${day} ${monthLabel}`;
}

export function AppointmentReminderCard({
  booking,
  clinics = [],
  onBookingUpdated,
  onStaffUpdateBooking,
}: AppointmentReminderCardProps) {
  const [activeAction, setActiveAction] = useState<'none' | 'reschedule' | 'cancel'>('none');
  const [selectedNewDate, setSelectedNewDate] = useState<string>('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [feedbackState, setFeedbackState] = useState<
    'idle' | 'confirmed' | 'rescheduled' | 'cancelled'
  >('idle');

  const clinic = useMemo(
    () => clinics.find((c) => c.id === booking.clinicId),
    [clinics, booking.clinicId]
  );

  const upcomingWorkingDays = useMemo(() => {
    const allDays = getUpcomingDays(7);
    const working = allDays.filter((day) => isClinicWorkingOnDay(clinic, day.dayOfWeek));
    return working.length > 0 ? working : allDays;
  }, [clinic]);

  const avatarInitial = useMemo(
    () => extractAvatarInitial(booking.clinicName),
    [booking.clinicName]
  );
  const reminderDateText = useMemo(
    () => formatReminderDayMonth(booking.date),
    [booking.date]
  );

  const isCompleted = booking.status === 'completed';
  const isCancelled = booking.status === 'cancelled';
  const isActionDisabled = submitting || isCompleted || isCancelled;

  async function handleConfirmClick() {
    if (isActionDisabled) return;
    setErrorMsg('');
    setActiveAction('none');
    setSubmitting(true);
    try {
      if (onStaffUpdateBooking) {
        await onStaffUpdateBooking(booking.id, { status: 'confirmed' });
        const nextBooking: Booking = { ...booking, status: 'confirmed' };
        onBookingUpdated?.(nextBooking);
        setFeedbackState('confirmed');
        return;
      }

      const res = await fetch('/api/bookings/public-confirm', {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: JSON.stringify({
          phone: booking.patientPhone,
          bookingId: booking.id,
          referenceCode: booking.referenceCode,
        }),
      });
      const parsed = await parseJsonResponseSafe<{ booking?: Booking; error?: string }>(
        res,
        'تعذر تأكيد الموعد.'
      );
      if (!parsed.ok || !parsed.data?.booking) {
        throw new Error(parsed.errorMessage || 'تعذر تأكيد الموعد.');
      }
      onBookingUpdated?.(parsed.data.booking);
      setFeedbackState('confirmed');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر تأكيد الموعد.');
    } finally {
      setSubmitting(false);
    }
  }

  function handleToggleReschedule() {
    if (isActionDisabled) return;
    setErrorMsg('');
    if (activeAction === 'reschedule') {
      setActiveAction('none');
      return;
    }
    const defaultNext =
      upcomingWorkingDays.find((d) => d.iso !== booking.date)?.iso ??
      upcomingWorkingDays[0]?.iso ??
      booking.date;
    setSelectedNewDate(defaultNext);
    setActiveAction('reschedule');
  }

  async function handleSubmitReschedule() {
    if (isActionDisabled || !selectedNewDate) return;
    setErrorMsg('');
    setSubmitting(true);
    try {
      const nextTimeSlot = resolveAutoBookingTimeSlot(clinic, selectedNewDate, new Date());
      if (onStaffUpdateBooking) {
        await onStaffUpdateBooking(booking.id, {
          date: selectedNewDate,
          timeSlot: nextTimeSlot,
          status: 'confirmed',
        });
        const nextBooking: Booking = {
          ...booking,
          date: selectedNewDate,
          timeSlot: nextTimeSlot,
          status: 'confirmed',
        };
        onBookingUpdated?.(nextBooking);
        setActiveAction('none');
        setFeedbackState('rescheduled');
        return;
      }

      const res = await fetch('/api/bookings/public-reschedule', {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: JSON.stringify({
          phone: booking.patientPhone,
          bookingId: booking.id,
          referenceCode: booking.referenceCode,
          date: selectedNewDate,
        }),
      });
      const parsed = await parseJsonResponseSafe<{ booking?: Booking; error?: string }>(
        res,
        'تعذر تغيير الموعد.'
      );
      if (!parsed.ok || !parsed.data?.booking) {
        throw new Error(parsed.errorMessage || 'تعذر تغيير الموعد.');
      }
      onBookingUpdated?.(parsed.data.booking);
      setActiveAction('none');
      setFeedbackState('rescheduled');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر تغيير الموعد.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSubmitCancel() {
    if (isActionDisabled) return;
    setErrorMsg('');
    setSubmitting(true);
    try {
      const cancelReason = 'تم إلغاء الموعد من بطاقة الموعد';
      if (onStaffUpdateBooking) {
        await onStaffUpdateBooking(booking.id, {
          status: 'cancelled',
          cancelReason,
        });
        const nextBooking: Booking = {
          ...booking,
          status: 'cancelled',
          cancelReason,
        };
        onBookingUpdated?.(nextBooking);
        setActiveAction('none');
        setFeedbackState('cancelled');
        return;
      }

      const res = await fetch('/api/bookings/cancel-by-phone', {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: JSON.stringify({
          phone: booking.patientPhone,
          bookingId: booking.id,
          referenceCode: booking.referenceCode,
          cancelReason,
        }),
      });
      const parsed = await parseJsonResponseSafe<{ booking?: Booking; error?: string }>(
        res,
        'تعذر إلغاء الموعد.'
      );
      if (!parsed.ok || !parsed.data?.booking) {
        throw new Error(parsed.errorMessage || 'تعذر إلغاء الموعد.');
      }
      onBookingUpdated?.(parsed.data.booking);
      setActiveAction('none');
      setFeedbackState('cancelled');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر إلغاء الموعد.');
    } finally {
      setSubmitting(false);
    }
  }

  const showConfirmedBanner =
    !isCancelled &&
    !isCompleted &&
    (feedbackState === 'confirmed' || feedbackState === 'rescheduled' || booking.status === 'confirmed');

  return (
    <div className="max-w-md mx-auto w-full">
      <div className="bg-white border border-slate-200 rounded-2xl shadow-sm p-4 sm:p-5 space-y-4">
        {/* Card Header: Avatar + Clinic Name + WhatsApp reminder subtitle */}
        <div className="flex items-center gap-3">
          <div
            className="w-11 h-11 rounded-full bg-indigo-500 text-white font-display font-bold text-base flex items-center justify-center shrink-0 shadow-xs"
            aria-hidden="true"
          >
            {avatarInitial}
          </div>
          <div className="min-w-0 flex-1">
            <h4 className="font-display text-sm sm:text-base font-extrabold text-slate-900 truncate">
              {booking.clinicName}
            </h4>
            <p className="flex items-center gap-1.5 text-xs text-slate-500 mt-0.5">
              <span
                className="w-4 h-4 rounded bg-emerald-500 text-white inline-flex items-center justify-center shrink-0"
                aria-hidden="true"
              >
                <MessageCircle className="w-2.5 h-2.5" />
              </span>
              <span>تذكير · قبلها بيوم</span>
            </p>
          </div>
        </div>

        {/* Message Body */}
        <p className="text-sm text-slate-800 leading-relaxed font-medium">
          مرحباً {booking.patientName}، تذكير بموعدك في {booking.clinicName} يوم{' '}
          <span className="font-bold text-slate-900">{reminderDateText}</span> الساعة{' '}
          <span className="font-bold text-slate-900 tabular-nums">{booking.timeSlot}</span>.
          استخدم الأزرار أدناه للتأكيد أو تغيير الموعد أو الإلغاء.
        </p>

        {/* Action Buttons Stack */}
        <div className="space-y-2">
          <button
            type="button"
            disabled={isActionDisabled}
            onClick={() => void handleConfirmClick()}
            className="w-full min-h-[44px] px-3.5 py-2.5 rounded-lg bg-[#0074a6] hover:bg-[#005f88] text-white text-sm font-bold flex items-center justify-between transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <span
              className="w-5 h-5 rounded-full bg-indigo-400 text-white flex items-center justify-center shrink-0"
              aria-hidden="true"
            >
              <Check className="w-3 h-3 stroke-[3]" />
            </span>
            <span className="whitespace-nowrap">تأكيد</span>
            <span className="w-5 shrink-0" aria-hidden="true" />
          </button>

          <button
            type="button"
            disabled={isActionDisabled}
            onClick={handleToggleReschedule}
            className="w-full min-h-[44px] px-3.5 py-2.5 rounded-lg bg-[#0074a6] hover:bg-[#005f88] text-white text-sm font-bold flex items-center justify-between transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <span
              className="w-5 h-5 rounded-full bg-indigo-400 text-white flex items-center justify-center shrink-0"
              aria-hidden="true"
            >
              <Check className="w-3 h-3 stroke-[3]" />
            </span>
            <span className="whitespace-nowrap">تغيير الموعد</span>
            <span className="w-5 shrink-0" aria-hidden="true" />
          </button>

          <button
            type="button"
            disabled={isActionDisabled}
            onClick={() => {
              if (isActionDisabled) return;
              setErrorMsg('');
              setActiveAction((prev) => (prev === 'cancel' ? 'none' : 'cancel'));
            }}
            className="w-full min-h-[44px] px-3.5 py-2.5 rounded-lg bg-[#0074a6] hover:bg-[#005f88] text-white text-sm font-bold flex items-center justify-between transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <span
              className="w-5 h-5 rounded-full bg-indigo-400 text-white flex items-center justify-center shrink-0"
              aria-hidden="true"
            >
              <Check className="w-3 h-3 stroke-[3]" />
            </span>
            <span className="whitespace-nowrap">إلغاء</span>
            <span className="w-5 shrink-0" aria-hidden="true" />
          </button>
        </div>

        {/* Inline Reschedule Picker */}
        {activeAction === 'reschedule' && !isActionDisabled && (
          <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
            <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800">
              <CalendarClock className="w-4 h-4 text-teal-700 shrink-0" aria-hidden="true" />
              <span>اختر يوم الموعد الجديد المتاح بالعيادة:</span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {upcomingWorkingDays.map((day) => {
                const isSelected = selectedNewDate === day.iso;
                const isCurrent = booking.date === day.iso;
                return (
                  <button
                    key={day.iso}
                    type="button"
                    onClick={() => setSelectedNewDate(day.iso)}
                    className={`p-2 rounded-lg border text-right transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-teal-700 text-white border-teal-700'
                        : 'bg-white text-slate-800 border-slate-300 hover:border-teal-600'
                    }`}
                  >
                    <span className="block text-xs font-bold whitespace-nowrap">
                      {day.dayName}
                      {isCurrent ? ' (الحالي)' : ''}
                    </span>
                    <span
                      className={`block text-[11px] tabular-nums mt-0.5 ${
                        isSelected ? 'text-teal-100' : 'text-slate-500'
                      }`}
                    >
                      {day.shortDate}
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-1">
              <button
                type="button"
                disabled={submitting || !selectedNewDate}
                onClick={() => void handleSubmitReschedule()}
                className="min-h-[40px] px-4 py-2 text-xs font-bold text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors cursor-pointer disabled:opacity-50"
              >
                {submitting ? 'جاري التعديل...' : 'حفظ الموعد الجديد'}
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => setActiveAction('none')}
                className="min-h-[40px] px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
              >
                تراجع
              </button>
            </div>
          </div>
        )}

        {/* Inline Cancel Confirmation */}
        {activeAction === 'cancel' && !isActionDisabled && (
          <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 space-y-3">
            <div className="flex items-center gap-1.5 text-xs font-bold text-rose-900">
              <XCircle className="w-4 h-4 text-rose-600 shrink-0" aria-hidden="true" />
              <span>هل أنت متأكد من إلغاء هذا الموعد؟</span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={submitting}
                onClick={() => void handleSubmitCancel()}
                className="min-h-[40px] px-4 py-2 text-xs font-bold text-white bg-rose-700 hover:bg-rose-800 rounded-lg transition-colors cursor-pointer disabled:opacity-50"
              >
                {submitting ? 'جاري الإلغاء...' : 'تأكيد إلغاء الموعد'}
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={() => setActiveAction('none')}
                className="min-h-[40px] px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
              >
                تراجع
              </button>
            </div>
          </div>
        )}

        {errorMsg && (
          <p
            role="alert"
            className="text-xs font-medium text-rose-800 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2"
          >
            {errorMsg}
          </p>
        )}
      </div>

      {/* Bottom Confirmation Strip Matching Screenshot */}
      {showConfirmedBanner && (
        <div
          role="status"
          aria-live="polite"
          className="-mt-2 mx-2 sm:mx-4 rounded-xl bg-[#d6f5d6] border border-emerald-200 px-4 py-2.5 shadow-sm flex items-center justify-center gap-2 text-xs sm:text-sm font-extrabold text-slate-900"
        >
          <span>
            {feedbackState === 'rescheduled'
              ? 'تم تغيير موعدك بنجاح. نراك حينها!'
              : 'تم تأكيد موعدك. نراك حينها!'}
          </span>
          <span
            className="w-5 h-5 rounded bg-emerald-600 text-white inline-flex items-center justify-center shrink-0"
            aria-hidden="true"
          >
            <Check className="w-3.5 h-3.5 stroke-[3]" />
          </span>
        </div>
      )}

      {isCancelled && (
        <div
          role="status"
          aria-live="polite"
          className="-mt-2 mx-2 sm:mx-4 rounded-xl bg-rose-100 border border-rose-200 px-4 py-2.5 shadow-sm flex items-center justify-center gap-2 text-xs sm:text-sm font-extrabold text-rose-900"
        >
          <span>تم إلغاء هذا الموعد.</span>
        </div>
      )}

      {isCompleted && (
        <div
          role="status"
          aria-live="polite"
          className="-mt-2 mx-2 sm:mx-4 rounded-xl bg-slate-100 border border-slate-200 px-4 py-2.5 shadow-sm flex items-center justify-center gap-2 text-xs sm:text-sm font-bold text-slate-800"
        >
          <span>تم إتمام الكشف بنجاح.</span>
        </div>
      )}
    </div>
  );
}
