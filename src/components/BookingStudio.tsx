import { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowDown,
  Baby,
  Building2,
  CalendarDays,
  Check,
  ClipboardList,
  Clock,
  CreditCard,
  HeartPulse,
  Hospital,
  Lock,
  LockOpen,
  MapPin,
  Megaphone,
  Phone,
  QrCode,
  Search,
  Stethoscope,
  User,
  UserCheck,
  X,
} from 'lucide-react';
import careClinicBackdrop from '../assets/images/care_clinic_backdrop_1796818810127.jpg';
import careHeroDoctorsBanner from '../assets/images/care_hero_doctors_banner_1796818810408.jpg';
import {
  DEFAULT_BOOKING_LOCK_MESSAGE,
  DEFAULT_BOOKING_NOTICES,
  DEFAULT_CENTER_LOGO,
  DEFAULT_CLINIC_SECTIONS,
  RADIOLOGY_TYPES,
} from '../data/clinics.ts';
import type {
  AppSettings,
  AuthActor,
  Booking,
  BookingNotice,
  BookingStatus,
  Clinic,
  CreateBookingPayload,
} from '../types.ts';
import {
  formatIsoDateArabic,
  formatWorkingDaysArabic,
  getIsoDayOfWeek,
  getUpcomingDays,
  isClinicWorkingOnDay,
  resolveAutoBookingTimeSlot,
  resolveClinicFixedStartTime,
  resolveNextQueueNumber,
} from '../utils/dates.ts';
import { BookingBarcodeTicket } from './BookingBarcodeTicket.tsx';
import { ClinicLinkModal } from './ClinicLinkModal.tsx';
import { LiveClockDate } from './LiveClockDate.tsx';

interface AvailabilityInfo {
  bookedCount: number;
  dailyLimit: number;
  nextQueueNumber?: number;
}

interface BookingStudioProps {
  clinics: Clinic[];
  settings: AppSettings;
  bookings: Booking[];
  selectedClinicId: string;
  visitType: string;
  currentActor?: AuthActor | null;
  onChangeClinic: (clinicId: string) => void;
  onChangeVisitType: (visitType: string) => void;
  onCreateBooking: (payload: CreateBookingPayload) => Promise<Booking>;
  onUpdateBooking?: (
    id: string,
    updates: {
      status?: BookingStatus;
      date?: string;
      timeSlot?: string;
      cancelReason?: string;
    }
  ) => Promise<void>;
  onJumpToAppointments?: () => void;
  onToggleBookingLock?: (locked: boolean) => Promise<void>;
  isIsolatedPortal?: boolean;
  availabilityOverride?: AvailabilityInfo;
  onDateChange?: (date: string) => void;
  onBookingSuccess?: () => void;
  externalSearchQuery?: string;
  onExternalSearchChange?: (query: string) => void;
}

function formatConfirmationSubtitle(booking: Booking): string {
  const weekday = formatIsoDateArabic(booking.date).split(' ')[0] ?? '';
  const compactTime = booking.timeSlot
    .trim()
    .replace(/^0(\d:)/, '$1')
    .replace(/\s*مساءً/g, ' م')
    .replace(/\s*صباحاً/g, ' ص')
    .replace(/\s*ظهراً/g, ' م');

  return [[weekday, compactTime].filter(Boolean).join(' '), booking.visitType]
    .filter(Boolean)
    .join(' · ');
}

function getSectionIcon(sectionId: string) {
  if (sectionId === 'all') return Hospital;
  if (sectionId.includes('women') || sectionId.includes('family') || sectionId.includes('pediatric')) {
    return Baby;
  }
  if (sectionId.includes('special')) return Activity;
  if (sectionId.includes('medical') || sectionId.includes('surgical')) return Stethoscope;
  return Building2;
}

function getClinicTileIcon(clinic: Clinic) {
  const id = clinic.id.toLowerCase();
  if (id.includes('cardio') || id.includes('heart')) return HeartPulse;
  if (id.includes('pediatric') || id.includes('gyne') || id.includes('family')) return Baby;
  if (id.includes('radio') || id.includes('lab')) return Activity;
  return Stethoscope;
}

