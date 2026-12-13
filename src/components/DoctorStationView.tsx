import { useMemo, useState } from 'react';
import {
  ArrowLeftCircle,
  BellRing,
  CalendarDays,
  Check,
  CheckCircle2,
  ClipboardList,
  Clock,
  FilePlus2,
  FileText,
  Phone,
  Play,
  Stethoscope,
  UserCheck,
  X,
} from 'lucide-react';
import type {
  Booking,
  BookingStatus,
  CalledPatientEvent,
  Clinic,
  ReceptionVisitStage,
  WorkspaceRecord,
} from '../types.ts';
import { formatIsoDateArabic, getCairoTodayIso } from '../utils/dates.ts';
import { DoctorPrescriptionModal } from './DoctorPrescriptionModal.tsx';
import { LiveClockDate } from './LiveClockDate.tsx';
import { PatientReportModal } from './PatientReportModal.tsx';

interface DoctorStationViewProps {
  clinics: Clinic[];
  bookings: Booking[];
  centerName: string;
  hotline: string;
  logoUrl?: string;
  catalogMedications?: WorkspaceRecord[];
  latestCalledPatient: CalledPatientEvent | null;
  onCallPatient: (booking: Booking) => Promise<void>;
  onUpdateBooking: (
    id: string,
    updates: {
      status?: BookingStatus;
      receptionStage?: ReceptionVisitStage;
    }
  ) => Promise<void>;
}

const DOCTOR_CLINIC_STORAGE_KEY = 'clinic-doctor-station-clinic-id';

