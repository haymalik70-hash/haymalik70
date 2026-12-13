import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  CalendarPlus,
  Check,
  HeartPulse,
  MessageSquareText,
  PhoneOff,
  Search,
  X,
} from 'lucide-react';
import { DEFAULT_CENTER_LOGO } from '../data/clinics.ts';
import { createBookingInFirestore } from '../services/clinicFirestore.ts';
import type { AppSettings, Booking, Clinic, CreateBookingPayload } from '../types.ts';
import { formatIsoDateArabic, getUpcomingDays } from '../utils/dates.ts';
import { delayMs, parseJsonResponseSafe } from '../utils/safeFetch.ts';
import { BookingBarcodeTicket } from './BookingBarcodeTicket.tsx';
import { BookingStudio } from './BookingStudio.tsx';
import { ComplaintInquirySection } from './ComplaintInquirySection.tsx';
import { LiveClockDate } from './LiveClockDate.tsx';
import { OfflineIndicator } from './PWAInstallBanner.tsx';
import { PhoneCancelSection } from './PhoneCancelSection.tsx';
import { PhoneLookupSection } from './PhoneLookupSection.tsx';

interface PublicBookingPortalProps {
  clinics: Clinic[];
  settings: AppSettings;
  initialClinicId: string;
  initialVisitType: string;
  initialRefCode: string | null;
  onBookingCreated: () => void;
}