export function BookingStudio({
  clinics,
  settings,
  bookings,
  selectedClinicId,
  visitType,
  currentActor,
  onChangeClinic,
  onChangeVisitType,
  onCreateBooking,
  onUpdateBooking: _onUpdateBooking,
  onJumpToAppointments,
  onToggleBookingLock,
  isIsolatedPortal = false,
  availabilityOverride,
  onDateChange,
  onBookingSuccess,
  externalSearchQuery,
  onExternalSearchChange,
}: BookingStudioProps) {
  const days = useMemo(() => getUpcomingDays(7), []);

  const enabledVisitTypes = useMemo(
    () => settings.visitTypes.filter((v) => v.enabled),
    [settings.visitTypes]
  );

  const activeClinic = useMemo(
    () =>
      clinics.find((c) => c.id === selectedClinicId) ??
      clinics.find((c) => !c.isClosed) ??
      clinics[0],
    [clinics, selectedClinicId]
  );

  const [selectedDate, setSelectedDate] = useState<string>(days[0]?.iso ?? '');
  const [clockTick, setClockTick] = useState<number>(() => Date.now());
  const [heroImgFailed, setHeroImgFailed] = useState(false);
  const [backdropImgFailed, setBackdropImgFailed] = useState(false);

  const [patientName, setPatientName] = useState('');
  const [patientAge, setPatientAge] = useState('');
  const [patientPhone, setPatientPhone] = useState('');
  const [patientGender, setPatientGender] = useState<'ذكر' | 'أنثى'>('ذكر');
  const [nationalId, setNationalId] = useState('');
  const [address, setAddress] = useState('');
  const [medicalHistory, setMedicalHistory] = useState('');
  const [notes, setNotes] = useState('');
  const [customValues, setCustomValues] = useState<Record<string, string>>({});

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [confirmedBooking, setConfirmedBooking] = useState<Booking | null>(null);
  const [showClinicLinkModal, setShowClinicLinkModal] = useState(false);
  const [clinicCategoryFilter, setClinicCategoryFilter] = useState<string>('all');
  const [internalSearchQuery, setInternalSearchQuery] = useState('');

  const clinicSearchQuery = externalSearchQuery ?? internalSearchQuery;
  const handleSearchChange = (next: string) => {
    if (onExternalSearchChange) {
      onExternalSearchChange(next);
    } else {
      setInternalSearchQuery(next);
    }
  };

  const clinicSections = useMemo(
    () =>
      settings.sections && settings.sections.length > 0
        ? settings.sections
        : DEFAULT_CLINIC_SECTIONS,
    [settings.sections]
  );

  useEffect(() => {
    if (
      clinicCategoryFilter !== 'all' &&
      !clinicSections.some((s) => s.id === clinicCategoryFilter)
    ) {
      setClinicCategoryFilter('all');
    }
  }, [clinicCategoryFilter, clinicSections]);

  const visibleClinics = useMemo(() => {
    const q = clinicSearchQuery.trim().toLowerCase();
    const byCategory =
      clinicCategoryFilter === 'all'
        ? clinics
        : clinics.filter((c) => c.category === clinicCategoryFilter);

    const base = byCategory.length > 0 || clinicCategoryFilter !== 'all' ? byCategory : clinics;
    if (!q) return base;
    return base.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        (c.categoryLabel ?? '').toLowerCase().includes(q) ||
        (c.shortDescription ?? '').toLowerCase().includes(q) ||
        (c.phone ?? '').toLowerCase().includes(q)
    );
  }, [clinics, clinicCategoryFilter, clinicSearchQuery]);

  const dayBookedCount = useMemo(() => {
    if (availabilityOverride) {
      return availabilityOverride.bookedCount;
    }
    if (!activeClinic) return 0;
    return bookings.filter(
      (b) => b.clinicId === activeClinic.id && b.date === selectedDate && b.status !== 'cancelled'
    ).length;
  }, [availabilityOverride, bookings, activeClinic, selectedDate]);

  const dailyLimit = availabilityOverride?.dailyLimit ?? activeClinic?.dailyLimit ?? 30;
  const remainingSpots = Math.max(0, dailyLimit - dayBookedCount);
  const isClinicDayFull = remainingSpots <= 0;

  const nextQueueNumber = useMemo(() => {
    if (isClinicDayFull) return 0;
    if (availabilityOverride) {
      return availabilityOverride.nextQueueNumber ?? dayBookedCount + 1;
    }
    if (!activeClinic) {
      return dayBookedCount + 1;
    }
    const usedQueueNumbers = bookings
      .filter(
        (b) =>
          b.clinicId === activeClinic.id &&
          b.date === selectedDate &&
          b.status !== 'cancelled' &&
          typeof b.queueNumber === 'number'
      )
      .map((b) => b.queueNumber as number);
    return resolveNextQueueNumber(dailyLimit, usedQueueNumbers, dayBookedCount);
  }, [
    isClinicDayFull,
    availabilityOverride,
    dailyLimit,
    dayBookedCount,
    activeClinic,
    bookings,
    selectedDate,
  ]);

  const validDaysForClinic = useMemo(
    () => days.filter((d) => isClinicWorkingOnDay(activeClinic, d.dayOfWeek)),
    [days, activeClinic]
  );

  useEffect(() => {
    if (!activeClinic || activeClinic.isClosed) return;
    const currentDayOfWeek = getIsoDayOfWeek(selectedDate);
    if (!isClinicWorkingOnDay(activeClinic, currentDayOfWeek) && validDaysForClinic.length > 0) {
      setSelectedDate(validDaysForClinic[0].iso);
    }
  }, [activeClinic, selectedDate, validDaysForClinic]);

  useEffect(() => {
    onDateChange?.(selectedDate);
  }, [selectedDate, onDateChange]);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setClockTick(Date.now());
    }, 15000);
    return () => window.clearInterval(timer);
  }, []);

  const fixedStartInfo = useMemo(() => resolveClinicFixedStartTime(activeClinic), [activeClinic]);

  const autoTimeSlotPreview = useMemo(
    () => resolveAutoBookingTimeSlot(activeClinic, selectedDate, new Date(clockTick)),
    [activeClinic, selectedDate, clockTick]
  );

  useEffect(() => {
    if (
      activeClinic &&
      (activeClinic.id === 'gynecology' || activeClinic.id === 'family-planning')
    ) {
      setPatientGender('أنثى');
    }
  }, [activeClinic]);

  const isRadiology = activeClinic?.id === 'radiology';

  useEffect(() => {
    if (isRadiology) {
      if (!RADIOLOGY_TYPES.some((r) => r.label === visitType)) {
        onChangeVisitType(RADIOLOGY_TYPES[0].label);
      }
      return;
    }
    if (enabledVisitTypes.length > 0 && !enabledVisitTypes.some((v) => v.label === visitType)) {
      onChangeVisitType(enabledVisitTypes[0].label);
    }
  }, [isRadiology, enabledVisitTypes, visitType, onChangeVisitType]);

  function scrollToBookingDetails() {
    const el = document.getElementById('care-booking-details');
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg('');

    if (!activeClinic) {
      setErrorMsg('يرجى اختيار العيادة أولاً.');
      return;
    }
    if (activeClinic.isClosed) {
      setErrorMsg(`${activeClinic.name} مغلقة حالياً ولا تقبل حجوزات.`);
      return;
    }
    if (isClinicDayFull) {
      setErrorMsg(`اكتمل الحد الأقصى للحجز (${dailyLimit} فرداً) في ${activeClinic.name} لهذا اليوم.`);
      return;
    }
    const effectiveSlot = resolveAutoBookingTimeSlot(activeClinic, selectedDate, new Date());
    if (!selectedDate) {
      setErrorMsg('يرجى اختيار التاريخ المتاح للحجز.');
      return;
    }
    const chosenDayOfWeek = getIsoDayOfWeek(selectedDate);
    if (!isClinicWorkingOnDay(activeClinic, chosenDayOfWeek)) {
      setErrorMsg(
        `${activeClinic.name} تعمل أيام: ${formatWorkingDaysArabic(activeClinic.workingDays)} فقط. يرجى اختيار يوم عمل متاح.`
      );
      return;
    }

    const cleanName = patientName.trim();
    const cleanPhone = patientPhone.trim();
    const parsedAge = Number(patientAge);

    if (cleanName.length < 3) {
      setErrorMsg('يرجى كتابة اسم المريض ثلاثياً أو كاملاً (3 أحرف على الأقل).');
      return;
    }
    if (!patientAge.trim() || !Number.isFinite(parsedAge) || parsedAge < 1 || parsedAge > 120) {
      setErrorMsg('يرجى إدخال سن المريض بشكل صحيح (من 1 إلى 120 سنة).');
      return;
    }
    if (!/^[\d+\-\s]{8,16}$/.test(cleanPhone)) {
      setErrorMsg('يرجى إدخال رقم تليفون صحيح مكون من 8 إلى 15 رقماً.');
      return;
    }

    const cleanNationalId = nationalId.replace(/[^\d]/g, '');
    if (settings.showNationalIdField) {
      if (settings.requireNationalIdField && !cleanNationalId) {
        setErrorMsg('يرجى إدخال رقم البطاقة المكون من 14 رقماً.');
        return;
      }
      if (cleanNationalId.length > 0 && !/^\d{14}$/.test(cleanNationalId)) {
        setErrorMsg('رقم البطاقة يجب أن يكون مكوناً من 14 رقماً بالضبط.');
        return;
      }
    }

    const cleanAddress = address.trim();
    if (settings.showAddressField) {
      if (settings.requireAddressField && cleanAddress.length < 3) {
        setErrorMsg('يرجى إدخال عنوان المريض (3 أحرف على الأقل).');
        return;
      }
      if (cleanAddress.length > 0 && cleanAddress.length < 3) {
        setErrorMsg('يرجى كتابة العنوان بشكل أوضح (3 أحرف على الأقل).');
        return;
      }
    }

    for (const field of settings.customFields) {
      if (field.required && !(customValues[field.id] ?? '').trim()) {
        setErrorMsg(`يرجى استيفاء بند: ${field.label}`);
        return;
      }
    }

    const cleanMedicalHistory = medicalHistory.trim();

    setSubmitting(true);
    try {
      const created = await onCreateBooking({
        clinicId: activeClinic.id,
        visitType,
        date: selectedDate,
        timeSlot: effectiveSlot,
        patientName: cleanName,
        patientPhone: cleanPhone,
        patientAge: parsedAge,
        patientGender: settings.showGenderField ? patientGender : undefined,
        nationalId: settings.showNationalIdField && cleanNationalId ? cleanNationalId : undefined,
        address: settings.showAddressField && cleanAddress ? cleanAddress : undefined,
        medicalHistory: cleanMedicalHistory || undefined,
        notes: settings.showNotesField ? notes.trim() : '',
        customValues: Object.keys(customValues).length > 0 ? customValues : undefined,
      });

      setConfirmedBooking(created);
      onBookingSuccess?.();
      setPatientName('');
      setPatientAge('');
      setPatientPhone('');
      setNationalId('');
      setAddress('');
      setMedicalHistory('');
      setNotes('');
      setCustomValues({});
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'تعذر إتمام الحجز، يرجى المحاولة مرة أخرى.'
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section id="booking" className="py-6 lg:py-8 bg-[#F6FAFA]">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 space-y-6">
        {/* Staff View Header Bar when inside App Dashboard */}
        {!isIsolatedPortal && (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white border border-slate-200 rounded-2xl px-5 py-4 shadow-xs">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-11 h-11 rounded-2xl bg-[#E6F8F7] text-[#008C86] flex items-center justify-center shrink-0">
                <HeartPulse className="w-6 h-6" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <h2 className="font-display text-lg sm:text-xl font-extrabold text-slate-900 truncate">
                  إضافة حجز عيادة أونلاين
                </h2>
                <p className="text-xs text-slate-500">
                  اختر العيادة والموعد وسجّل بيانات المريض ليصدر رقم الدور والتذكرة تلقائياً
                </p>
              </div>
            </div>
            <div className="shrink-0">
              <LiveClockDate variant="light" />
            </div>
          </div>
        )}

        {/* Care App Hero Banner matching the photographic turquoise promo card in reference */}
        {!settings.bookingPageLocked && !confirmedBooking && (
          <div className="relative overflow-hidden rounded-3xl shadow-sm bg-gradient-to-l from-[#00A8A8] via-[#0097A7] to-[#0284C7] min-h-[176px] sm:min-h-[208px] flex items-center">
            {!heroImgFailed ? (
              <img
                src={careHeroDoctorsBanner}
                alt={`أطباء ${settings.centerName}`}
                referrerPolicy="no-referrer"
                onError={() => setHeroImgFailed(true)}
                className="absolute inset-0 w-full h-full object-cover object-left"
              />
            ) : (
              <div
                aria-hidden="true"
                className="absolute inset-0 bg-gradient-to-l from-[#00B5AD] via-[#0097A7] to-[#0284C7]"
              />
            )}
            <div
              aria-hidden="true"
              className="absolute inset-0 bg-gradient-to-l from-[#008C86]/95 via-[#0097A7]/85 to-[#0284C7]/25"
            />
            <div className="relative z-10 w-full px-5 sm:px-8 py-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="max-w-lg space-y-2 text-white">
                <div className="flex items-center gap-2 text-teal-50 text-xs font-semibold">
                  <HeartPulse className="w-4 h-4 text-white shrink-0" aria-hidden="true" />
                  <span>{settings.centerName}</span>
                </div>
                <h2 className="font-display text-xl sm:text-3xl font-extrabold leading-tight text-balance">
                  احجز طبيبك الآن بكل سهولة
                </h2>
                <p className="text-xs sm:text-sm text-teal-50/95 leading-relaxed">
                  اختر العيادة التخصصية المناسبة وتابع المواعيد المتاحة مع تأكيد فوري للدور والتذكرة.
                </p>
                <div className="pt-1">
                  <button
                    type="button"
                    onClick={scrollToBookingDetails}
                    className="min-h-[42px] inline-flex items-center gap-2 px-5 py-2 text-xs sm:text-sm font-bold text-[#007B75] bg-white hover:bg-teal-50 rounded-xl shadow-sm transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <span>احجز الآن</span>
                    <ArrowDown className="w-4 h-4" aria-hidden="true" />
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Active Booking Notices */}
        {(settings.bookingNotices ?? DEFAULT_BOOKING_NOTICES)
          .filter((notice) => notice.enabled && notice.text.trim().length > 0)
          .map((notice: BookingNotice) => {
            const containerToneClass =
              notice.tone === 'rose'
                ? 'bg-rose-50 border-rose-200 text-rose-950'
                : notice.tone === 'amber'
                ? 'bg-amber-50 border-amber-200 text-amber-950'
                : 'bg-[#E6F8F7] border-[#00B5AD]/30 text-[#005F5A]';
            const iconToneClass =
              notice.tone === 'rose'
                ? 'text-rose-700'
                : notice.tone === 'amber'
                ? 'text-amber-700'
                : 'text-[#008C86]';
            const iconType = notice.icon ?? (notice.tone === 'amber' ? 'alert' : 'clock');

            return (
              <div
                key={notice.id}
                role="note"
                className={`flex items-start sm:items-center gap-3 px-4 py-3.5 rounded-2xl border ${containerToneClass}`}
              >
                {iconType === 'alert' ? (
                  <AlertTriangle
                    className={`w-5 h-5 shrink-0 mt-0.5 sm:mt-0 ${iconToneClass}`}
                    aria-hidden="true"
                  />
                ) : iconType === 'megaphone' ? (
                  <Megaphone
                    className={`w-5 h-5 shrink-0 mt-0.5 sm:mt-0 ${iconToneClass}`}
                    aria-hidden="true"
                  />
                ) : (
                  <Clock
                    className={`w-5 h-5 shrink-0 mt-0.5 sm:mt-0 ${iconToneClass}`}
                    aria-hidden="true"
                  />
                )}
                <p className="text-sm font-semibold tabular-nums leading-relaxed">{notice.text}</p>
              </div>
            );
          })}

        {settings.bookingPageLocked ? (
          <div
            role="status"
            aria-live="polite"
            className="bg-white border border-rose-200 rounded-3xl p-7 sm:p-10 text-center space-y-5 shadow-xs"
          >
            <div className="w-14 h-14 rounded-2xl bg-rose-50 border border-rose-200 text-rose-700 flex items-center justify-center mx-auto">
              <Lock className="w-7 h-7" aria-hidden="true" />
            </div>

            <div className="space-y-2 max-w-xl mx-auto">
              <h3 className="font-display text-xl sm:text-2xl font-bold text-slate-900">
                صفحة الحجز مغلقة مؤقتاً للتحديث والصيانة
              </h3>
              <p className="text-sm sm:text-base text-slate-700 leading-relaxed">
                {settings.bookingPageLockMessage?.trim() || DEFAULT_BOOKING_LOCK_MESSAGE}
              </p>
            </div>

            <div className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-slate-50 border border-slate-200 text-xs sm:text-sm text-slate-700">
              <Phone className="w-4 h-4 text-[#008C86] shrink-0" aria-hidden="true" />
              <span>للاستعلام العاجل:</span>
              <span dir="ltr" className="font-mono font-bold text-slate-900 tabular-nums">
                {settings.hotline}
              </span>
            </div>

            {!isIsolatedPortal && onToggleBookingLock && (
              <div className="pt-2">
                <button
                  type="button"
                  onClick={() => void onToggleBookingLock(false)}
                  className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-[#00A8A8] hover:bg-[#008C86] rounded-xl transition-colors cursor-pointer"
                >
                  <LockOpen className="w-4 h-4" aria-hidden="true" />
                  <span>فتح صفحة الحجز واستئناف الحجوزات</span>
                </button>
              </div>
            )}
          </div>
        ) : confirmedBooking ? (
          <div className="bg-white border border-slate-200 rounded-3xl p-6 sm:p-8 space-y-6 shadow-xs">
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
              <div className="space-y-3">
                <div
                  className="w-14 h-14 rounded-2xl bg-[#E6F8F7] text-[#008C86] flex items-center justify-center"
                  aria-hidden="true"
                >
                  <Check className="w-7 h-7 stroke-[2.5]" />
                </div>
                <div className="space-y-1">
                  <h3 className="font-display text-2xl sm:text-3xl font-extrabold text-slate-900">
                    تم تأكيد حجزك
                  </h3>
                  <p className="text-sm sm:text-base text-slate-600 font-medium tabular-nums">
                    {formatConfirmationSubtitle(confirmedBooking)}
                  </p>
                </div>
              </div>

              <div
                role="status"
                aria-live="polite"
                className="flex flex-wrap sm:flex-col items-start sm:items-end gap-4 sm:gap-2 pt-1"
              >
                {confirmedBooking.queueNumber && (
                  <div className="text-right sm:text-left">
                    <span className="block text-xs text-slate-500">ترتيبك في الكشف اليوم</span>
                    <span className="font-display text-2xl font-extrabold text-[#008C86] tabular-nums">
                      رقم {confirmedBooking.queueNumber}
                    </span>
                  </div>
                )}
                <div className="text-right sm:text-left">
                  <span className="block text-xs text-slate-500">رقم المرجع</span>
                  <span className="font-mono text-sm sm:text-base font-bold text-slate-900 tabular-nums">
                    {confirmedBooking.referenceCode}
                  </span>
                </div>
              </div>
            </div>

            <div className="bg-[#F6FAFA] border border-slate-200/80 rounded-2xl p-5 sm:p-6">
              <dl className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-6 gap-y-4 text-sm">
                <div>
                  <dt className="text-xs text-slate-500">اسم المريض</dt>
                  <dd className="font-semibold text-slate-900 mt-0.5">
                    {confirmedBooking.patientName}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">السن</dt>
                  <dd className="font-semibold text-slate-900 mt-0.5 tabular-nums">
                    {confirmedBooking.patientAge} سنة
                    {confirmedBooking.patientGender ? ` · ${confirmedBooking.patientGender}` : ''}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">رقم التليفون</dt>
                  <dd
                    className="font-mono font-semibold text-slate-900 mt-0.5 tabular-nums text-right"
                    dir="ltr"
                  >
                    {confirmedBooking.patientPhone}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">العيادة</dt>
                  <dd className="font-semibold text-slate-900 mt-0.5">
                    {confirmedBooking.clinicName}
                    {(() => {
                      const clinicPhone = clinics.find(
                        (c) => c.id === confirmedBooking.clinicId
                      )?.phone;
                      return clinicPhone ? (
                        <span
                          dir="ltr"
                          className="block text-xs font-mono text-slate-500 font-normal mt-0.5 tabular-nums text-right"
                        >
                          تليفون العيادة: {clinicPhone}
                        </span>
                      ) : null;
                    })()}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">
                    {confirmedBooking.clinicId === 'radiology' ? 'نوع الأشعة' : 'نوع الكشف'}
                  </dt>
                  <dd className="font-semibold text-slate-900 mt-0.5">
                    {confirmedBooking.visitType}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">تاريخ وساعة الموعد</dt>
                  <dd className="font-semibold text-[#008C86] mt-0.5 tabular-nums">
                    {formatIsoDateArabic(confirmedBooking.date)} · {confirmedBooking.timeSlot}
                    {confirmedBooking.queueNumber
                      ? ` · رقم الدور ${confirmedBooking.queueNumber}`
                      : ''}
                  </dd>
                </div>
                {confirmedBooking.nationalId && (
                  <div>
                    <dt className="text-xs text-slate-500">رقم البطاقة</dt>
                    <dd
                      className="font-mono font-semibold text-slate-900 mt-0.5 tabular-nums text-right"
                      dir="ltr"
                    >
                      {confirmedBooking.nationalId}
                    </dd>
                  </div>
                )}
                {confirmedBooking.address && (
                  <div>
                    <dt className="text-xs text-slate-500">العنوان</dt>
                    <dd className="font-semibold text-slate-900 mt-0.5">
                      {confirmedBooking.address}
                    </dd>
                  </div>
                )}
                {confirmedBooking.medicalHistory && (
                  <div className="sm:col-span-2 lg:col-span-3">
                    <dt className="text-xs text-slate-500">التاريخ المرضي</dt>
                    <dd className="font-semibold text-slate-900 mt-0.5 leading-relaxed whitespace-pre-line">
                      {confirmedBooking.medicalHistory}
                    </dd>
                  </div>
                )}
              </dl>
            </div>

            <BookingBarcodeTicket
              booking={confirmedBooking}
              compact
              centerName={settings.centerName}
              logoUrl={settings.logoUrl}
            />

            <div className="pt-5 border-t border-slate-200 flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => {
                  setConfirmedBooking(null);
                }}
                className="min-h-[44px] px-5 py-2.5 text-sm font-bold text-white bg-gradient-to-l from-[#00B8B0] to-[#0097A7] hover:from-[#00A39C] hover:to-[#008291] rounded-xl transition-colors whitespace-nowrap cursor-pointer"
              >
                إضافة حجز آخر
              </button>
              {!isIsolatedPortal && onJumpToAppointments && (
                <button
                  type="button"
                  onClick={onJumpToAppointments}
                  className="min-h-[44px] px-5 py-2.5 text-sm font-medium text-slate-800 border border-slate-300 hover:border-slate-400 rounded-xl transition-colors whitespace-nowrap cursor-pointer"
                >
                  عرض سجل الحجوزات
                </button>
              )}
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} noValidate className="space-y-6">
            {/* Quick Category Shortcut Tiles (Care App Home Icon Grid) */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {[{ id: 'all', label: 'جميع العيادات' }, ...clinicSections].map((sec) => {
                const Icon = getSectionIcon(sec.id);
                const active = clinicCategoryFilter === sec.id;
                const countInSection =
                  sec.id === 'all'
                    ? clinics.length
                    : clinics.filter((c) => c.category === sec.id).length;

                return (
                  <button
                    key={sec.id}
                    type="button"
                    onClick={() => setClinicCategoryFilter(sec.id)}
                    className={`min-h-[84px] rounded-2xl border p-3.5 flex flex-col items-center justify-center gap-2 text-center transition-all cursor-pointer ${
                      active
                        ? 'bg-white border-[#00B5AD] ring-2 ring-[#00B5AD]/25 shadow-sm'
                        : 'bg-white border-slate-200/90 hover:border-[#00B5AD]/50'
                    }`}
                  >
                    <span
                      className={`w-10 h-10 rounded-xl flex items-center justify-center transition-colors ${
                        active
                          ? 'bg-[#00B5AD] text-white'
                          : 'bg-[#E6F8F7] text-[#008C86]'
                      }`}
                    >
                      <Icon className="w-5 h-5" aria-hidden="true" />
                    </span>
                    <div className="min-w-0 w-full">
                      <span className="block text-xs sm:text-sm font-bold text-slate-900 truncate">
                        {sec.label}
                      </span>
                      <span className="block text-[11px] text-slate-500 tabular-nums">
                        {countInSection} عيادة
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Section 1: Clinic Directory Cards matching Care App Clinics List */}
            <div className="space-y-3.5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <h3 className="font-display text-base sm:text-lg font-extrabold text-slate-900">
                    01. اختر العيادة
                  </h3>
                  <span className="text-xs text-slate-500 tabular-nums">
                    {clinics.filter((c) => !c.isClosed).length} عيادات مفتوحة
                  </span>
                </div>

                {/* Staff / non-portal Search Bar */}
                {externalSearchQuery === undefined && (
                  <div className="relative w-full sm:w-72">
                    <Search
                      className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none"
                      aria-hidden="true"
                    />
                    <input
                      type="search"
                      value={clinicSearchQuery}
                      onChange={(e) => handleSearchChange(e.target.value)}
                      placeholder="ابحث عن عيادة أو تخصص..."
                      aria-label="ابحث عن عيادة أو تخصص"
                      className="w-full min-h-[42px] bg-white border border-slate-200 rounded-xl pr-9 pl-8 py-2 text-xs sm:text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#00B5AD]"
                    />
                    {clinicSearchQuery && (
                      <button
                        type="button"
                        onClick={() => handleSearchChange('')}
                        aria-label="مسح البحث"
                        className="absolute left-2 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                )}
              </div>

              {/* Filter Tabs Row matching Care App rounded turquoise active filter button */}
              <div
                role="tablist"
                aria-label="تصفية العيادات حسب القسم"
                className="flex flex-wrap items-center gap-2"
              >
                {[{ id: 'all', label: 'الكل' }, ...clinicSections].map((tab) => {
                  const active = clinicCategoryFilter === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setClinicCategoryFilter(tab.id)}
                      className={`min-h-[38px] px-4 py-1.5 text-xs font-bold rounded-xl border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        active
                          ? 'bg-[#00B5AD] text-white border-[#00B5AD] shadow-xs'
                          : 'bg-white text-slate-600 border-slate-200 hover:border-[#00B5AD]/50 hover:text-slate-900'
                      }`}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>

              {visibleClinics.length === 0 ? (
                <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center space-y-2">
                  <p className="text-sm font-semibold text-slate-700">
                    لا توجد عيادات مطابقة لبحثك.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      handleSearchChange('');
                      setClinicCategoryFilter('all');
                    }}
                    className="px-4 py-2 text-xs font-bold text-[#008C86] bg-[#E6F8F7] rounded-xl cursor-pointer"
                  >
                    عرض جميع العيادات
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-2 sm:gap-2.5">
                  {visibleClinics.map((clinic) => {
                    const active = clinic.id === activeClinic?.id;
                    const TileIcon = getClinicTileIcon(clinic);
                    const daysText =
                      clinic.workingDays &&
                      clinic.workingDays.length > 0 &&
                      clinic.workingDays.length < 7
                        ? formatWorkingDaysArabic(clinic.workingDays)
                        : clinic.durationMinutes > 0
                        ? `${clinic.durationMinutes} دقيقة`
                        : 'متاحة يومياً';

                    return (
                      <button
                        key={clinic.id}
                        type="button"
                        disabled={clinic.isClosed}
                        onClick={() => {
                          onChangeClinic(clinic.id);
                        }}
                        className={`text-right px-2.5 py-2 sm:px-3 sm:py-2.5 min-h-[54px] sm:min-h-[60px] rounded-xl border transition-all flex items-center gap-2 sm:gap-2.5 ${
                          clinic.isClosed
                            ? 'bg-slate-100/80 text-slate-400 border-slate-200 cursor-not-allowed'
                            : active
                            ? 'bg-[#F0FDFA] border-[#00B5AD] ring-2 ring-[#00B5AD]/25 shadow-xs cursor-pointer'
                            : 'bg-white text-slate-900 border-slate-200/90 hover:border-[#00B5AD]/60 hover:shadow-xs cursor-pointer'
                        }`}
                      >
                        <span
                          className={`w-8 h-8 sm:w-9 sm:h-9 rounded-lg shrink-0 flex items-center justify-center transition-colors ${
                            clinic.isClosed
                              ? 'bg-slate-200 text-slate-400'
                              : active
                              ? 'bg-[#00B5AD] text-white'
                              : 'bg-[#E6F8F7] text-[#008C86]'
                          }`}
                        >
                          <TileIcon className="w-4 h-4 sm:w-[18px] sm:h-[18px]" aria-hidden="true" />
                        </span>

                        <div className="min-w-0 flex-1 space-y-0.5">
                          <div className="flex items-center justify-between gap-1">
                            <span
                              className={`font-display text-xs sm:text-sm font-extrabold truncate ${
                                clinic.isClosed
                                  ? 'text-slate-400'
                                  : active
                                  ? 'text-[#007B75]'
                                  : 'text-slate-900'
                              }`}
                            >
                              {clinic.name}
                            </span>
                            {clinic.isClosed ? (
                              <Lock className="w-3.5 h-3.5 text-rose-500 shrink-0" aria-hidden="true" />
                            ) : active ? (
                              <span
                                aria-hidden="true"
                                className="w-4 h-4 rounded-full bg-[#00B5AD] text-white flex items-center justify-center shrink-0"
                              >
                                <Check className="w-2.5 h-2.5 stroke-[3]" />
                              </span>
                            ) : null}
                          </div>

                          <div className="flex items-center gap-1 text-[10px] sm:text-[11px] text-slate-500 tabular-nums truncate">
                            <span className={`truncate ${clinic.isClosed ? 'text-rose-600 font-semibold' : ''}`}>
                              {clinic.isClosed ? 'مغلقة حالياً' : daysText}
                            </span>
                            {clinic.workingHours?.trim() && !clinic.isClosed && (
                              <>
                                <span aria-hidden="true" className="hidden sm:inline">·</span>
                                <span className="hidden sm:inline truncate">{clinic.workingHours}</span>
                              </>
                            )}
                            {clinic.phone && (
                              <>
                                <span aria-hidden="true" className="hidden md:inline">·</span>
                                <span dir="ltr" className="hidden md:inline font-mono">
                                  {clinic.phone}
                                </span>
                              </>
                            )}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Section 2 & 3: Selected Clinic Detail Card + Day & Visit Type */}
            <div
              id="care-booking-details"
              className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start"
            >
              {/* Selected Clinic Spotlight & Available Days (7 cols) */}
              <div className="lg:col-span-7 bg-white border border-slate-200 rounded-3xl overflow-hidden shadow-xs">
                {/* Care App Clinic Detail Backdrop Header */}
                <div className="relative h-28 sm:h-32 bg-gradient-to-l from-[#00B8B0] to-[#0284C7] overflow-hidden">
                  {!backdropImgFailed ? (
                    <img
                      src={careClinicBackdrop}
                      alt={activeClinic?.name ?? settings.centerName}
                      referrerPolicy="no-referrer"
                      onError={() => setBackdropImgFailed(true)}
                      className="w-full h-full object-cover"
                    />
                  ) : null}
                  <div
                    aria-hidden="true"
                    className="absolute inset-0 bg-gradient-to-t from-slate-900/55 via-slate-900/15 to-transparent"
                  />
                </div>

                <div className="px-5 sm:px-6 pb-6 space-y-5">
                  {/* Overlapping Emblem + Title */}
                  <div className="flex flex-wrap items-end justify-between gap-3 -mt-8 relative z-10">
                    <div className="flex items-end gap-3.5 min-w-0">
                      <img
                        src={settings.logoUrl || DEFAULT_CENTER_LOGO}
                        onError={(e) => {
                          e.currentTarget.src = DEFAULT_CENTER_LOGO;
                        }}
                        alt=""
                        className="w-16 h-16 rounded-2xl object-contain bg-white border border-slate-200 p-1 shadow-md shrink-0"
                      />
                      <div className="pb-0.5 min-w-0">
                        <h3 className="font-display text-lg sm:text-xl font-extrabold text-slate-900 truncate">
                          {activeClinic?.name ?? 'اختر العيادة'}
                        </h3>
                        {activeClinic && !activeClinic.isClosed && (
                          <p className="text-xs text-slate-600 tabular-nums">
                            {formatWorkingDaysArabic(activeClinic.workingDays)}
                            {activeClinic.workingHours?.trim()
                              ? ` · ${activeClinic.workingHours}`
                              : ''}
                            {activeClinic.phone ? ` · ت: ${activeClinic.phone}` : ''}
                          </p>
                        )}
                      </div>
                    </div>
                  </div>

                  {activeClinic?.shortDescription && (
                    <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                      {activeClinic.shortDescription}
                    </p>
                  )}

                  {/* Step 02: Available Days */}
                  <div className="space-y-2.5 pt-1 border-t border-slate-100">
                    <div className="flex items-center justify-between gap-2">
                      <h4 className="font-display text-sm sm:text-base font-bold text-slate-900 flex items-center gap-2">
                        <CalendarDays className="w-4 h-4 text-[#00A8A8]" aria-hidden="true" />
                        <span>02. تحديد اليوم والموعد</span>
                      </h4>
                      <span className="text-xs text-slate-500">الأيام المتاحة للحجز</span>
                    </div>

                    <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
                      {days.map((day) => {
                        const isWorkingDay = isClinicWorkingOnDay(activeClinic, day.dayOfWeek);
                        const active = selectedDate === day.iso && isWorkingDay;
                        return (
                          <button
                            key={day.iso}
                            type="button"
                            disabled={!isWorkingDay}
                            onClick={() => setSelectedDate(day.iso)}
                            className={`min-h-[54px] py-2 px-2 rounded-2xl border text-center transition-all ${
                              !isWorkingDay
                                ? 'bg-slate-100 text-slate-400 border-slate-200 cursor-not-allowed opacity-75'
                                : active
                                ? 'bg-[#00B5AD] text-white border-[#00B5AD] shadow-xs cursor-pointer'
                                : 'bg-white text-slate-800 border-slate-200 hover:border-[#00B5AD]/60 cursor-pointer'
                            }`}
                          >
                            <span className="block text-[11px] font-bold truncate">
                              {day.dayName === day.weekdayName
                                ? day.dayName
                                : `${day.dayName} (${day.weekdayName})`}
                            </span>
                            <span
                              className={`block text-[11px] tabular-nums mt-0.5 ${
                                !isWorkingDay
                                  ? 'text-slate-400'
                                  : active
                                  ? 'text-teal-50'
                                  : 'text-slate-500'
                              }`}
                            >
                              {isWorkingDay ? day.shortDate : 'لا تعمل'}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Queue & Availability Meter */}
                  {activeClinic && !activeClinic.isClosed && selectedDate && (
                    <div className="bg-[#F6FAFA] border border-slate-200 rounded-2xl px-4 py-3 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span className="font-bold text-slate-900">
                          {isClinicDayFull
                            ? `اكتمل العدد اليومي (${dailyLimit} حجزاً)`
                            : `الدور المتوقع عند الحجز: رقم ${nextQueueNumber}`}
                        </span>
                        <span
                          className={`font-bold tabular-nums ${
                            isClinicDayFull
                              ? 'text-rose-700'
                              : remainingSpots <= 5
                              ? 'text-amber-700'
                              : 'text-[#008C86]'
                          }`}
                        >
                          المتبقي {remainingSpots} من {dailyLimit} مكان متاح
                        </span>
                      </div>
                      <div className="w-full h-2 bg-slate-200 rounded-full overflow-hidden">
                        <div
                          className={`h-full transition-all duration-300 ${
                            isClinicDayFull
                              ? 'bg-rose-600'
                              : remainingSpots <= 5
                              ? 'bg-amber-500'
                              : 'bg-[#00B5AD]'
                          }`}
                          style={{
                            width: `${Math.min(100, Math.round((dayBookedCount / Math.max(1, dailyLimit)) * 100))}%`,
                          }}
                        />
                      </div>
                    </div>
                  )}

                  {activeClinic?.isClosed ? (
                    <div className="p-3.5 rounded-2xl bg-rose-50 border border-rose-200 text-xs sm:text-sm text-rose-800">
                      {activeClinic.name} مغلقة مؤقتاً من الإعدادات. يرجى اختيار عيادة مفتوحة أخرى.
                    </div>
                  ) : isClinicDayFull ? (
                    <div className="p-3.5 rounded-2xl bg-rose-50 border border-rose-200 text-xs sm:text-sm text-rose-800">
                      اكتمل الحد الأقصى للحجز ({dailyLimit} فرداً) في {activeClinic?.name} لهذا
                      اليوم. يرجى اختيار يوم آخر.
                    </div>
                  ) : (
                    <div className="bg-[#E6F8F7] border border-[#00B5AD]/25 rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="space-y-0.5">
                        <span className="block font-bold text-[#006862]">
                          وقت الحجز المسجل تلقائياً
                        </span>
                        <span className="block text-[11px] text-[#007B75]">
                          {fixedStartInfo
                            ? `يُسجّل تلقائياً وقت التسجيل ابتداءً من الموعد المثبت (${fixedStartInfo.label})`
                            : 'يُسجّل تلقائياً حسب توقيت التسجيل الفعلي'}
                        </span>
                      </div>
                      <span className="font-mono text-sm font-extrabold text-[#007B75] tabular-nums whitespace-nowrap">
                        {autoTimeSlotPreview}
                      </span>
                    </div>
                  )}
                </div>
              </div>

              {/* Visit / Service Type Card (5 cols) matching Care App Services List */}
              <div className="lg:col-span-5 bg-white border border-slate-200 rounded-3xl overflow-hidden shadow-xs">
                <div className="px-5 py-4 border-b border-slate-100 flex items-center justify-between gap-2">
                  <h4 className="font-display text-base font-extrabold text-slate-900">
                    {isRadiology ? '03. نوع الأشعة' : '03. خدمات العيادة ونوع الكشف'}
                  </h4>
                </div>
                <div className="divide-y divide-slate-100">
                  {isRadiology
                    ? RADIOLOGY_TYPES.map((rad) => {
                        const active = visitType === rad.label;
                        return (
                          <button
                            key={rad.label}
                            type="button"
                            onClick={() => onChangeVisitType(rad.label)}
                            className={`w-full min-h-[60px] px-5 py-3.5 text-right flex items-center justify-between gap-3 transition-colors cursor-pointer ${
                              active ? 'bg-[#F0FDFA]' : 'bg-white hover:bg-slate-50'
                            }`}
                          >
                            <div className="min-w-0">
                              <p
                                className={`text-sm font-bold ${
                                  active ? 'text-[#007B75]' : 'text-slate-900'
                                }`}
                              >
                                {rad.label}
                              </p>
                              <p className="text-xs text-slate-500 mt-0.5 leading-snug">
                                {rad.note}
                              </p>
                            </div>
                            <span
                              aria-hidden="true"
                              className={`w-6 h-6 rounded-full border flex items-center justify-center shrink-0 transition-colors ${
                                active
                                  ? 'bg-[#00B5AD] border-[#00B5AD] text-white'
                                  : 'bg-white border-slate-300'
                              }`}
                            >
                              {active && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                            </span>
                          </button>
                        );
                      })
                    : enabledVisitTypes.map((vt) => {
                        const active = visitType === vt.label;
                        return (
                          <button
                            key={vt.id}
                            type="button"
                            onClick={() => onChangeVisitType(vt.label)}
                            className={`w-full min-h-[60px] px-5 py-3.5 text-right flex items-center justify-between gap-3 transition-colors cursor-pointer ${
                              active ? 'bg-[#F0FDFA]' : 'bg-white hover:bg-slate-50'
                            }`}
                          >
                            <div className="min-w-0">
                              <p
                                className={`text-sm font-bold ${
                                  active ? 'text-[#007B75]' : 'text-slate-900'
                                }`}
                              >
                                {vt.label}
                              </p>
                              <p className="text-xs text-slate-500 mt-0.5 leading-snug">
                                {vt.note}
                              </p>
                            </div>
                            <span
                              aria-hidden="true"
                              className={`w-6 h-6 rounded-full border flex items-center justify-center shrink-0 transition-colors ${
                                active
                                  ? 'bg-[#00B5AD] border-[#00B5AD] text-white'
                                  : 'bg-white border-slate-300'
                              }`}
                            >
                              {active && <Check className="w-3.5 h-3.5 stroke-[3]" />}
                            </span>
                          </button>
                        );
                      })}
                </div>
              </div>
            </div>

            {/* Section 4: Patient Details Card */}
            <div className="bg-white border border-slate-200 rounded-3xl p-5 sm:p-7 space-y-5 shadow-xs">
              <div className="space-y-1 pb-3 border-b border-slate-100">
                <h3 className="font-display text-lg font-extrabold text-slate-900">
                  04. بيانات تسجيل المريض
                </h3>
                <p className="text-xs text-slate-500">
                  أدخل بيانات المريض المطلوبة لتأكيد الحجز في{' '}
                  <strong className="text-[#008C86]">{activeClinic?.name}</strong>.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-12 gap-4">
                <div className="sm:col-span-6 space-y-1.5">
                  <label htmlFor="patientName" className="block text-sm font-semibold text-slate-800">
                    اسم المريض <span className="text-rose-600">*</span>
                  </label>
                  <div className="relative">
                    <User
                      className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                      aria-hidden="true"
                    />
                    <input
                      id="patientName"
                      type="text"
                      required
                      value={patientName}
                      onChange={(e) => setPatientName(e.target.value)}
                      placeholder="الاسم الثلاثي أو الكامل للمريض"
                      className="w-full min-h-[44px] bg-white border border-slate-300 rounded-xl pr-10 pl-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#00B5AD] focus:ring-2 focus:ring-[#00B5AD]/20"
                    />
                  </div>
                </div>

                <div className="sm:col-span-6 grid grid-cols-12 gap-2.5 items-end">
                  <div
                    className={`${
                      settings.showGenderField ? 'col-span-5' : 'col-span-12 sm:col-span-6'
                    } space-y-1.5`}
                  >
                    <label
                      htmlFor="patientAge"
                      className="block text-sm font-semibold text-slate-800 whitespace-nowrap"
                    >
                      السن <span className="text-rose-600">*</span>
                    </label>
                    <input
                      id="patientAge"
                      type="number"
                      min={1}
                      max={120}
                      required
                      value={patientAge}
                      onChange={(e) => setPatientAge(e.target.value)}
                      placeholder="مثال: 32"
                      className="w-full min-h-[42px] bg-white border border-slate-300 rounded-xl px-2.5 py-2 text-sm text-center font-semibold text-slate-900 tabular-nums placeholder:text-slate-400 focus:outline-none focus:border-[#00B5AD] focus:ring-2 focus:ring-[#00B5AD]/20"
                    />
                  </div>

                  {settings.showGenderField && (
                    <div className="col-span-7 space-y-1.5">
                      <span className="block text-sm font-semibold text-slate-800">النوع</span>
                      <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-xl min-h-[42px] items-center">
                        {(['ذكر', 'أنثى'] as const).map((g) => (
                          <button
                            key={g}
                            type="button"
                            onClick={() => setPatientGender(g)}
                            className={`py-2 text-xs font-bold rounded-lg transition-colors cursor-pointer ${
                              patientGender === g
                                ? 'bg-[#00B5AD] text-white shadow-xs'
                                : 'text-slate-600 hover:text-slate-900'
                            }`}
                          >
                            {g}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                <div className="sm:col-span-6 space-y-1.5">
                  <label htmlFor="patientPhone" className="block text-sm font-semibold text-slate-800">
                    رقم التليفون <span className="text-rose-600">*</span>
                  </label>
                  <div className="relative">
                    <Phone
                      className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                      aria-hidden="true"
                    />
                    <input
                      id="patientPhone"
                      type="tel"
                      required
                      dir="ltr"
                      value={patientPhone}
                      onChange={(e) => setPatientPhone(e.target.value)}
                      placeholder="01000000000"
                      className="w-full min-h-[44px] text-right bg-white border border-slate-300 rounded-xl pr-10 pl-3.5 py-2.5 text-sm font-mono text-slate-900 tabular-nums placeholder:text-slate-400 focus:outline-none focus:border-[#00B5AD] focus:ring-2 focus:ring-[#00B5AD]/20"
                    />
                  </div>
                </div>

                {settings.showNationalIdField && (
                  <div className="sm:col-span-6 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <label
                        htmlFor="patientNationalId"
                        className="block text-sm font-semibold text-slate-800"
                      >
                        رقم البطاقة (14 رقم){' '}
                        {settings.requireNationalIdField ? (
                          <span className="text-rose-600">*</span>
                        ) : (
                          <span className="text-xs font-normal text-slate-500">(اختياري)</span>
                        )}
                      </label>
                      <span className="text-[11px] font-mono text-slate-500 tabular-nums">
                        {nationalId.length} / 14
                      </span>
                    </div>
                    <div className="relative">
                      <CreditCard
                        className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                        aria-hidden="true"
                      />
                      <input
                        id="patientNationalId"
                        type="text"
                        inputMode="numeric"
                        maxLength={14}
                        required={settings.requireNationalIdField}
                        dir="ltr"
                        value={nationalId}
                        onChange={(e) => {
                          const ascii = e.target.value
                            .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
                            .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
                            .replace(/[^\d]/g, '')
                            .slice(0, 14);
                          setNationalId(ascii);
                        }}
                        placeholder="أدخل 14 رقم للبطاقة"
                        className="w-full min-h-[44px] text-right bg-white border border-slate-300 rounded-xl pr-10 pl-3.5 py-2.5 text-sm font-mono text-slate-900 tabular-nums placeholder:text-slate-400 focus:outline-none focus:border-[#00B5AD] focus:ring-2 focus:ring-[#00B5AD]/20"
                      />
                    </div>
                  </div>
                )}

                {settings.showAddressField && (
                  <div className="sm:col-span-6 space-y-1.5">
                    <label
                      htmlFor="patientAddress"
                      className="block text-sm font-semibold text-slate-800"
                    >
                      العنوان{' '}
                      {settings.requireAddressField ? (
                        <span className="text-rose-600">*</span>
                      ) : (
                        <span className="text-xs font-normal text-slate-500">(اختياري)</span>
                      )}
                    </label>
                    <div className="relative">
                      <MapPin
                        className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                        aria-hidden="true"
                      />
                      <input
                        id="patientAddress"
                        type="text"
                        maxLength={200}
                        required={settings.requireAddressField}
                        value={address}
                        onChange={(e) => setAddress(e.target.value)}
                        placeholder="القرية / الشارع / المركز"
                        className="w-full min-h-[44px] bg-white border border-slate-300 rounded-xl pr-10 pl-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#00B5AD] focus:ring-2 focus:ring-[#00B5AD]/20"
                      />
                    </div>
                  </div>
                )}

                {settings.showNotesField && (
                  <div className="sm:col-span-6 space-y-1.5">
                    <label htmlFor="patientNotes" className="block text-sm font-semibold text-slate-800">
                      ملاحظات أو أعراض أولية (اختياري)
                    </label>
                    <input
                      id="patientNotes"
                      type="text"
                      value={notes}
                      onChange={(e) => setNotes(e.target.value)}
                      placeholder="سبب الزيارة أو أي ملاحظات إضافية"
                      className="w-full min-h-[44px] bg-white border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#00B5AD] focus:ring-2 focus:ring-[#00B5AD]/20"
                    />
                  </div>
                )}

                <div className="sm:col-span-12 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <label
                      htmlFor="patientMedicalHistory"
                      className="block text-sm font-semibold text-slate-800"
                    >
                      التاريخ المرضي{' '}
                      <span className="text-xs font-normal text-slate-500">
                        (الأمراض المزمنة، العمليات السابقة، الحساسية الدوائية — اختياري)
                      </span>
                    </label>
                    <span className="text-[11px] font-mono text-slate-500 tabular-nums">
                      {medicalHistory.length} / 500
                    </span>
                  </div>
                  <div className="relative">
                    <ClipboardList
                      className="w-4 h-4 text-slate-400 absolute right-3.5 top-3 pointer-events-none"
                      aria-hidden="true"
                    />
                    <textarea
                      id="patientMedicalHistory"
                      rows={2}
                      maxLength={500}
                      value={medicalHistory}
                      onChange={(e) => setMedicalHistory(e.target.value)}
                      placeholder="مثال: سكري، ضغط دم، حساسية من البنسلين، أو جراحة سابقة..."
                      className="w-full bg-white border border-slate-300 rounded-xl pr-10 pl-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-[#00B5AD] focus:ring-2 focus:ring-[#00B5AD]/20"
                    />
                  </div>
                </div>

                {settings.customFields.map((field) => (
                  <div key={field.id} className="sm:col-span-6 space-y-1.5">
                    <label
                      htmlFor={`cf-${field.id}`}
                      className="block text-sm font-semibold text-slate-800"
                    >
                      {field.label}{' '}
                      {field.required && <span className="text-rose-600">*</span>}
                    </label>
                    {field.type === 'select' ? (
                      <select
                        id={`cf-${field.id}`}
                        required={field.required}
                        value={customValues[field.id] ?? ''}
                        onChange={(e) =>
                          setCustomValues((prev) => ({ ...prev, [field.id]: e.target.value }))
                        }
                        className="w-full min-h-[44px] bg-white border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm text-slate-900 focus:outline-none focus:border-[#00B5AD]"
                      >
                        <option value="">اختر...</option>
                        {(field.options ?? []).map((opt) => (
                          <option key={opt} value={opt}>
                            {opt}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <input
                        id={`cf-${field.id}`}
                        type={field.type === 'number' ? 'number' : 'text'}
                        required={field.required}
                        value={customValues[field.id] ?? ''}
                        onChange={(e) =>
                          setCustomValues((prev) => ({ ...prev, [field.id]: e.target.value }))
                        }
                        className="w-full min-h-[44px] bg-white border border-slate-300 rounded-xl px-3.5 py-2.5 text-sm text-slate-900 focus:outline-none focus:border-[#00B5AD] focus:ring-2 focus:ring-[#00B5AD]/20"
                      />
                    )}
                  </div>
                ))}
              </div>

              {errorMsg && (
                <div
                  role="alert"
                  className="p-4 rounded-2xl bg-rose-50 border border-rose-200 text-sm text-rose-800 font-medium"
                >
                  {errorMsg}
                </div>
              )}

              <div className="pt-4 border-t border-slate-100 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-4">
                <div className="flex flex-col sm:flex-row sm:items-center gap-3">
                  <button
                    type="submit"
                    disabled={submitting || activeClinic?.isClosed || isClinicDayFull}
                    className="min-h-[48px] px-8 py-3 text-sm sm:text-base font-bold text-white bg-gradient-to-l from-[#00B8B0] to-[#0097A7] hover:from-[#00A39C] hover:to-[#008291] disabled:from-slate-300 disabled:to-slate-300 disabled:cursor-not-allowed rounded-2xl shadow-sm transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00B5AD] focus-visible:ring-offset-2"
                  >
                    {submitting ? 'جاري تسجيل الحجز...' : 'تأكيد وحفظ الحجز'}
                  </button>

                  {!isIsolatedPortal && currentActor && (
                    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#007B75]">
                      <UserCheck className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      <span>سيتم تسجيل الحجز باسم: {currentActor.name}</span>
                    </span>
                  )}
                </div>

                {!isIsolatedPortal && activeClinic && !activeClinic.isClosed && (
                  <button
                    type="button"
                    onClick={() => setShowClinicLinkModal(true)}
                    className="min-h-[44px] px-5 py-2.5 text-xs sm:text-sm font-bold text-[#008C86] bg-[#E6F8F7] hover:bg-[#D2F3F1] border border-[#00B5AD]/25 rounded-2xl transition-colors inline-flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <QrCode className="w-4 h-4" aria-hidden="true" />
                    <span>إنشاء باركود ورابط حجز {activeClinic.name}</span>
                  </button>
                )}
              </div>
            </div>
          </form>
        )}
      </div>

      {showClinicLinkModal && activeClinic && (
        <ClinicLinkModal
          clinic={activeClinic}
          visitType={visitType}
          onClose={() => setShowClinicLinkModal(false)}
        />
      )}
    </section>
  );
}