export function DoctorStationView({
  clinics,
  bookings,
  centerName,
  hotline,
  logoUrl,
  catalogMedications = [],
  latestCalledPatient,
  onCallPatient,
  onUpdateBooking,
}: DoctorStationViewProps) {
  const todayIso = useMemo(() => getCairoTodayIso(), []);
  const [selectedClinicId, setSelectedClinicId] = useState<string>(() => {
    try {
      const saved = window.localStorage.getItem(DOCTOR_CLINIC_STORAGE_KEY);
      if (saved && (saved === 'all' || clinics.some((c) => c.id === saved))) {
        return saved;
      }
    } catch {
      // Ignore storage errors
    }
    return 'all';
  });
  const [dateScope, setDateScope] = useState<'today' | 'upcoming'>('today');
  const [activeTab, setActiveTab] = useState<'queue' | 'completed'>('queue');
  const [selectedPatientId, setSelectedPatientId] = useState<string | null>(null);
  const [callingId, setCallingId] = useState<string | null>(null);
  const [advancingId, setAdvancingId] = useState<string | null>(null);
  const [actionError, setActionError] = useState('');
  const [actionNotice, setActionNotice] = useState('');

  // Complete examination modal
  const [completingBooking, setCompletingBooking] = useState<Booking | null>(null);
  const [modalError, setModalError] = useState('');
  const [savingCompletion, setSavingCompletion] = useState(false);

  // Patient report & prescription modals
  const [reportBooking, setReportBooking] = useState<Booking | null>(null);
  const [prescriptionBooking, setPrescriptionBooking] = useState<Booking | null>(null);

  function handleClinicChange(clinicId: string) {
    setSelectedClinicId(clinicId);
    try {
      window.localStorage.setItem(DOCTOR_CLINIC_STORAGE_KEY, clinicId);
    } catch {
      // Ignore storage errors
    }
  }

  const clinicScopedBookings = useMemo(() => {
    if (selectedClinicId === 'all') return bookings;
    return bookings.filter((b) => b.clinicId === selectedClinicId);
  }, [bookings, selectedClinicId]);

  const waitingQueue = useMemo(() => {
    return clinicScopedBookings
      .filter((b) => {
        if (b.status !== 'confirmed') return false;
        if (dateScope === 'today') return b.date === todayIso;
        return b.date >= todayIso;
      })
      .sort((a, b) => {
        if (a.date !== b.date) return a.date.localeCompare(b.date);
        const qa = typeof a.queueNumber === 'number' ? a.queueNumber : 9999;
        const qb = typeof b.queueNumber === 'number' ? b.queueNumber : 9999;
        if (qa !== qb) return qa - qb;
        return a.createdAt.localeCompare(b.createdAt);
      });
  }, [clinicScopedBookings, dateScope, todayIso]);

  const completedToday = useMemo(() => {
    return clinicScopedBookings
      .filter((b) => b.status === 'completed' && b.date === todayIso)
      .sort((a, b) => (b.completedAt ?? b.createdAt).localeCompare(a.completedAt ?? a.createdAt));
  }, [clinicScopedBookings, todayIso]);

  const activePatient = useMemo(() => {
    if (waitingQueue.length === 0) return null;
    if (selectedPatientId) {
      const found = waitingQueue.find((b) => b.id === selectedPatientId);
      if (found) return found;
    }
    return waitingQueue[0];
  }, [waitingQueue, selectedPatientId]);

  const followingPatient = useMemo(() => {
    if (!activePatient) return null;
    return waitingQueue.find((b) => b.id !== activePatient.id) ?? null;
  }, [waitingQueue, activePatient]);

  async function handleCall(booking: Booking) {
    setActionError('');
    setActionNotice('');
    setCallingId(booking.id);
    try {
      await onCallPatient(booking);
      setActionNotice(
        `تم إرسال نداء المريض «${booking.patientName}» (${booking.clinicName}) إلى شاشة الاستقبال الرئيسي.`
      );
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'تعذر إرسال نداء المريض.');
    } finally {
      setCallingId(null);
    }
  }

  async function handleCompleteAndCallNext(current: Booking) {
    setActionError('');
    setActionNotice('');
    setAdvancingId(current.id);
    try {
      await onUpdateBooking(current.id, {
        status: 'completed',
        receptionStage: 'completed',
      });
      if (followingPatient) {
        setSelectedPatientId(followingPatient.id);
        await onCallPatient(followingPatient);
        setActionNotice(
          `تم اعتماد وإنهاء كشف «${current.patientName}» ونداء المريض التالي «${followingPatient.patientName}» تلقائياً.`
        );
      } else {
        setSelectedPatientId(null);
        setActionNotice(
          `تم اعتماد وإنهاء كشف «${current.patientName}» وترحيله إلى الحسابات وتقارير المرضى.`
        );
      }
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'تعذر إنهاء الكشف والانتقال للتالي.');
    } finally {
      setAdvancingId(null);
    }
  }

  function openCompleteModal(booking: Booking) {
    setCompletingBooking(booking);
    setModalError('');
  }

  async function handleConfirmCompletion(e: React.FormEvent) {
    e.preventDefault();
    if (!completingBooking) return;
    setModalError('');
    setSavingCompletion(true);
    try {
      await onUpdateBooking(completingBooking.id, {
        status: 'completed',
        receptionStage: 'completed',
      });
      setCompletingBooking(null);
      setSelectedPatientId(null);
      setActionNotice(
        `تم إتمام كشف «${completingBooking.patientName}» وترحيله تلقائياً إلى الحسابات وتقارير المرضى.`
      );
    } catch (err) {
      setModalError(err instanceof Error ? err.message : 'تعذر حفظ إتمام الكشف.');
    } finally {
      setSavingCompletion(false);
    }
  }

  return (
    <section aria-labelledby="doctor-station-heading" className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-5">
      {/* Mint-Sage Hero Header */}
      <div className="bg-[#E9F3F0] border border-[#D0E4DD] rounded-2xl p-5 sm:p-6 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-start gap-3.5">
          <div className="w-11 h-11 rounded-xl bg-white text-[#155E53] border border-[#C6DDD5] flex items-center justify-center shrink-0 shadow-2xs">
            <Stethoscope className="w-5 h-5" aria-hidden="true" />
          </div>
          <div>
            <h1 id="doctor-station-heading" className="font-display text-xl sm:text-2xl font-extrabold text-[#12433C]">
              الكشف والفحص — غرفة الطبيب
            </h1>
            <p className="text-xs sm:text-sm text-[#4A6B63] mt-0.5">
              إدارة جلسة الكشف، كتابة الروشتة العلاجية، ونداء المريض التالي بضغطة واحدة
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <LiveClockDate variant="light" />
        </div>
      </div>

      {/* Clinic Scope & Queue Filters */}
      <div className="bg-white border border-[#D9E5E1] rounded-2xl p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2">
            <label htmlFor="doctor-clinic-select" className="text-xs font-bold text-[#355A52] whitespace-nowrap">
              العيادة:
            </label>
            <select
              id="doctor-clinic-select"
              value={selectedClinicId}
              onChange={(e) => handleClinicChange(e.target.value)}
              className="bg-[#F8FBFA] border border-[#C6DDD5] rounded-xl px-3 py-2 text-xs sm:text-sm font-bold text-[#12433C] focus:outline-none focus:border-[#155E53]"
            >
              <option value="all">جميع العيادات ({clinics.length})</option>
              {clinics.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          <div role="tablist" aria-label="نطاق المواعيد" className="inline-flex items-center gap-1 p-1 bg-[#F4F7F6] rounded-xl border border-[#E5EEEC]">
            <button
              type="button"
              role="tab"
              aria-selected={dateScope === 'today'}
              onClick={() => setDateScope('today')}
              className={`px-3 py-1.5 text-xs font-bold rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                dateScope === 'today' ? 'bg-white text-[#12433C] shadow-2xs' : 'text-[#4A6B63] hover:text-[#12433C]'
              }`}
            >
              مرضى اليوم
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={dateScope === 'upcoming'}
              onClick={() => setDateScope('upcoming')}
              className={`px-3 py-1.5 text-xs font-bold rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                dateScope === 'upcoming' ? 'bg-white text-[#12433C] shadow-2xs' : 'text-[#4A6B63] hover:text-[#12433C]'
              }`}
            >
              كل المواعيد القادمة
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 text-xs sm:text-sm tabular-nums">
          <button
            type="button"
            onClick={() => setActiveTab('queue')}
            className={`px-4 py-2 rounded-xl font-bold transition-colors cursor-pointer whitespace-nowrap ${
              activeTab === 'queue'
                ? 'bg-[#155E53] text-white shadow-2xs'
                : 'bg-[#F4F7F6] text-[#355A52] hover:bg-[#E9F3F0]'
            }`}
          >
            قائمة الانتظار ({waitingQueue.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('completed')}
            className={`px-4 py-2 rounded-xl font-bold transition-colors cursor-pointer whitespace-nowrap ${
              activeTab === 'completed'
                ? 'bg-[#155E53] text-white shadow-2xs'
                : 'bg-[#F4F7F6] text-[#355A52] hover:bg-[#E9F3F0]'
            }`}
          >
            تم الكشف اليوم ({completedToday.length})
          </button>
        </div>
      </div>

      {actionError && (
        <div role="alert" className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-xs sm:text-sm text-rose-800 font-medium">
          {actionError}
        </div>
      )}

      {actionNotice && (
        <div role="status" className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs sm:text-sm text-emerald-900 font-medium flex items-center justify-between gap-2">
          <span>{actionNotice}</span>
          <button
            type="button"
            onClick={() => setActionNotice('')}
            className="text-emerald-700 hover:text-emerald-950 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {latestCalledPatient && (
        <div className="bg-[#12433C] text-white rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3 border border-[#1E6257]">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-[#19594F] flex items-center justify-center shrink-0">
              <BellRing className="w-4 h-4 text-[#E3C167]" aria-hidden="true" />
            </div>
            <div className="text-xs sm:text-sm">
              <span className="text-emerald-100/80">آخر نداء مُرسل للاستقبال: </span>
              <strong className="text-white">{latestCalledPatient.patientName}</strong>
              <span className="text-emerald-200/70 mx-2">·</span>
              <span className="text-[#E3C167] font-bold">{latestCalledPatient.clinicName}</span>
              {typeof latestCalledPatient.queueNumber === 'number' && (
                <span className="text-emerald-100/85 mr-2 tabular-nums">
                  (دور #{latestCalledPatient.queueNumber})
                </span>
              )}
            </div>
          </div>
          <span className="text-xs text-emerald-100/80 font-mono tabular-nums">
            {latestCalledPatient.referenceCode}
          </span>
        </div>
      )}

      {activeTab === 'queue' ? (
        waitingQueue.length === 0 ? (
          <div className="bg-white border border-[#D9E5E1] rounded-2xl p-12 text-center space-y-2">
            <p className="text-base font-bold text-[#12433C]">
              لا يوجد مرضى في قائمة الانتظار حالياً
            </p>
            <p className="text-xs sm:text-sm text-[#4A6B63]">
              أي حجز جديد تسجله الإدارة أو المريض سيظهر هنا فوراً دون الحاجة لإعادة تحميل الصفحة.
            </p>
          </div>
        ) : (
          <div className="space-y-5">
            {/* Active Examination Session Spotlight Card */}
            {activePatient && (
              <div className="bg-white border border-[#D9E5E1] rounded-2xl p-5 sm:p-6 space-y-5 shadow-2xs">
                {/* Session Header */}
                <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-[#E5EEEC]">
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#E9F3F0] border border-[#C6DDD5] text-[#155E53] text-xs font-bold">
                        <UserCheck className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>جلسة الكشف</span>
                        {typeof activePatient.queueNumber === 'number' && (
                          <span className="font-mono tabular-nums mr-1">#{activePatient.queueNumber}</span>
                        )}
                      </span>
                      <span className="text-xs font-mono text-[#5A7A72] tabular-nums">
                        {activePatient.referenceCode}
                      </span>
                      {(activePatient.paidAmount ?? 0) > 0 ? (
                        <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-emerald-50 border border-emerald-200 text-emerald-800 text-[11px] font-bold">
                          مؤكد الدفع بالحسابات
                        </span>
                      ) : (
                        <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-amber-50 border border-amber-200 text-amber-800 text-[11px] font-bold">
                          بانتظار الدفع بالحسابات
                        </span>
                      )}
                    </div>

                    <h2 className="font-display text-2xl font-extrabold text-[#12433C]">
                      {activePatient.patientName}
                    </h2>

                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs sm:text-sm text-[#4A6B63]">
                      <span className="font-bold text-[#155E53]">{activePatient.clinicName}</span>
                      <span>· {activePatient.visitType}</span>
                      <span>· {activePatient.patientAge} سنة</span>
                      {activePatient.patientGender && <span>· {activePatient.patientGender}</span>}
                      <span className="font-mono tabular-nums">· {activePatient.timeSlot}</span>
                      <span dir="ltr" className="font-mono tabular-nums">{activePatient.patientPhone}</span>
                    </div>
                  </div>

                  {/* Session Main Controls matching Screenshot 18 */}
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      disabled={callingId === activePatient.id}
                      onClick={() => void handleCall(activePatient)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs sm:text-sm font-bold text-[#155E53] bg-[#E9F3F0] hover:bg-[#D8EAE4] border border-[#C6DDD5] rounded-xl transition-colors cursor-pointer disabled:opacity-60 whitespace-nowrap"
                    >
                      <Play className="w-4 h-4" aria-hidden="true" />
                      <span>{callingId === activePatient.id ? 'جاري النداء...' : 'بدء الجلسة / نداء'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => openCompleteModal(activePatient)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs sm:text-sm font-bold text-[#12433C] bg-white hover:bg-[#F4F7F6] border border-[#C6DDD5] rounded-xl transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <CheckCircle2 className="w-4 h-4 text-[#155E53]" aria-hidden="true" />
                      <span>اعتماد وإنهاء</span>
                    </button>

                    <button
                      type="button"
                      disabled={advancingId === activePatient.id}
                      onClick={() => void handleCompleteAndCallNext(activePatient)}
                      className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs sm:text-sm font-bold text-white bg-[#155E53] hover:bg-[#12433C] rounded-xl transition-colors cursor-pointer disabled:opacity-60 whitespace-nowrap shadow-xs"
                    >
                      <ArrowLeftCircle className="w-4 h-4" aria-hidden="true" />
                      <span>
                        {advancingId === activePatient.id
                          ? 'جاري التنفيذ...'
                          : followingPatient
                          ? 'إنهاء ونداء التالي'
                          : 'اعتماد وإنهاء الآن'}
                      </span>
                    </button>
                  </div>
                </div>

                {/* Patient Clinical Snapshot Row */}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                  <div className="p-3.5 rounded-xl bg-[#F8FBFA] border border-[#E5EEEC]">
                    <p className="font-bold text-[#355A52] mb-1">التاريخ المرضي</p>
                    <p className="text-[#12433C] leading-relaxed">
                      {activePatient.medicalHistory || 'لا توجد أمراض مزمنة أو حساسية مسجلة'}
                    </p>
                  </div>
                  <div className="p-3.5 rounded-xl bg-[#F8FBFA] border border-[#E5EEEC]">
                    <p className="font-bold text-[#355A52] mb-1">ملاحظات الحجز</p>
                    <p className="text-[#12433C] leading-relaxed">
                      {activePatient.notes || 'لا توجد ملاحظات إضافية مسجلة'}
                    </p>
                  </div>
                  <div className="p-3.5 rounded-xl bg-[#F8FBFA] border border-[#E5EEEC]">
                    <p className="font-bold text-[#355A52] mb-1">الموعد التالي بالدور</p>
                    <p className="text-[#12433C] font-semibold leading-relaxed">
                      {followingPatient
                        ? `${followingPatient.patientName} (${followingPatient.clinicName})`
                        : 'آخر مريض في قائمة الانتظار الحالية'}
                    </p>
                  </div>
                </div>

                {/* Signature Gold-Framed Clinical Action Dock */}
                <div className="border-2 border-[#C8A44D]/75 rounded-2xl p-3 bg-[#FCFDFC]">
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                    <button
                      type="button"
                      onClick={() => setPrescriptionBooking(activePatient)}
                      className="flex flex-col items-center justify-center gap-1.5 p-3 rounded-xl bg-[#F4F7F6] hover:bg-[#E9F3F0] border border-[#D9E5E1] transition-colors cursor-pointer text-center"
                    >
                      <FilePlus2 className="w-5 h-5 text-[#155E53]" aria-hidden="true" />
                      <span className="text-xs font-bold text-[#12433C]">كتابة روشتة</span>
                      <span className="text-[11px] text-[#5A7A72]">طباعة وتجهيز العلاج</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setReportBooking(activePatient)}
                      className="flex flex-col items-center justify-center gap-1.5 p-3 rounded-xl bg-[#F4F7F6] hover:bg-[#E9F3F0] border border-[#D9E5E1] transition-colors cursor-pointer text-center"
                    >
                      <FileText className="w-5 h-5 text-[#155E53]" aria-hidden="true" />
                      <span className="text-xs font-bold text-[#12433C]">ملف وتقرير المريض</span>
                      <span className="text-[11px] text-[#5A7A72]">السجل الطبي والزيارات</span>
                    </button>

                    <button
                      type="button"
                      disabled={callingId === activePatient.id}
                      onClick={() => void handleCall(activePatient)}
                      className="flex flex-col items-center justify-center gap-1.5 p-3 rounded-xl bg-[#F4F7F6] hover:bg-[#E9F3F0] border border-[#D9E5E1] transition-colors cursor-pointer text-center disabled:opacity-60"
                    >
                      <BellRing className="w-5 h-5 text-[#155E53]" aria-hidden="true" />
                      <span className="text-xs font-bold text-[#12433C]">نداء شاشة الاستقبال</span>
                      <span className="text-[11px] text-[#5A7A72]">إشعار المريض بالدخول</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => openCompleteModal(activePatient)}
                      className="flex flex-col items-center justify-center gap-1.5 p-3 rounded-xl bg-[#E9F3F0] hover:bg-[#D8EAE4] border border-[#BBD6CD] transition-colors cursor-pointer text-center"
                    >
                      <CheckCircle2 className="w-5 h-5 text-[#155E53]" aria-hidden="true" />
                      <span className="text-xs font-bold text-[#12433C]">إتمام الكشف</span>
                      <span className="text-[11px] text-[#355A52]">الترحيل للحسابات والتقارير</span>
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* Full Waiting Queue List */}
            <div className="bg-white border border-[#D9E5E1] rounded-2xl overflow-hidden">
              <div className="px-4 py-3.5 border-b border-[#E5EEEC] bg-[#F8FBFA] flex items-center justify-between">
                <h3 className="text-sm font-bold text-[#12433C] flex items-center gap-2">
                  <ClipboardList className="w-4 h-4 text-[#155E53]" aria-hidden="true" />
                  <span>ترتيب الحضور والانتظار</span>
                </h3>
                <span className="text-xs font-semibold text-[#4A6B63] tabular-nums">{waitingQueue.length} مريض</span>
              </div>
              <div className="divide-y divide-[#EDF3F1]">
                {waitingQueue.map((b) => {
                  const isActive = activePatient?.id === b.id;
                  return (
                    <div
                      key={b.id}
                      className={`p-4 flex flex-wrap items-center justify-between gap-4 transition-colors ${
                        isActive ? 'bg-[#E9F3F0]/45' : 'hover:bg-[#F8FBFA]'
                      }`}
                    >
                      <div className="space-y-1 min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2 text-sm">
                          <span className="font-mono font-bold text-[#155E53] tabular-nums">
                            {typeof b.queueNumber === 'number' ? `#${b.queueNumber}` : b.referenceCode}
                          </span>
                          <span className="font-bold text-[#12433C]">{b.patientName}</span>
                          {isActive && (
                            <span className="text-[10px] font-bold bg-[#155E53] text-white px-2 py-0.5 rounded-md">
                              قيد العرض بجلسة الكشف
                            </span>
                          )}
                          <span className="text-xs text-[#5A7A72]">
                            · {b.patientAge} سنة{b.patientGender ? ` · ${b.patientGender}` : ''}
                          </span>
                        </div>

                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#4A6B63]">
                          <span className="font-semibold text-[#12433C]">{b.clinicName}</span>
                          <span>· {b.visitType}</span>
                          <span className="inline-flex items-center gap-1 tabular-nums">
                            <CalendarDays className="w-3.5 h-3.5 text-[#5A7A72]" aria-hidden="true" />
                            <span>{formatIsoDateArabic(b.date)}</span>
                          </span>
                          <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                            <Clock className="w-3.5 h-3.5 text-[#5A7A72]" aria-hidden="true" />
                            <span>{b.timeSlot}</span>
                          </span>
                          <span className="inline-flex items-center gap-1 font-mono tabular-nums" dir="ltr">
                            <Phone className="w-3 h-3 text-[#5A7A72]" aria-hidden="true" />
                            <span>{b.patientPhone}</span>
                          </span>
                        </div>

                        {b.medicalHistory && (
                          <p className="text-xs text-[#155E53]">
                            التاريخ المرضي: {b.medicalHistory}
                          </p>
                        )}
                        {b.notes && <p className="text-xs text-[#5A7A72]">ملاحظات: {b.notes}</p>}
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        {!isActive && (
                          <button
                            type="button"
                            onClick={() => setSelectedPatientId(b.id)}
                            className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-bold text-[#12433C] bg-[#F4F7F6] hover:bg-[#E9F3F0] border border-[#D0E4DD] rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                          >
                            <span>فتح في الجلسة</span>
                          </button>
                        )}

                        <button
                          type="button"
                          disabled={callingId === b.id}
                          onClick={() => void handleCall(b)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-[#155E53] bg-[#E9F3F0] hover:bg-[#D8EAE4] border border-[#C6DDD5] rounded-lg transition-colors cursor-pointer disabled:opacity-60 whitespace-nowrap"
                        >
                          <BellRing className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>{callingId === b.id ? 'جاري النداء...' : 'نداء'}</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => setPrescriptionBooking(b)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-[#12433C] bg-white hover:bg-[#F4F7F6] border border-[#D0E4DD] rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                        >
                          <FilePlus2 className="w-3.5 h-3.5 text-[#155E53]" aria-hidden="true" />
                          <span>روشتة علاجية</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => openCompleteModal(b)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-bold text-white bg-[#155E53] hover:bg-[#12433C] rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                        >
                          <Check className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>إتمام الكشف</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )
      ) : completedToday.length === 0 ? (
        <div className="bg-white border border-[#D9E5E1] rounded-2xl p-10 text-center text-sm text-[#4A6B63]">
          لم يتم إتمام أي كشف اليوم حتى الآن.
        </div>
      ) : (
        <div className="bg-white border border-[#D9E5E1] rounded-2xl divide-y divide-[#EDF3F1] overflow-hidden">
          {completedToday.map((b) => (
            <div key={b.id} className="p-4 flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-1">
                <p className="text-sm font-bold text-[#12433C]">
                  {b.patientName}{' '}
                  <span className="text-xs font-normal text-[#4A6B63]">
                    · {b.clinicName} · {b.visitType}
                  </span>
                </p>
                <div className="flex flex-wrap items-center gap-2 text-xs text-[#4A6B63] tabular-nums">
                  <span>
                    كود: <span className="font-mono">{b.referenceCode}</span>
                  </span>
                  {(b.paidAmount ?? 0) > 0 ? (
                    <span className="inline-flex items-center px-2 py-0.5 rounded-md border bg-emerald-50 text-emerald-800 border-emerald-200 text-[11px] font-bold">
                      تم تأكيد الدفع من خلال الحسابات
                    </span>
                  ) : (
                    <span className="inline-flex items-center px-2 py-0.5 rounded-md border bg-amber-50 text-amber-800 border-amber-200 text-[11px] font-bold">
                      بانتظار تأكيد الدفع من الحسابات
                    </span>
                  )}
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setPrescriptionBooking(b)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#155E53] bg-[#E9F3F0] hover:bg-[#D8EAE4] border border-[#C6DDD5] rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                >
                  <FilePlus2 className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>روشتة علاجية</span>
                </button>
                <button
                  type="button"
                  onClick={() => setReportBooking(b)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#12433C] bg-[#F4F7F6] hover:bg-[#E9F3F0] rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                >
                  <FileText className="w-3.5 h-3.5 text-[#155E53]" aria-hidden="true" />
                  <span>عرض التقرير</span>
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Complete Examination Modal */}
      {completingBooking && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="doc-complete-title"
          className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4"
        >
          <form
            onSubmit={handleConfirmCompletion}
            className="bg-white border border-[#D9E5E1] rounded-2xl max-w-md w-full p-6 space-y-4 shadow-2xl"
          >
            <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-200">
              <div>
                <h3 id="doc-complete-title" className="font-display text-base font-bold text-[#12433C]">
                  إتمام الكشف الطبي
                </h3>
                <p className="text-xs text-[#4A6B63] mt-0.5">
                  {completingBooking.patientName} · {completingBooking.clinicName}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setCompletingBooking(null)}
                aria-label="إغلاق"
                className="p-1 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {modalError && (
              <div role="alert" className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800">
                {modalError}
              </div>
            )}

            <div className="p-3.5 rounded-xl bg-[#E9F3F0] border border-[#C6DDD5] text-xs text-[#12433C] leading-relaxed space-y-1">
              <p className="font-bold">تأكيد إنهاء الكشف الطبي</p>
              <p>
                بعد تأكيد إتمام الكشف يظهر المريض في قائمة الكشوفات المكتملة وفي شاشة الحسابات،
                حيث يتم السداد وتأكيد الدفع حصرياً عبر شاشة <strong>الحسابات والخزنة</strong>.
              </p>
            </div>

            <div className="pt-2 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setCompletingBooking(null)}
                className="px-4 py-2 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="submit"
                disabled={savingCompletion}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs sm:text-sm font-bold text-white bg-[#155E53] hover:bg-[#12433C] disabled:bg-slate-300 rounded-xl transition-colors cursor-pointer"
              >
                <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                <span>{savingCompletion ? 'جاري الحفظ...' : 'تأكيد إتمام الكشف'}</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {reportBooking && (
        <PatientReportModal
          patientName={reportBooking.patientName}
          patientPhone={reportBooking.patientPhone}
          bookings={bookings.filter((b) => b.patientPhone === reportBooking.patientPhone)}
          centerName={centerName}
          hotline={hotline}
          onClose={() => setReportBooking(null)}
        />
      )}

      {prescriptionBooking && (
        <DoctorPrescriptionModal
          booking={prescriptionBooking}
          clinic={clinics.find((c) => c.id === prescriptionBooking.clinicId)}
          centerName={centerName}
          hotline={hotline}
          logoUrl={logoUrl}
          catalogMedications={catalogMedications}
          onClose={() => setPrescriptionBooking(null)}
        />
      )}
    </section>
  );
}
