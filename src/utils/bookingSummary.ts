import type { Booking, CreateBookingPayload } from '../types.ts';
import { formatIsoDateArabic } from './dates.ts';
import { getPublicBookingUrl } from './portalUrl.ts';

export interface BuildBookingSummaryOptions {
  centerName?: string;
  clinicPhone?: string;
  includeTicketUrl?: boolean;
}

export interface ConfirmAndSendSummaryParams {
  payload: CreateBookingPayload;
  confirmBooking: (payload: CreateBookingPayload) => Promise<Booking>;
  centerName?: string;
  clinicPhone?: string;
}

export interface ConfirmAndSendSummaryResult {
  booking: Booking;
  summaryText: string;
  summaryStatus: 'copied' | 'ready';
  sentToPhone: string;
}

export function buildPatientBookingSummary(
  booking: Booking,
  options: BuildBookingSummaryOptions = {}
): string {
  const {
    centerName = 'جمعية رعاية المرضى',
    clinicPhone,
    includeTicketUrl = true,
  } = options;

  const ticketUrl = getPublicBookingUrl(`/book?ref=${encodeURIComponent(booking.referenceCode)}`);

  const lines = [
    `تأكيد حجز موعد طبي — ${centerName}`,
    `رقم المرجع: ${booking.referenceCode}`,
    booking.queueNumber ? `رقم الدور: ${booking.queueNumber}` : '',
    `العيادة: ${booking.clinicName} (${booking.visitType})`,
    clinicPhone ? `تليفون العيادة: ${clinicPhone}` : '',
    `الموعد: ${formatIsoDateArabic(booking.date)} · ${booking.timeSlot}`,
    `اسم المريض: ${booking.patientName}`,
    `رقم الهاتف: ${booking.patientPhone}`,
    `السن: ${booking.patientAge} سنة${booking.patientGender ? ` · ${booking.patientGender}` : ''}`,
    booking.medicalHistory ? `التاريخ المرضي: ${booking.medicalHistory}` : '',
    booking.address ? `العنوان: ${booking.address}` : '',
    booking.notes ? `ملاحظات: ${booking.notes}` : '',
    includeTicketUrl ? `رابط التذكرة الإلكترونية: ${ticketUrl}` : '',
  ];

  return lines.filter(Boolean).join('\n');
}

export async function confirmAppointmentAndSendSummary({
  payload,
  confirmBooking,
  centerName = 'جمعية رعاية المرضى',
  clinicPhone,
}: ConfirmAndSendSummaryParams): Promise<ConfirmAndSendSummaryResult> {
  if (!payload.clinicId) {
    throw new Error('يرجى اختيار العيادة أولاً لتأكيد الحجز.');
  }
  if (!payload.patientName?.trim() || payload.patientName.trim().length < 3) {
    throw new Error('يرجى إدخال اسم المريض كاملاً قبل تأكيد الحجز.');
  }
  if (!payload.patientPhone?.trim()) {
    throw new Error('يرجى إدخال رقم هاتف المريض لإرسال ملخص الحجز.');
  }

  const booking = await confirmBooking(payload);
  const summaryText = buildPatientBookingSummary(booking, {
    centerName,
    clinicPhone,
    includeTicketUrl: true,
  });

  let summaryStatus: 'copied' | 'ready' = 'ready';
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(summaryText);
      summaryStatus = 'copied';
    }
  } catch {
    summaryStatus = 'ready';
  }

  return {
    booking,
    summaryText,
    summaryStatus,
    sentToPhone: booking.patientPhone,
  };
}

export async function sendBookingSummaryToPatient(
  booking: Booking,
  summaryText: string
): Promise<'shared' | 'copied' | 'downloaded'> {
  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      await navigator.share({
        title: `تأكيد حجز — ${booking.clinicName}`,
        text: summaryText,
      });
      return 'shared';
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        throw err;
      }
    }
  }

  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(summaryText);
      return 'copied';
    } catch {
      // Fallback to text download below
    }
  }

  const blob = new Blob([summaryText], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `booking-summary-${booking.referenceCode}.txt`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  return 'downloaded';
}

export function getPatientSmsHref(phone: string, summaryText: string): string {
  const digits = phone.replace(/[^\d+]/g, '');
  return `sms:${digits}?body=${encodeURIComponent(summaryText)}`;
}