export function PublicBookingPortal({
  clinics: initialClinics,
  settings: initialSettings,
  initialClinicId,
  initialVisitType,
  initialRefCode,
  onBookingCreated,
}: PublicBookingPortalProps) {
  const [clinics, setClinics] = useState<Clinic[]>(initialClinics);
  const [settings, setSettings] = useState<AppSettings>(initialSettings);

  const [hasEnteredBooking, setHasEnteredBooking] = useState(() => Boolean(initialRefCode));
  const [portalTab, setPortalTab] = useState<'book' | 'lookup' | 'cancel' | 'complaints'>('book');
  const [selectedClinicId, setSelectedClinicId] = useState(initialClinicId);
  const [visitType, setVisitType] = useState(initialVisitType);
  const [clinicSearchQuery, setClinicSearchQuery] = useState('');
  const [selectedDate, setSelectedDate] = useState(() => getUpcomingDays(1)[0]?.iso ?? '');
  const [availability, setAvailability] = useState<{
    bookedCount: number;
    dailyLimit: number;
    nextQueueNumber?: number;
  }>({
    bookedCount: 0,
    dailyLimit: 30,
  });

  const [lookupRef, setLookupRef] = useState<string | null>(initialRefCode);
  const [lookupBooking, setLookupBooking] = useState<Booking | null>(null);
  const [loadingLookup, setLoadingLookup] = useState(Boolean(initialRefCode));
  const [lookupError, setLookupError] = useState('');

  const selectedClinicIdRef = useRef(selectedClinicId);
  const selectedDateRef = useRef(selectedDate);
  const lastPortalSyncAtRef = useRef(0);

  const [logoLoadError, setLogoLoadError] = useState(false);

  useEffect(() => {
    setLogoLoadError(false);
  }, [settings.logoUrl]);

  const resolvedLogoSrc =
    !logoLoadError && settings.logoUrl ? settings.logoUrl : DEFAULT_CENTER_LOGO;

  useEffect(() => {
    selectedClinicIdRef.current = selectedClinicId;
  }, [selectedClinicId]);

  useEffect(() => {
    selectedDateRef.current = selectedDate;
  }, [selectedDate]);

  useEffect(() => {
    setClinics(initialClinics);
  }, [initialClinics]);

  useEffect(() => {
    setSettings((prev) =>
      JSON.stringify(prev) === JSON.stringify(initialSettings) ? prev : initialSettings
    );
  }, [initialSettings]);

  useEffect(() => {
    setSelectedClinicId(initialClinicId);
  }, [initialClinicId]);

  useEffect(() => {
    setVisitType(initialVisitType);
  }, [initialVisitType]);

  const fetchConfig = useCallback(async () => {
    try {
      const res = await fetch('/api/config', { cache: 'no-store' });
      const parsed = await parseJsonResponseSafe<{ clinics?: Clinic[]; settings?: AppSettings }>(res);
      if (!parsed.ok || !parsed.data) return;
      const data = parsed.data;
      if (data.clinics?.length) {
        setClinics(data.clinics);
        setSelectedClinicId((prev) => {
          if (data.clinics!.some((c) => c.id === prev && !c.isClosed)) return prev;
          return data.clinics!.find((c) => !c.isClosed)?.id ?? data.clinics![0]?.id ?? prev;
        });
      }
      if (data.settings) {
        const nextSettings = data.settings;
        setSettings((prev) =>
          JSON.stringify(prev) === JSON.stringify(nextSettings) ? prev : nextSettings
        );
      }
    } catch {
      // Keep current state if offline
    }
  }, []);

  const fetchAvailability = useCallback(async (clinicId: string, date: string) => {
    if (!clinicId || !date) return;
    try {
      const res = await fetch(
        `/api/availability?clinicId=${encodeURIComponent(clinicId)}&date=${encodeURIComponent(date)}`,
        { cache: 'no-store' }
      );
      const parsed = await parseJsonResponseSafe<{
        bookedCount: number;
        dailyLimit: number;
        nextQueueNumber?: number;
      }>(res);
      if (!parsed.ok || !parsed.data) return;
      setAvailability({
        bookedCount: parsed.data.bookedCount,
        dailyLimit: parsed.data.dailyLimit,
        nextQueueNumber: parsed.data.nextQueueNumber,
      });
    } catch {
      // Ignore transient availability fetch error
    }
  }, []);

  useEffect(() => {
    void fetchAvailability(selectedClinicId, selectedDate);
  }, [selectedClinicId, selectedDate, fetchAvailability]);

  useEffect(() => {
    if (typeof EventSource === 'undefined') return;
    const stream = new EventSource('/api/public/stream');

    stream.addEventListener('config:updated', (event) => {
      try {
        const parsed = JSON.parse((event as MessageEvent).data) as {
          clinics?: Clinic[];
          settings?: AppSettings;
        };
        if (parsed.clinics?.length) {
          setClinics(parsed.clinics);
        }
        if (parsed.settings) {
          const nextSettings = parsed.settings;
          setSettings((prev) =>
            JSON.stringify(prev) === JSON.stringify(nextSettings) ? prev : nextSettings
          );
        }
      } catch {
        void fetchConfig();
      }
    });

    stream.addEventListener('availability:changed', () => {
      void fetchAvailability(selectedClinicIdRef.current, selectedDateRef.current);
    });

    const handleSyncAvailability = () => {
      if (document.visibilityState !== 'visible') return;
      const now = Date.now();
      if (now - lastPortalSyncAtRef.current < 15_000) return;
      lastPortalSyncAtRef.current = now;
      void fetchConfig();
      void fetchAvailability(selectedClinicIdRef.current, selectedDateRef.current);
    };
    document.addEventListener('visibilitychange', handleSyncAvailability);
    window.addEventListener('focus', handleSyncAvailability);

    return () => {
      stream.close();
      document.removeEventListener('visibilitychange', handleSyncAvailability);
      window.removeEventListener('focus', handleSyncAvailability);
    };
  }, [fetchConfig, fetchAvailability]);

  useEffect(() => {
    if (!lookupRef) {
      setLookupBooking(null);
      setLoadingLookup(false);
      setLookupError('');
      return;
    }

    let active = true;
    setLoadingLookup(true);
    setLookupError('');
    fetch(`/api/bookings/lookup/${encodeURIComponent(lookupRef)}`, { cache: 'no-store' })
      .then(async (res) => {
        const parsed = await parseJsonResponseSafe<{ booking?: Booking; error?: string }>(
          res,
          'لم يتم العثور على الحجز المطلوب.'
        );
        if (!parsed.ok || !parsed.data?.booking) {
          throw new Error(parsed.errorMessage || 'لم يتم العثور على الحجز المطلوب.');
        }
        return parsed.data.booking;
      })
      .then((booking) => {
        if (active) setLookupBooking(booking);
      })
      .catch((err) => {
        if (active) {
          setLookupError(err instanceof Error ? err.message : 'تعذر تحميل التذكرة.');
        }
      })
      .finally(() => {
        if (active) setLoadingLookup(false);
      });

    return () => {
      active = false;
    };
  }, [lookupRef]);

  async function handleCreateBooking(payload: CreateBookingPayload): Promise<Booking> {
    const submitOnce = async () => {
      const res = await fetch('/api/bookings', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: JSON.stringify({ ...payload, bookingSource: 'public_portal' }),
      });
      return parseJsonResponseSafe<{ booking?: Booking; error?: string }>(res, 'تعذر حفظ الحجز.');
    };

    let result = await submitOnce();
    if (result.isRateLimited && !result.data?.error) {
      await delayMs(1000);
      result = await submitOnce();
    }

    if (result.isRateLimited && !result.data?.error) {
      const directBooking = await createBookingInFirestore(payload, {
        id: 'patient',
        name: 'حجز إلكتروني (المريض)',
        role: 'patient',
      });
      await fetchAvailability(payload.clinicId, payload.date);
      onBookingCreated();
      return directBooking;
    }

    if (!result.ok || !result.data?.booking) {
      throw new Error(result.errorMessage || 'تعذر حفظ الحجز.');
    }
    await fetchAvailability(payload.clinicId, payload.date);
    onBookingCreated();
    return result.data.booking;
  }

  /* Care App Splash Entry Screen matching the crisp white splash in the design reference */
  if (!lookupRef && !hasEnteredBooking) {
    return (
      <div className="min-h-screen relative overflow-hidden flex flex-col bg-white text-slate-900">
        {/* Top-Right Geometric Blue Curve */}
        <svg
          aria-hidden="true"
          viewBox="0 0 320 260"
          className="pointer-events-none absolute top-0 right-0 w-44 sm:w-64 text-[#0284C7]"
        >
          <path
            d="M120 0 C140 90, 220 140, 320 160 L320 0 Z"
            fill="currentColor"
            opacity="0.1"
          />
          <path
            d="M175 0 C190 70, 255 110, 320 125"
            fill="none"
            stroke="currentColor"
            strokeWidth="22"
            strokeLinecap="round"
          />
        </svg>

        {/* Bottom-Left Geometric Turquoise Curve */}
        <svg
          aria-hidden="true"
          viewBox="0 0 320 240"
          className="pointer-events-none absolute bottom-0 left-0 w-48 sm:w-64 text-[#00B5AD]"
        >
          <path
            d="M0 105 C95 105, 145 165, 165 240 L0 240 Z"
            fill="currentColor"
          />
        </svg>

        <div className="relative z-10 w-full px-4 sm:px-6 lg:px-8 pt-4 flex justify-end">
          <LiveClockDate variant="light" />
        </div>

        <main className="relative z-10 flex-1 flex items-center justify-center p-4 sm:p-6">
          <div className="w-full max-w-md bg-white/95 border border-slate-200/90 rounded-3xl shadow-xl px-6 py-8 sm:px-8 sm:py-10 text-center space-y-5">
            <div className="relative inline-flex items-center justify-center mx-auto">
              <img
                src={resolvedLogoSrc}
                loading="eager"
                decoding="sync"
                onError={() => {
                  if (!logoLoadError) setLogoLoadError(true);
                }}
                alt={`شعار ${settings.centerName}`}
                className="w-24 h-24 sm:w-28 sm:h-28 rounded-3xl object-contain bg-white border border-slate-200 p-1.5 shadow-sm"
              />
              <span
                aria-hidden="true"
                className="w-9 h-9 rounded-2xl bg-gradient-to-br from-[#00B8B0] to-[#0284C7] text-white flex items-center justify-center shadow-md absolute -bottom-2 -left-2"
              >
                <HeartPulse className="w-5 h-5" />
              </span>
            </div>

            <div className="space-y-2">
              <h1 className="font-display text-xl sm:text-2xl font-extrabold text-slate-900 leading-snug text-balance">
                {settings.centerName}
              </h1>

              <p className="text-sm sm:text-base font-bold text-[#009E97]">
                تتمنى لكم الشفاء العاجل
              </p>

              <p className="text-xs sm:text-sm font-medium text-slate-500 pt-0.5 leading-relaxed">
                مرحباً بكم في بوابة الحجز الإلكتروني — اختر العيادة والموعد المناسب بسهولة
              </p>
            </div>

            <div className="pt-2 space-y-3">
              <button
                type="button"
                onClick={() => setHasEnteredBooking(true)}
                className="w-full min-h-[48px] inline-flex items-center justify-center gap-2 px-6 py-3 text-sm sm:text-base font-bold text-white bg-gradient-to-l from-[#00B8B0] to-[#0097A7] hover:from-[#00A39C] hover:to-[#008291] rounded-2xl shadow-md shadow-[#00B8B0]/20 transition-all cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#00B5AD] focus-visible:ring-offset-2"
              >
                <span>الدخول إلى تسجيل الحجز</span>
                <ArrowLeft className="w-4 h-4" aria-hidden="true" />
              </button>

              <p className="text-xs text-slate-500 tabular-nums">
                للاستعلام السريع: <strong className="text-slate-700">{settings.hotline}</strong>
              </p>
            </div>
          </div>
        </main>

        <OfflineIndicator />
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#F6FAFA] text-slate-900 pb-20 md:pb-0">
      {/* Curved Care App Turquoise Header */}
      <header className="bg-gradient-to-l from-[#00B8B0] via-[#00ACA8] to-[#0097A7] text-white rounded-b-[28px] shadow-md">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 pt-3.5 pb-5 space-y-3.5">
          {/* 3-Zone Top Bar */}
          <div className="flex items-center justify-between gap-4 sm:gap-8">
            {/* Zone 1: Brand Mark */}
            <div className="flex items-center gap-2.5 min-w-0">
              <img
                src={resolvedLogoSrc}
                loading="eager"
                decoding="sync"
                onError={() => {
                  if (!logoLoadError) setLogoLoadError(true);
                }}
                alt={`شعار ${settings.centerName}`}
                className="w-10 h-10 rounded-xl object-contain bg-white p-0.5 shadow-xs shrink-0"
              />
              <span className="font-display text-base sm:text-lg font-extrabold tracking-tight text-white truncate whitespace-nowrap">
                {settings.centerName}
              </span>
            </div>

            {/* Zone 2: Clean Desktop Single-Line Links */}
            {!lookupRef && (
              <nav
                aria-label="بوابة حجز المرضى"
                className="hidden md:flex items-center gap-5 text-sm font-semibold"
              >
                {(
                  [
                    { id: 'book', label: 'حجز موعد' },
                    { id: 'lookup', label: 'الاستعلام' },
                    { id: 'cancel', label: 'إلغاء الكشف' },
                    { id: 'complaints', label: 'الشكاوى' },
                  ] as const
                ).map((item) => {
                  const active = portalTab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setPortalTab(item.id)}
                      className={`py-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer border-b-2 ${
                        active
                          ? 'text-white border-white font-bold'
                          : 'text-teal-50/85 border-transparent hover:text-white hover:border-white/50'
                      }`}
                    >
                      {item.label}
                    </button>
                  );
                })}
              </nav>
            )}

            {/* Zone 3: Compact Info / Action */}
            <div className="flex items-center gap-3 shrink-0">
              <div className="hidden sm:block">
                <LiveClockDate variant="dark" compact />
              </div>
              <span className="text-xs sm:text-sm font-semibold text-white/95 tabular-nums whitespace-nowrap">
                الاستعلامات: {settings.hotline}
              </span>
            </div>
          </div>

          {/* Search Bar Inside Turquoise Header (Care App Hub Pattern) */}
          {!lookupRef && portalTab === 'book' && (
            <div className="relative max-w-2xl mx-auto">
              <Search
                className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="search"
                value={clinicSearchQuery}
                onChange={(e) => setClinicSearchQuery(e.target.value)}
                placeholder="ابحث عن عيادة أو تخصص طبي..."
                aria-label="ابحث عن عيادة أو تخصص طبي"
                className="w-full min-h-[44px] bg-white text-slate-900 placeholder:text-slate-400 rounded-2xl pr-10 pl-10 py-2.5 text-sm shadow-sm focus:outline-none focus:ring-2 focus:ring-white/80"
              />
              {clinicSearchQuery && (
                <button
                  type="button"
                  onClick={() => setClinicSearchQuery('')}
                  aria-label="مسح البحث"
                  className="absolute left-2.5 top-1/2 -translate-y-1/2 p-1.5 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
                >
                  <X className="w-4 h-4" aria-hidden="true" />
                </button>
              )}
            </div>
          )}
        </div>
      </header>

      <main className="flex-1">
        {lookupRef ? (
          <section className="py-10 lg:py-14">
            <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 space-y-6">
              {loadingLookup ? (
                <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center text-sm text-slate-600">
                  جاري تحميل بيانات التذكرة...
                </div>
              ) : lookupError || !lookupBooking ? (
                <div className="bg-white border border-rose-200 rounded-2xl p-8 text-center space-y-4">
                  <p className="text-base font-semibold text-rose-800">
                    {lookupError || 'لم يتم العثور على الحجز المطلوب.'}
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setLookupRef(null);
                      window.history.replaceState({}, '', '/book');
                    }}
                    className="px-5 py-2.5 text-sm font-semibold text-white bg-[#00A8A8] hover:bg-[#008C86] rounded-xl cursor-pointer"
                  >
                    الانتقال لحجز موعد جديد
                  </button>
                </div>
              ) : (
                <div className="bg-white border border-slate-200 rounded-3xl p-6 sm:p-8 space-y-6 shadow-sm">
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                    <div className="space-y-3">
                      {lookupBooking.status === 'confirmed' && (
                        <div
                          className="w-14 h-14 rounded-2xl bg-[#E6F8F7] text-[#008C86] flex items-center justify-center"
                          aria-hidden="true"
                        >
                          <Check className="w-7 h-7 stroke-[2.5]" />
                        </div>
                      )}
                      <div className="space-y-1">
                        <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-slate-900">
                          {lookupBooking.status === 'confirmed'
                            ? 'تم تأكيد حجزك'
                            : 'تذكرة الموعد الطبي'}
                        </h1>
                        <p className="text-sm sm:text-base text-slate-600 font-medium tabular-nums">
                          {lookupBooking.status === 'confirmed'
                            ? `${formatIsoDateArabic(lookupBooking.date).split(' ')[0] ?? ''} ${lookupBooking.timeSlot
                                .trim()
                                .replace(/^0(\d:)/, '$1')
                                .replace(/\s*مساءً/g, ' م')
                                .replace(/\s*صباحاً/g, ' ص')
                                .replace(/\s*ظهراً/g, ' م')} · ${lookupBooking.visitType}`
                            : lookupBooking.status === 'completed'
                            ? 'مكتمل'
                            : 'ملغي'}
                        </p>
                        {lookupBooking.status === 'cancelled' && lookupBooking.cancelReason && (
                          <p className="text-xs text-rose-700">{lookupBooking.cancelReason}</p>
                        )}
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        setLookupRef(null);
                        window.history.replaceState({}, '', '/book');
                      }}
                      className="min-h-[44px] px-4 py-2 text-xs font-bold text-[#008C86] bg-[#E6F8F7] hover:bg-[#D2F3F1] rounded-xl whitespace-nowrap cursor-pointer shrink-0"
                    >
                      حجز موعد جديد
                    </button>
                  </div>

                  <div className="bg-[#F6FAFA] border border-slate-200/80 rounded-2xl p-5 sm:p-6">
                    <dl className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-sm">
                      <div>
                        <dt className="text-xs text-slate-500">اسم المريض</dt>
                        <dd className="font-semibold text-slate-900 mt-0.5">
                          {lookupBooking.patientName}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-xs text-slate-500">السن</dt>
                        <dd className="font-semibold text-slate-900 mt-0.5 tabular-nums">
                          {lookupBooking.patientAge} سنة
                        </dd>
                      </div>
                      <div>
                        <dt className="text-xs text-slate-500">رقم التليفون</dt>
                        <dd
                          className="font-mono font-semibold text-slate-900 mt-0.5 tabular-nums text-right"
                          dir="ltr"
                        >
                          {lookupBooking.patientPhone}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-xs text-slate-500">العيادة</dt>
                        <dd className="font-semibold text-slate-900 mt-0.5">
                          {lookupBooking.clinicName}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-xs text-slate-500">
                          {lookupBooking.clinicId === 'radiology' ? 'نوع الأشعة' : 'نوع الكشف'}
                        </dt>
                        <dd className="font-semibold text-slate-900 mt-0.5">
                          {lookupBooking.visitType}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-xs text-slate-500">الموعد</dt>
                        <dd className="font-semibold text-[#008C86] mt-0.5 tabular-nums">
                          {formatIsoDateArabic(lookupBooking.date)} · {lookupBooking.timeSlot}
                        </dd>
                      </div>
                    </dl>
                  </div>

                  <BookingBarcodeTicket
                    booking={lookupBooking}
                    centerName={settings.centerName}
                    logoUrl={settings.logoUrl}
                  />
                </div>
              )}
            </div>
          </section>
        ) : portalTab === 'lookup' ? (
          <PhoneLookupSection
            id="portal-phone-lookup"
            clinics={clinics}
            centerName={settings.centerName}
            logoUrl={settings.logoUrl}
            onBookingUpdated={(nextBooking) => {
              void fetchAvailability(nextBooking.clinicId, nextBooking.date);
              onBookingCreated();
            }}
          />
        ) : portalTab === 'cancel' ? (
          <PhoneCancelSection
            id="portal-phone-cancel"
            onBookingCancelled={() => {
              void fetchAvailability(selectedClinicId, selectedDate);
              onBookingCreated();
            }}
          />
        ) : portalTab === 'complaints' ? (
          <ComplaintInquirySection
            id="portal-complaints"
            clinics={clinics}
            hotline={settings.hotline}
            inquirySource="public_portal"
            onInquirySubmitted={onBookingCreated}
          />
        ) : (
          <BookingStudio
            clinics={clinics}
            settings={settings}
            bookings={[]}
            selectedClinicId={selectedClinicId}
            visitType={visitType}
            onChangeClinic={setSelectedClinicId}
            onChangeVisitType={setVisitType}
            onCreateBooking={handleCreateBooking}
            isIsolatedPortal
            availabilityOverride={availability}
            onDateChange={setSelectedDate}
            externalSearchQuery={clinicSearchQuery}
            onExternalSearchChange={setClinicSearchQuery}
          />
        )}
      </main>

      <footer className="bg-white border-t border-slate-200 py-5">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-wrap items-center justify-between gap-4 text-xs text-slate-500">
          <span>{settings.centerName} · بوابة حجز المواعيد الإلكترونية</span>
          <span className="tabular-nums">هاتف الاستعلامات: {settings.hotline}</span>
        </div>
      </footer>

      {/* Mobile Bottom Tab Bar matching Care App Thumb-Zone Pattern */}
      {!lookupRef && (
        <nav
          aria-label="التنقل السريع"
          className="md:hidden fixed bottom-0 left-0 right-0 z-40 h-16 bg-white/95 backdrop-blur-md border-t border-slate-200 grid grid-cols-4 items-center px-1"
        >
          {(
            [
              { id: 'book', label: 'الحجز', icon: CalendarPlus },
              { id: 'lookup', label: 'استعلام', icon: Search },
              { id: 'cancel', label: 'إلغاء كشف', icon: PhoneOff },
              { id: 'complaints', label: 'الشكاوى', icon: MessageSquareText },
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            const active = portalTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setPortalTab(item.id)}
                className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 rounded-xl transition-colors cursor-pointer ${
                  active ? 'text-[#00A8A8] font-bold' : 'text-slate-500 hover:text-slate-800'
                }`}
              >
                <Icon className="w-5 h-5" aria-hidden="true" />
                <span className="text-[11px] leading-tight whitespace-nowrap">{item.label}</span>
              </button>
            );
          })}
        </nav>
      )}

      <OfflineIndicator />
    </div>
  );
}
