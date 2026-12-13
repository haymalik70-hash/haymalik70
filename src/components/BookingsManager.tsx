import { useEffect, useMemo, useState } from 'react';
import {
  CalendarClock,
  CalendarDays,
  Check,
  CheckCircle2,
  Download,
  FileText,
  Phone,
  QrCode,
  Search,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import type {
  AppSettings,
  AuthActor,
  Booking,
  BookingStatus,
  Clinic,
  ReceptionVisitStage,
} from '../types.ts';
import {
  formatIsoDateArabic,
  formatWorkingDaysArabic,
  getCairoTodayIso,
  getUpcomingDays,
  isClinicWorkingOnDay,
} from '../utils/dates.ts';
import { BookingBarcodeTicket } from './BookingBarcodeTicket.tsx';
import { PatientReportModal } from './PatientReportModal.tsx';

interface BookingsManagerProps {
  clinics: Clinic[];
  settings: AppSettings;
  bookings: Booking[];
  currentActor?: AuthActor | null;
  initialViewMode?: 'list' | 'reports';
  loading: boolean;
  error: string;
  onRetry: () => void;
  onUpdateBooking: (
    id: string,
    updates: {
      status?: BookingStatus;
      receptionStage?: ReceptionVisitStage;
      date?: string;
      timeSlot?: string;
    }
  ) => Promise<void>;
  onDeleteBooking: (id: string) => Promise<void>;
  onAddNewClick: () => void;
  ticketBooking: Booking | null;
  onOpenTicket: (booking: Booking) => void;
  onCloseTicket: () => void;
}

interface PatientGroup {
  key: string;
  patientName: string;
  patientPhone: string;
  patientAge: number;
  patientGender?: 'ذكر' | 'أنثى';
  nationalId?: string;
  address?: string;
  medicalHistory?: string;
  bookings: Booking[];
  completedCount: number;
  lastVisitDate: string;
}

interface ClinicTotalSummary {
  clinicId: string;
  clinicName: string;
  code: string;
  totalCount: number;
  confirmedCount: number;
  completedCount: number;
  cancelledCount: number;
}

const STATUS_TABS: { id: 'all' | 'confirmed' | 'cancelled'; label: string }[] = [
  { id: 'all', label: 'الكل' },
  { id: 'confirmed', label: 'مؤكد' },
  { id: 'cancelled', label: 'ملغي' },
];

function getPatientKey(booking: Pick<Booking, 'patientPhone' | 'patientName'>): string {
  const digits = booking.patientPhone.replace(/[^\d]/g, '');
  if (digits.length >= 8) {
    return digits.slice(-10);
  }
  return booking.patientName.trim().toLowerCase();
}

function formatPaidEgp(amount: number): string {
  return `${amount.toLocaleString('en-US', { maximumFractionDigits: 2 })} ج.م`;
}

export function BookingsManager({
  clinics,
  settings,
  bookings,
  currentActor: _currentActor,
  initialViewMode = 'list',
  loading,
  error,
  onRetry,
  onUpdateBooking,
  onDeleteBooking,
  onAddNewClick,
  ticketBooking,
  onOpenTicket,
  onCloseTicket,
}: BookingsManagerProps) {
  const [viewMode, setViewMode] = useState<'list' | 'reports'>(initialViewMode);

  useEffect(() => {
    setViewMode(initialViewMode);
  }, [initialViewMode]);

  const [reportCategory, setReportCategory] = useState<'all' | 'appointments' | 'patients'>('all');
  const [reportFromDate, setReportFromDate] = useState('');
  const [reportToDate, setReportToDate] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'confirmed' | 'cancelled'>('all');
  const [clinicFilter, setClinicFilter] = useState<string>('all');
  const [editorFilter, setEditorFilter] = useState<string>('all');
  const [dateFilter, setDateFilter] = useState<'all' | 'today' | 'tomorrow' | 'custom'>('all');
  const [customDateFilter, setCustomDateFilter] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [actionError, setActionError] = useState('');

  // Patient Report modal state
  const [reportPatientKey, setReportPatientKey] = useState<string | null>(null);

  // Reschedule modal state
  const [editingBooking, setEditingBooking] = useState<Booking | null>(null);
  const [nextDate, setNextDate] = useState('');
  const [nextSlot, setNextSlot] = useState('');
  const days = useMemo(() => getUpcomingDays(7), []);
  const todayIso = useMemo(() => getCairoTodayIso(), []);
  const tomorrowIso = days[1]?.iso ?? '';

  const editorFilterOptions = useMemo(() => {
    const names = new Set<string>();
    for (const b of bookings) {
      if (b.createdByName) names.add(b.createdByName);
      if (b.completedByName) names.add(b.completedByName);
    }
    return Array.from(names).sort((a, b) => a.localeCompare(b, 'ar'));
  }, [bookings]);

  // سجل الحجوزات يعرض الحجوزات غير المكتملة فقط (المؤكدة والملغاة)، ويتم ترحيل المكتملة تلقائياً إلى تقارير المرضى
  const listBookings = useMemo(
    () => bookings.filter((b) => b.status !== 'completed'),
    [bookings]
  );

  const completedBookings = useMemo(
    () =>
      bookings.filter((b) => {
        if (b.status !== 'completed') return false;
        if (reportFromDate && b.date < reportFromDate) return false;
        if (reportToDate && b.date > reportToDate) return false;
        return true;
      }),
    [bookings, reportFromDate, reportToDate]
  );

  const reportSummaryStats = useMemo(() => {
    const scoped = bookings.filter((b) => {
      if (clinicFilter !== 'all' && b.clinicId !== clinicFilter) return false;
      if (reportFromDate && b.date < reportFromDate) return false;
      if (reportToDate && b.date > reportToDate) return false;
      return true;
    });
    const total = scoped.length;
    const confirmed = scoped.filter((b) => b.status === 'confirmed').length;
    const completed = scoped.filter((b) => b.status === 'completed').length;
    const cancelled = scoped.filter((b) => b.status === 'cancelled').length;
    const paidCount = scoped.filter((b) => b.status !== 'cancelled' && (b.paidAmount ?? 0) > 0).length;
    const slotCounts = new Map<string, number>();
    for (const b of scoped) {
      if (b.status === 'cancelled') continue;
      slotCounts.set(b.timeSlot, (slotCounts.get(b.timeSlot) ?? 0) + 1);
    }
    let peakSlot = '—';
    let peakCount = 0;
    for (const [slot, cnt] of slotCounts.entries()) {
      if (cnt > peakCount) {
        peakCount = cnt;
        peakSlot = slot;
      }
    }
    return {
      total,
      confirmed,
      completed,
      cancelled,
      paidCount,
      completionRate: total > 0 ? Math.round((completed / total) * 100) : 0,
      peakSlot,
      peakCount,
    };
  }, [bookings, clinicFilter, reportFromDate, reportToDate]);

  const filteredBookings = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return listBookings.filter((b) => {
      if (statusFilter !== 'all' && b.status !== statusFilter) return false;
      if (clinicFilter !== 'all' && b.clinicId !== clinicFilter) return false;
      if (
        editorFilter !== 'all' &&
        b.createdByName !== editorFilter &&
        b.completedByName !== editorFilter
      ) {
        return false;
      }
      if (dateFilter === 'today' && b.date !== todayIso) return false;
      if (dateFilter === 'tomorrow' && tomorrowIso && b.date !== tomorrowIso) return false;
      if (dateFilter === 'custom' && customDateFilter && b.date !== customDateFilter) return false;
      if (!q) return true;
      return (
        b.patientName.toLowerCase().includes(q) ||
        b.patientPhone.toLowerCase().includes(q) ||
        (b.nationalId ?? '').toLowerCase().includes(q) ||
        (b.address ?? '').toLowerCase().includes(q) ||
        (b.medicalHistory ?? '').toLowerCase().includes(q) ||
        (b.createdByName ?? '').toLowerCase().includes(q) ||
        (b.completedByName ?? '').toLowerCase().includes(q) ||
        b.referenceCode.toLowerCase().includes(q) ||
        b.clinicName.toLowerCase().includes(q)
      );
    })
    .sort((a, b) => {
      if (a.date !== b.date) return b.date.localeCompare(a.date);
      const qa = typeof a.queueNumber === 'number' ? a.queueNumber : 9999;
      const qb = typeof b.queueNumber === 'number' ? b.queueNumber : 9999;
      if (qa !== qb) return qa - qb;
      return a.createdAt.localeCompare(b.createdAt);
    });
  }, [
    listBookings,
    statusFilter,
    clinicFilter,
    editorFilter,
    dateFilter,
    customDateFilter,
    todayIso,
    tomorrowIso,
    searchQuery,
  ]);

  const allPatientGroups = useMemo(() => {
    const map = new Map<string, PatientGroup>();
    const sorted = [...bookings].sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );

    for (const b of sorted) {
      const key = getPatientKey(b);
      const existing = map.get(key);
      const isCompleted = b.status === 'completed';

      if (!existing) {
        map.set(key, {
          key,
          patientName: b.patientName,
          patientPhone: b.patientPhone,
          patientAge: b.patientAge,
          patientGender: b.patientGender,
          nationalId: b.nationalId,
          address: b.address,
          medicalHistory: b.medicalHistory,
          bookings: [b],
          completedCount: isCompleted ? 1 : 0,
          lastVisitDate: b.date,
        });
      } else {
        existing.bookings.push(b);
        if (!existing.nationalId && b.nationalId) existing.nationalId = b.nationalId;
        if (!existing.address && b.address) existing.address = b.address;
        if (!existing.medicalHistory && b.medicalHistory) {
          existing.medicalHistory = b.medicalHistory;
        }
        if (isCompleted) existing.completedCount += 1;
        if (b.date > existing.lastVisitDate) {
          existing.lastVisitDate = b.date;
        }
      }
    }

    return Array.from(map.values());
  }, [bookings]);

  const patientGroups = useMemo(() => {
    const map = new Map<string, PatientGroup>();
    const sorted = [...completedBookings].sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );

    for (const b of sorted) {
      if (clinicFilter !== 'all' && b.clinicId !== clinicFilter) continue;
      const key = getPatientKey(b);
      const existing = map.get(key);

      if (!existing) {
        map.set(key, {
          key,
          patientName: b.patientName,
          patientPhone: b.patientPhone,
          patientAge: b.patientAge,
          patientGender: b.patientGender,
          nationalId: b.nationalId,
          address: b.address,
          medicalHistory: b.medicalHistory,
          bookings: [b],
          completedCount: 1,
          lastVisitDate: b.date,
        });
      } else {
        existing.bookings.push(b);
        if (!existing.nationalId && b.nationalId) existing.nationalId = b.nationalId;
        if (!existing.address && b.address) existing.address = b.address;
        if (!existing.medicalHistory && b.medicalHistory) {
          existing.medicalHistory = b.medicalHistory;
        }
        existing.completedCount += 1;
        if (b.date > existing.lastVisitDate) {
          existing.lastVisitDate = b.date;
        }
      }
    }

    const q = searchQuery.trim().toLowerCase();
    const list = Array.from(map.values());
    if (!q) return list;
    return list.filter(
      (p) =>
        p.patientName.toLowerCase().includes(q) ||
        p.patientPhone.toLowerCase().includes(q) ||
        (p.nationalId ?? '').toLowerCase().includes(q) ||
        (p.address ?? '').toLowerCase().includes(q) ||
        (p.medicalHistory ?? '').toLowerCase().includes(q) ||
        p.bookings.some(
          (b) =>
            b.referenceCode.toLowerCase().includes(q) ||
            b.clinicName.toLowerCase().includes(q)
        )
    );
  }, [completedBookings, clinicFilter, searchQuery]);

  const activeReportPatient = useMemo(() => {
    if (!reportPatientKey) return null;
    if (viewMode === 'reports') {
      return (
        patientGroups.find((p) => p.key === reportPatientKey) ??
        allPatientGroups.find((p) => p.key === reportPatientKey) ??
        null
      );
    }
    return allPatientGroups.find((p) => p.key === reportPatientKey) ?? null;
  }, [viewMode, patientGroups, allPatientGroups, reportPatientKey]);

  const counts = useMemo(() => {
    return {
      all: listBookings.length,
      confirmed: listBookings.filter((b) => b.status === 'confirmed').length,
      cancelled: listBookings.filter((b) => b.status === 'cancelled').length,
    };
  }, [listBookings]);

  const todaySnapshot = useMemo(() => {
    let confirmed = 0;
    let completed = 0;
    for (const b of bookings) {
      if (b.date !== todayIso) continue;
      if (b.status === 'confirmed') confirmed += 1;
      if (b.status === 'completed') completed += 1;
    }
    return {
      confirmed,
      completed,
      activeTotal: confirmed + completed,
    };
  }, [bookings, todayIso]);

  function handleExportCsv(sourceBookings: Booking[] = filteredBookings, filePrefix = 'bookings') {
    if (sourceBookings.length === 0) return;
    const headers = [
      'رقم الحجز',
      'رقم الدور',
      'اسم المريض',
      'السن',
      'النوع',
      'رقم التليفون',
      'العيادة',
      'نوع الكشف',
      'التاريخ',
      'الفترة',
      'الحالة',
      'حالة الدفع بالحسابات',
      'سُجل بواسطة',
      'التاريخ المرضي',
      'ملاحظات',
    ];
    const escapeCell = (val: unknown) => {
      const s = String(val ?? '').replace(/"/g, '""');
      return `"${s}"`;
    };
    const statusMap: Record<BookingStatus, string> = {
      confirmed: 'مؤكد',
      completed: 'مكتمل',
      cancelled: 'ملغي',
    };
    const rows = sourceBookings.map((b) => [
      b.referenceCode,
      b.queueNumber ?? '',
      b.patientName,
      b.patientAge,
      b.patientGender ?? '',
      b.patientPhone,
      b.clinicName,
      b.visitType,
      b.date,
      b.timeSlot,
      statusMap[b.status],
      b.status === 'cancelled'
        ? 'ملغي'
        : (b.paidAmount ?? 0) > 0
        ? `تم تأكيد الدفع من خلال الحسابات (${formatPaidEgp(b.paidAmount ?? 0)})`
        : 'بانتظار تأكيد الدفع من الحسابات',
      b.createdByName ?? '',
      b.medicalHistory ?? '',
      b.notes || '',
    ]);
    const csvContent =
      '\uFEFF' + [headers.map(escapeCell).join(','), ...rows.map((r) => r.map(escapeCell).join(','))].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${filePrefix}-${dateFilter === 'today' ? todayIso : 'report'}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }

  const clinicTotals = useMemo(() => {
    const map = new Map<string, ClinicTotalSummary>();
    for (const c of clinics) {
      map.set(c.id, {
        clinicId: c.id,
        clinicName: c.name,
        code: c.code,
        totalCount: 0,
        confirmedCount: 0,
        completedCount: 0,
        cancelledCount: 0,
      });
    }

    for (const b of bookings) {
      let entry = map.get(b.clinicId);
      if (!entry) {
        entry = {
          clinicId: b.clinicId,
          clinicName: b.clinicName,
          code: '—',
          totalCount: 0,
          confirmedCount: 0,
          completedCount: 0,
          cancelledCount: 0,
        };
        map.set(b.clinicId, entry);
      }
      entry.totalCount += 1;
      if (b.status === 'confirmed') entry.confirmedCount += 1;
      if (b.status === 'completed') entry.completedCount += 1;
      if (b.status === 'cancelled') entry.cancelledCount += 1;
    }

    return Array.from(map.values());
  }, [clinics, bookings]);

  const clinicsWithActivity = useMemo(
    () => clinicTotals.filter((c) => c.totalCount > 0),
    [clinicTotals]
  );

  const selectedClinicSummary = useMemo(
    () =>
      clinicFilter !== 'all'
        ? clinicTotals.find((c) => c.clinicId === clinicFilter) ?? null
        : null,
    [clinicFilter, clinicTotals]
  );

  const editingClinic = useMemo(() => {
    if (!editingBooking) return undefined;
    return clinics.find((c) => c.id === editingBooking.clinicId);
  }, [editingBooking, clinics]);

  const editingClinicSlots = useMemo(() => {
    return editingClinic?.availableSlots ?? [];
  }, [editingClinic]);

  const isRescheduleDayFull = useMemo(() => {
    if (!editingBooking || !nextDate) return false;
    const clinic = clinics.find((c) => c.id === editingBooking.clinicId);
    const dailyLimit = clinic?.dailyLimit ?? 30;
    const count = bookings.filter(
      (b) =>
        b.id !== editingBooking.id &&
        b.clinicId === editingBooking.clinicId &&
        b.date === nextDate &&
        b.status !== 'cancelled'
    ).length;
    return count >= dailyLimit;
  }, [bookings, clinics, editingBooking, nextDate]);

  async function handleStatusChange(
    id: string,
    status: BookingStatus,
    receptionStage?: ReceptionVisitStage
  ) {
    setActionError('');
    setBusyId(id);
    try {
      await onUpdateBooking(id, {
        status,
        ...(receptionStage ? { receptionStage } : {}),
      });
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'تعذر تحديث حالة الحجز.');
    } finally {
      setBusyId(null);
    }
  }

  async function handleDelete(id: string) {
    setActionError('');
    setBusyId(id);
    try {
      await onDeleteBooking(id);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'تعذر حذف الحجز.');
    } finally {
      setBusyId(null);
    }
  }

  async function handleSaveReschedule(e: React.FormEvent) {
    e.preventDefault();
    if (!editingBooking || !nextDate || !nextSlot) return;
    setActionError('');
    setBusyId(editingBooking.id);
    try {
      await onUpdateBooking(editingBooking.id, {
        date: nextDate,
        timeSlot: nextSlot,
        status: 'confirmed',
      });
      setEditingBooking(null);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'تعذر تعديل الموعد.');
    } finally {
      setBusyId(null);
    }
  }

  function renderStatusLabel(status: BookingStatus) {
    if (status === 'confirmed') {
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-teal-800">
          <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
          <span>مؤكد</span>
        </span>
      );
    }
    if (status === 'completed') {
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700">
          <Check className="w-3.5 h-3.5" aria-hidden="true" />
          <span>مكتمل</span>
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-rose-700">
        <XCircle className="w-3.5 h-3.5" aria-hidden="true" />
        <span>ملغي</span>
      </span>
    );
  }

  return (
    <section id="appointments" className="py-6 lg:py-8">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-5">
        {/* Mint-Sage Hero Header */}
        <div className="bg-[#E9F3F0] border border-[#D0E4DD] rounded-2xl p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <h2 className="font-display text-xl sm:text-2xl font-extrabold text-[#12433C]">
              {viewMode === 'reports' ? 'مركز التقارير' : 'سجل الحجوزات وتقارير المرضى'}
            </h2>
            <p className="text-xs sm:text-sm text-[#4A6B63]">
              {viewMode === 'reports'
                ? 'تقارير المواعيد والمرضى والتشغيل الكاملة مع استخراج تقارير المرضى وتصدير Excel'
                : 'إدارة المواعيد ومتابعة مراحل الاستقبال وحالة تأكيد الدفع من الحسابات، واستخراج تقرير مفصل لكل مريض.'}
            </p>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
            <div className="relative">
              <Search
                className="w-4 h-4 text-[#5A7A72] absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="ابحث بالاسم، التليفون، البطاقة، أو المرجع..."
                aria-label="ابحث في الحجوزات وتقارير المرضى"
                className="w-full sm:w-64 bg-white border border-[#C6DDD5] rounded-xl pr-10 pl-3.5 py-2 text-xs sm:text-sm text-[#12433C] placeholder:text-slate-400 focus:outline-none focus:border-[#155E53]"
              />
            </div>

            {viewMode === 'list' ? (
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={clinicFilter}
                  onChange={(e) => setClinicFilter(e.target.value)}
                  aria-label="تصفية السجل حسب العيادة"
                  className="bg-white border border-[#C6DDD5] rounded-xl px-3.5 py-2 text-xs sm:text-sm font-semibold text-[#12433C] focus:outline-none focus:border-[#155E53]"
                >
                  <option value="all">جميع العيادات</option>
                  {clinics.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>

                {editorFilterOptions.length > 0 && (
                  <select
                    value={editorFilter}
                    onChange={(e) => setEditorFilter(e.target.value)}
                    aria-label="تصفية السجل حسب المحرر"
                    className="bg-white border border-[#C6DDD5] rounded-xl px-3.5 py-2 text-xs sm:text-sm font-semibold text-[#12433C] focus:outline-none focus:border-[#155E53]"
                  >
                    <option value="all">جميع المحررين / المسجلين</option>
                    {editorFilterOptions.map((name) => (
                      <option key={name} value={name}>
                        {name}
                      </option>
                    ))}
                  </select>
                )}
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={clinicFilter}
                  onChange={(e) => setClinicFilter(e.target.value)}
                  aria-label="تصفية تقارير المرضى حسب العيادة"
                  className="bg-white border border-[#C6DDD5] rounded-xl px-3.5 py-2 text-xs sm:text-sm font-semibold text-[#12433C] focus:outline-none focus:border-[#155E53]"
                >
                  <option value="all">جميع العيادات</option>
                  {clinics.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
                {completedBookings.length > 0 && (
                  <button
                    type="button"
                    onClick={() => handleExportCsv(completedBookings, 'completed-patients')}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-white bg-[#155E53] hover:bg-[#12433C] rounded-xl transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <Download className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>تصدير Excel ({completedBookings.length})</span>
                  </button>
                )}
              </div>
            )}
          </div>
        </div>

        {/* Main View Switcher + Status Filter */}
        <div className="bg-white border border-[#D9E5E1] rounded-2xl p-3 flex flex-wrap items-center justify-between gap-3">
          <div
            role="tablist"
            aria-label="عرض السجل أو تقارير المرضى"
            className="inline-flex items-center gap-1 p-1 bg-[#F4F7F6] rounded-xl"
          >
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === 'list'}
              onClick={() => setViewMode('list')}
              className={`px-4 py-1.5 text-xs sm:text-sm font-bold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer tabular-nums ${
                viewMode === 'list'
                  ? 'bg-[#155E53] text-white shadow-2xs'
                  : 'text-[#4A6B63] hover:text-[#12433C]'
              }`}
            >
              سجل الحجوزات ({listBookings.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === 'reports'}
              onClick={() => setViewMode('reports')}
              className={`px-4 py-1.5 text-xs sm:text-sm font-bold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer tabular-nums ${
                viewMode === 'reports'
                  ? 'bg-[#155E53] text-white shadow-2xs'
                  : 'text-[#4A6B63] hover:text-[#12433C]'
              }`}
            >
              مركز التقارير ({patientGroups.length})
            </button>
          </div>

          {viewMode === 'list' && (
            <div
              role="tablist"
              aria-label="تصفية حسب حالة الحجز"
              className="inline-flex items-center gap-1 p-1 bg-[#F4F7F6] rounded-xl"
            >
              {STATUS_TABS.map((tab) => {
                const active = statusFilter === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setStatusFilter(tab.id)}
                    className={`px-3.5 py-1.5 text-xs sm:text-sm font-bold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer tabular-nums ${
                      active
                        ? 'bg-white text-[#12433C] shadow-2xs'
                        : 'text-[#4A6B63] hover:text-[#12433C]'
                    }`}
                  >
                    {tab.label} ({counts[tab.id]})
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {viewMode === 'list' && (
          <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-4 sm:gap-6">
                <div className="flex items-center gap-2.5">
                  <div className="p-2 rounded-lg bg-teal-50 text-teal-700 shrink-0">
                    <CalendarDays className="w-4 h-4" aria-hidden="true" />
                  </div>
                  <div>
                    <p className="text-xs text-slate-500">حركة اليوم</p>
                    <p className="text-sm sm:text-base font-bold text-slate-900 tabular-nums">
                      {todaySnapshot.activeTotal} مواعيد{' '}
                      <span className="text-xs font-medium text-slate-500">
                        ({todaySnapshot.confirmed} مؤكد · {todaySnapshot.completed} مكتمل)
                      </span>
                    </p>
                  </div>
                </div>

                {selectedClinicSummary && (
                  <div className="pr-4 border-r border-slate-200">
                    <p className="text-xs text-slate-500">
                      مواعيد {selectedClinicSummary.clinicName}
                    </p>
                    <p className="text-base sm:text-lg font-extrabold text-teal-800 tabular-nums">
                      {selectedClinicSummary.totalCount} مواعيد
                    </p>
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {filteredBookings.length > 0 && (
                  <button
                    type="button"
                    onClick={() => handleExportCsv(filteredBookings, 'bookings')}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <Download className="w-3.5 h-3.5 text-teal-700" aria-hidden="true" />
                    <span>تصدير Excel ({filteredBookings.length})</span>
                  </button>
                )}
              </div>
            </div>

            <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
              <div
                role="tablist"
                aria-label="تصفية حسب التاريخ"
                className="inline-flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg"
              >
                {(
                  [
                    { id: 'all', label: 'كل الأيام' },
                    { id: 'today', label: 'حجوزات اليوم' },
                    { id: 'tomorrow', label: 'غداً' },
                    { id: 'custom', label: 'تاريخ محدد' },
                  ] as const
                ).map((tab) => {
                  const active = dateFilter === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => {
                        setDateFilter(tab.id);
                        if (tab.id === 'custom' && !customDateFilter) {
                          setCustomDateFilter(todayIso);
                        }
                      }}
                      className={`px-3 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        active
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>

              {dateFilter === 'custom' && (
                <input
                  type="date"
                  value={customDateFilter}
                  onChange={(e) => setCustomDateFilter(e.target.value)}
                  aria-label="اختر تاريخاً للتصفية"
                  className="bg-white border border-slate-300 rounded-lg px-3 py-1 text-xs font-mono text-slate-900 focus:outline-none focus:border-teal-700"
                />
              )}
            </div>

            {clinicsWithActivity.length > 0 && (
              <div className="pt-3 border-t border-slate-100 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2">
                {clinicsWithActivity.map((c) => {
                  const isActive = clinicFilter === c.clinicId;
                  return (
                    <button
                      key={c.clinicId}
                      type="button"
                      onClick={() =>
                        setClinicFilter((prev) => (prev === c.clinicId ? 'all' : c.clinicId))
                      }
                      className={`text-right px-3 py-2 rounded-lg border transition-colors cursor-pointer ${
                        isActive
                          ? 'bg-teal-50 border-teal-700 text-teal-950'
                          : 'bg-slate-50/80 border-slate-200 hover:border-slate-300 text-slate-800'
                      }`}
                    >
                      <p className="text-xs font-medium text-slate-600 truncate">{c.clinicName}</p>
                      <p className="text-sm font-bold text-slate-900 tabular-nums mt-0.5">
                        {c.confirmedCount} منتظر · {c.completedCount} مكتمل
                      </p>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {actionError && (
          <div
            role="alert"
            className="p-3.5 rounded-lg bg-rose-50 border border-rose-200 text-sm text-rose-800"
          >
            {actionError}
          </div>
        )}

        {loading ? (
          <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-100">
            {[1, 2, 3].map((n) => (
              <div key={n} className="p-5 flex items-center justify-between gap-4 animate-pulse">
                <div className="space-y-2 w-1/3">
                  <div className="h-4 bg-slate-200 rounded w-3/4" />
                  <div className="h-3 bg-slate-100 rounded w-1/2" />
                </div>
                <div className="h-4 bg-slate-200 rounded w-1/5" />
                <div className="h-8 bg-slate-100 rounded w-24" />
              </div>
            ))}
          </div>
        ) : error ? (
          <div className="bg-white border border-rose-200 rounded-xl p-8 text-center space-y-3">
            <p className="text-base font-semibold text-rose-800">{error}</p>
            <button
              type="button"
              onClick={onRetry}
              className="px-4 py-2 text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg cursor-pointer"
            >
              إعادة المحاولة
            </button>
          </div>
        ) : viewMode === 'reports' ? (
          <div className="space-y-4">
            {/* Reports Center Date Range & Gold-Framed Category Filter */}
            <div className="bg-white border border-[#D9E5E1] rounded-2xl p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="font-bold text-[#355A52]">الفترة الزمنية:</span>
                  <input
                    type="date"
                    value={reportFromDate}
                    onChange={(e) => setReportFromDate(e.target.value)}
                    aria-label="من تاريخ"
                    className="bg-[#F8FBFA] border border-[#C6DDD5] rounded-xl px-3 py-1.5 font-mono text-[#12433C] focus:outline-none focus:border-[#155E53]"
                  />
                  <span className="text-[#5A7A72]">إلى</span>
                  <input
                    type="date"
                    value={reportToDate}
                    onChange={(e) => setReportToDate(e.target.value)}
                    aria-label="إلى تاريخ"
                    className="bg-[#F8FBFA] border border-[#C6DDD5] rounded-xl px-3 py-1.5 font-mono text-[#12433C] focus:outline-none focus:border-[#155E53]"
                  />
                  {(reportFromDate || reportToDate) && (
                    <button
                      type="button"
                      onClick={() => {
                        setReportFromDate('');
                        setReportToDate('');
                      }}
                      className="px-2.5 py-1.5 text-xs font-semibold text-[#155E53] bg-[#E9F3F0] hover:bg-[#D8EAE4] rounded-lg cursor-pointer"
                    >
                      عرض الكل
                    </button>
                  )}
                </div>

                <p className="text-xs text-[#4A6B63] tabular-nums">
                  المرضى المُتمّون للكشف:{' '}
                  <strong className="text-[#12433C]">
                    {patientGroups.length} مريض · {completedBookings.length} كشف مكتمل
                  </strong>
                </p>
              </div>

              <div className="border-2 border-[#C8A44D]/75 rounded-2xl p-2 flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  {(
                    [
                      { id: 'all', label: 'الكل' },
                      { id: 'appointments', label: 'المواعيد' },
                      { id: 'patients', label: 'المرضى والأداء الطبي' },
                    ] as const
                  ).map((cat) => (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => setReportCategory(cat.id)}
                      className={`px-3.5 py-1.5 text-xs font-bold rounded-xl transition-colors cursor-pointer ${
                        reportCategory === cat.id
                          ? 'bg-[#155E53] text-white'
                          : 'bg-[#F4F7F6] text-[#355A52] hover:bg-[#E9F3F0]'
                      }`}
                    >
                      {cat.label}
                    </button>
                  ))}
                </div>
                {completedBookings.length > 0 && (
                  <button
                    type="button"
                    onClick={() => handleExportCsv(completedBookings, 'completed-patients')}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-[#155E53] bg-[#E9F3F0] hover:bg-[#D8EAE4] border border-[#C6DDD5] rounded-xl transition-colors cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>تصدير Excel</span>
                  </button>
                )}
              </div>
            </div>

            {/* Real Report Summary Cards Grid matching Mediflow Screenshot 3 */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
              {(reportCategory === 'all' || reportCategory === 'appointments') && (
                <div className="bg-white border border-[#D9E5E1] rounded-2xl p-4 space-y-1.5">
                  <p className="text-xs font-bold text-[#155E53]">تفاصيل المواعيد</p>
                  <p className="text-2xl font-extrabold text-[#12433C] tabular-nums">
                    {reportSummaryStats.total} موعد
                  </p>
                  <p className="text-xs text-[#4A6B63]">
                    {reportSummaryStats.confirmed} بانتظار الكشف · {reportSummaryStats.cancelled} ملغي
                  </p>
                </div>
              )}

              {(reportCategory === 'all' || reportCategory === 'appointments') && (
                <div className="bg-white border border-[#D9E5E1] rounded-2xl p-4 space-y-1.5">
                  <p className="text-xs font-bold text-[#155E53]">مراحل الحجز والحضور</p>
                  <p className="text-2xl font-extrabold text-[#12433C] tabular-nums">
                    {reportSummaryStats.completionRate}% إتمام
                  </p>
                  <p className="text-xs text-[#4A6B63] tabular-nums">
                    {reportSummaryStats.completed} كشف مكتمل من إجمالي {reportSummaryStats.total}
                  </p>
                </div>
              )}

              {(reportCategory === 'all' || reportCategory === 'appointments') && (
                <div className="bg-white border border-[#D9E5E1] rounded-2xl p-4 space-y-1.5">
                  <p className="text-xs font-bold text-[#155E53]">الحركة اليومية للمواعيد</p>
                  <p className="text-2xl font-extrabold text-[#12433C] tabular-nums">
                    {todaySnapshot.activeTotal} اليوم
                  </p>
                  <p className="text-xs text-[#4A6B63] tabular-nums">
                    {todaySnapshot.confirmed} منتظر · {todaySnapshot.completed} مكتمل
                  </p>
                </div>
              )}

              {(reportCategory === 'all' || reportCategory === 'patients') && (
                <div className="bg-white border border-[#D9E5E1] rounded-2xl p-4 space-y-1.5">
                  <p className="text-xs font-bold text-[#155E53]">أوقات ضغط المواعيد والسداد</p>
                  <p className="text-xl font-extrabold text-[#12433C] font-mono tabular-nums">
                    {reportSummaryStats.peakSlot}
                  </p>
                  <p className="text-xs text-[#4A6B63] tabular-nums">
                    {reportSummaryStats.paidCount} حالة مؤكد دفعها بالحسابات
                  </p>
                </div>
              )}
            </div>

            {patientGroups.length === 0 ? (
              <div className="bg-white border border-[#D9E5E1] rounded-2xl p-12 text-center space-y-3">
                <p className="text-base font-semibold text-[#12433C]">
                  لا توجد كشوفات مكتملة مُرحّلة إلى تقارير المرضى حالياً
                </p>
                <p className="text-sm text-[#4A6B63]">
                  عند الضغط على «إتمام الكشف» لأي مريض في سجل الحجوزات، يتم ترحيله تلقائياً إلى هنا مع
                  حالة تأكيد الدفع من الحسابات والتقرير.
                </p>
              </div>
            ) : (
              <div className="bg-white border border-[#D9E5E1] rounded-2xl overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-right border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 bg-slate-50/80 text-xs font-semibold text-slate-600">
                        <th className="py-3.5 px-4 whitespace-nowrap">اسم المريض</th>
                        <th className="py-3.5 px-4 whitespace-nowrap">رقم التليفون</th>
                        <th className="py-3.5 px-4 whitespace-nowrap">السن</th>
                        <th className="py-3.5 px-4 whitespace-nowrap">الكشوفات المكتملة</th>
                        <th className="py-3.5 px-4 whitespace-nowrap">آخر عيادة</th>
                        <th className="py-3.5 px-4 whitespace-nowrap">حالة الدفع بالحسابات</th>
                        <th className="py-3.5 px-4 whitespace-nowrap">آخر موعد</th>
                        <th className="py-3.5 px-4 whitespace-nowrap">الإجراءات والتقرير</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-sm">
                      {patientGroups.map((patient) => {
                        const latestVisit = patient.bookings[0];
                        return (
                          <tr key={patient.key} className="hover:bg-slate-50/70 transition-colors">
                            <td className="py-3.5 px-4">
                              <div className="font-semibold text-slate-900">{patient.patientName}</div>
                              {patient.patientGender && (
                                <div className="text-xs text-slate-500">{patient.patientGender}</div>
                              )}
                              {patient.nationalId && (
                                <div className="text-[11px] font-mono text-slate-500 tabular-nums">
                                  بطاقة: {patient.nationalId}
                                </div>
                              )}
                              {patient.address && (
                                <div className="text-[11px] text-slate-500">{patient.address}</div>
                              )}
                              {patient.medicalHistory && (
                                <div className="text-[11px] text-teal-900 mt-0.5 max-w-xs line-clamp-2">
                                  التاريخ المرضي: {patient.medicalHistory}
                                </div>
                              )}
                            </td>
                            <td
                              className="py-3.5 px-4 font-mono text-xs text-slate-800 tabular-nums whitespace-nowrap text-right"
                              dir="ltr"
                            >
                              {patient.patientPhone}
                            </td>
                            <td className="py-3.5 px-4 text-slate-800 tabular-nums whitespace-nowrap">
                              {patient.patientAge} سنة
                            </td>
                            <td className="py-3.5 px-4 font-semibold text-teal-800 tabular-nums whitespace-nowrap">
                              {patient.completedCount}
                            </td>
                            <td className="py-3.5 px-4 whitespace-nowrap">
                              {latestVisit && (
                                <div>
                                  <div className="font-medium text-slate-900">
                                    {latestVisit.clinicName}
                                  </div>
                                  <div className="text-xs text-slate-500">
                                    {latestVisit.visitType} · {latestVisit.referenceCode}
                                  </div>
                                </div>
                              )}
                            </td>
                            <td className="py-3.5 px-4 whitespace-nowrap text-xs">
                              {(() => {
                                const totalPaid = patient.bookings.reduce(
                                  (sum, b) =>
                                    sum +
                                    (b.status !== 'cancelled' && (b.paidAmount ?? 0) > 0
                                      ? (b.paidAmount ?? 0)
                                      : 0),
                                  0
                                );
                                return totalPaid > 0 ? (
                                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border bg-emerald-50 text-emerald-800 border-emerald-200 font-bold">
                                    <span>تم تأكيد الدفع من خلال الحسابات</span>
                                    <span className="text-emerald-950 font-extrabold tabular-nums">
                                      · {formatPaidEgp(totalPaid)}
                                    </span>
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border bg-amber-50 text-amber-800 border-amber-200 font-bold">
                                    بانتظار تأكيد الدفع من الحسابات
                                  </span>
                                );
                              })()}
                            </td>
                            <td className="py-3.5 px-4 text-xs text-slate-600 whitespace-nowrap">
                              {formatIsoDateArabic(patient.lastVisitDate)}
                            </td>
                            <td className="py-3.5 px-4 whitespace-nowrap">
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => setReportPatientKey(patient.key)}
                                  className="px-3 py-1.5 text-xs font-semibold text-white bg-[#155E53] hover:bg-[#12433C] rounded-md transition-colors inline-flex items-center gap-1.5 cursor-pointer"
                                >
                                  <FileText className="w-3.5 h-3.5" aria-hidden="true" />
                                  <span>عرض التقرير</span>
                                </button>
                                {latestVisit && (
                                  <button
                                    type="button"
                                    disabled={busyId === latestVisit.id}
                                    onClick={() => handleDelete(latestVisit.id)}
                                    title="حذف آخر كشف مكتمل"
                                    className="px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:text-rose-700 bg-slate-100 hover:bg-rose-50 rounded-md transition-colors inline-flex items-center gap-1 cursor-pointer"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                                    <span>حذف</span>
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        ) : filteredBookings.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-xl p-12 text-center space-y-3">
            <p className="text-base font-semibold text-slate-800">
              {listBookings.length === 0 && completedBookings.length > 0
                ? 'تم إتمام وترحيل جميع الحجوزات إلى تقارير المرضى'
                : 'لا توجد حجوزات مسجلة حالياً في سجل الحجوزات'}
            </p>
            <p className="text-sm text-slate-500">
              {listBookings.length === 0 && completedBookings.length > 0
                ? 'يمكنك الاطلاع على المرضى المكتملين وحالة الدفع من تبويب «تقارير المرضى» أو إضافة حجز جديد.'
                : 'يمكنك إضافة حجز جديد لأي من العيادات المتاحة وسيظهر هنا مع الباركود والرابط فوراً.'}
            </p>
            <div className="flex flex-wrap items-center justify-center gap-3">
              {listBookings.length === 0 && completedBookings.length > 0 && (
                <button
                  type="button"
                  onClick={() => setViewMode('reports')}
                  className="px-5 py-2.5 text-sm font-semibold text-teal-800 bg-teal-50 hover:bg-teal-100 border border-teal-200 rounded-lg transition-colors cursor-pointer"
                >
                  عرض تقارير المرضى ({patientGroups.length})
                </button>
              )}
              <button
                type="button"
                onClick={onAddNewClick}
                className="px-5 py-2.5 text-sm font-semibold text-white bg-[#155E53] hover:bg-[#12433C] rounded-lg transition-colors cursor-pointer"
              >
                إضافة حجز جديد
              </button>
            </div>
          </div>
        ) : (
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-right border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/80 text-xs font-semibold text-slate-600">
                    <th className="py-3.5 px-4 whitespace-nowrap">رقم الحجز</th>
                    <th className="py-3.5 px-4 whitespace-nowrap">اسم المريض</th>
                    <th className="py-3.5 px-4 whitespace-nowrap">السن</th>
                    <th className="py-3.5 px-4 whitespace-nowrap">رقم التليفون</th>
                    <th className="py-3.5 px-4 whitespace-nowrap">العيادة ونوع الكشف</th>
                    <th className="py-3.5 px-4 whitespace-nowrap">الموعد</th>
                    <th className="py-3.5 px-4 whitespace-nowrap">الحالة</th>
                    <th className="py-3.5 px-4 whitespace-nowrap">حالة الدفع بالحسابات</th>
                    <th className="py-3.5 px-4 whitespace-nowrap">الإجراءات</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {filteredBookings.map((booking) => {
                    const isBusy = busyId === booking.id;
                    return (
                      <tr key={booking.id} className="hover:bg-slate-50/70 transition-colors">
                        <td className="py-3.5 px-4 font-mono text-xs font-semibold text-slate-700 tabular-nums whitespace-nowrap">
                          <div>{booking.referenceCode}</div>
                          {booking.queueNumber && (
                            <div className="text-[11px] text-teal-800 font-sans font-medium">
                              دور {booking.queueNumber}
                            </div>
                          )}
                        </td>
                        <td className="py-3.5 px-4">
                          <div className="font-semibold text-slate-900">{booking.patientName}</div>
                          {booking.patientGender && (
                            <div className="text-xs text-slate-500">{booking.patientGender}</div>
                          )}
                          {booking.nationalId && (
                            <div className="text-[11px] font-mono text-slate-500 tabular-nums">
                              بطاقة: {booking.nationalId}
                            </div>
                          )}
                          {booking.address && (
                            <div className="text-[11px] text-slate-500">{booking.address}</div>
                          )}
                          {booking.medicalHistory && (
                            <div className="text-[11px] text-teal-900 mt-0.5 max-w-[220px] line-clamp-2">
                              التاريخ المرضي: {booking.medicalHistory}
                            </div>
                          )}
                        </td>
                        <td className="py-3.5 px-4 text-slate-800 tabular-nums whitespace-nowrap">
                          {booking.patientAge} سنة
                        </td>
                        <td
                          className="py-3.5 px-4 font-mono text-xs text-slate-800 tabular-nums whitespace-nowrap text-right"
                          dir="ltr"
                        >
                          <a
                            href={`tel:${booking.patientPhone.replace(/[^\d+]/g, '')}`}
                            title="اتصال بالمريض"
                            className="inline-flex items-center gap-1.5 hover:text-teal-700 hover:underline transition-colors"
                          >
                            <span>{booking.patientPhone}</span>
                            <Phone className="w-3 h-3 text-slate-400" aria-hidden="true" />
                          </a>
                        </td>
                        <td className="py-3.5 px-4">
                          <div className="font-semibold text-slate-900">{booking.clinicName}</div>
                          <div className="text-xs text-slate-500">{booking.visitType}</div>
                        </td>
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          <div className="text-slate-900 font-medium">
                            {formatIsoDateArabic(booking.date)}
                            {booking.date === todayIso && (
                              <span className="text-teal-700 font-bold"> · اليوم</span>
                            )}
                          </div>
                          <div className="text-xs text-teal-800 font-semibold tabular-nums">
                            {booking.timeSlot}
                          </div>
                        </td>
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          {renderStatusLabel(booking.status)}
                          {booking.createdByName && (
                            <div className="text-[11px] text-slate-500 mt-0.5 whitespace-normal max-w-[175px] leading-snug">
                              بواسطة:{' '}
                              <span className="font-medium text-slate-700">
                                {booking.createdByName}
                              </span>
                            </div>
                          )}
                          {booking.status === 'cancelled' && booking.cancelReason && (
                            <div className="text-[11px] text-rose-700/90 mt-0.5 whitespace-normal max-w-[190px] leading-snug">
                              {booking.cancelReason}
                            </div>
                          )}
                        </td>
                        <td className="py-3.5 px-4 whitespace-nowrap text-xs">
                          {booking.status === 'cancelled' ? (
                            <span className="text-slate-400">ملغي</span>
                          ) : (booking.paidAmount ?? 0) > 0 ? (
                            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md border bg-emerald-50 text-emerald-800 border-emerald-200 font-bold">
                              <span>تم تأكيد الدفع من خلال الحسابات</span>
                              <span className="text-emerald-950 font-extrabold tabular-nums">
                                · {formatPaidEgp(booking.paidAmount ?? 0)}
                              </span>
                            </span>
                          ) : (
                            <span className="inline-flex items-center px-2 py-0.5 rounded-md border bg-amber-50 text-amber-800 border-amber-200 font-bold">
                              بانتظار تأكيد الدفع من الحسابات
                            </span>
                          )}
                        </td>
                        <td className="py-3.5 px-4 whitespace-nowrap">
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => setReportPatientKey(getPatientKey(booking))}
                              title="تقرير المريض"
                              className="px-2.5 py-1.5 text-xs font-medium text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors inline-flex items-center gap-1 cursor-pointer"
                            >
                              <FileText className="w-3.5 h-3.5 text-teal-700" aria-hidden="true" />
                              <span>التقرير</span>
                            </button>

                            <button
                              type="button"
                              onClick={() => onOpenTicket(booking)}
                              title="باركود ورابط الحجز"
                              className="px-2.5 py-1.5 text-xs font-medium text-teal-800 bg-teal-50 hover:bg-teal-100 rounded-md transition-colors inline-flex items-center gap-1 cursor-pointer"
                            >
                              <QrCode className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>الباركود</span>
                            </button>

                            {booking.status === 'confirmed' && (
                              <>
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() =>
                                    void handleStatusChange(booking.id, 'completed', 'completed')
                                  }
                                  title="تسجيل إتمام الكشف والزيارة"
                                  className="px-2.5 py-1.5 text-xs font-semibold text-white bg-[#155E53] hover:bg-[#12433C] rounded-md transition-colors cursor-pointer"
                                >
                                  إتمام الكشف
                                </button>
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => {
                                    setEditingBooking(booking);
                                    setNextDate(booking.date);
                                    setNextSlot(booking.timeSlot);
                                  }}
                                  title="تعديل الموعد"
                                  className="px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors inline-flex items-center gap-1 cursor-pointer"
                                >
                                  <CalendarClock className="w-3.5 h-3.5" aria-hidden="true" />
                                  <span>تعديل</span>
                                </button>
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => handleStatusChange(booking.id, 'cancelled')}
                                  title="إلغاء الموعد"
                                  className="px-2.5 py-1.5 text-xs font-medium text-rose-700 bg-rose-50 hover:bg-rose-100 rounded-md transition-colors cursor-pointer"
                                >
                                  إلغاء
                                </button>
                              </>
                            )}

                            {booking.status !== 'confirmed' && (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => handleDelete(booking.id)}
                                title="حذف السجل"
                                className="px-2.5 py-1.5 text-xs font-medium text-slate-600 hover:text-rose-700 bg-slate-100 hover:bg-rose-50 rounded-md transition-colors inline-flex items-center gap-1 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                                <span>حذف</span>
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

      {/* Reschedule Modal */}
      {editingBooking && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="reschedule-title"
          className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4"
        >
          <div className="bg-white border border-slate-200 rounded-xl max-w-lg w-full p-6 space-y-5">
            <div className="flex items-start justify-between gap-4 pb-3 border-b border-slate-200">
              <div>
                <h3 id="reschedule-title" className="font-display text-lg font-bold text-slate-900">
                  تعديل موعد الحجز
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {editingBooking.patientName} · {editingBooking.clinicName}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingBooking(null)}
                aria-label="إغلاق نافذة التعديل"
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveReschedule} className="space-y-4">
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="block text-xs font-semibold text-slate-700">
                    اختر اليوم الجديد
                  </label>
                  {editingClinic && (
                    <span className="text-[11px] text-slate-500">
                      أيام العمل: {formatWorkingDaysArabic(editingClinic.workingDays)}
                    </span>
                  )}
                </div>
                <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
                  {days.map((d) => {
                    const isWorkingDay = isClinicWorkingOnDay(editingClinic, d.dayOfWeek);
                    const active = nextDate === d.iso && isWorkingDay;
                    return (
                      <button
                        key={d.iso}
                        type="button"
                        disabled={!isWorkingDay}
                        onClick={() => setNextDate(d.iso)}
                        className={`py-2 px-2 rounded-lg border text-xs transition-colors ${
                          !isWorkingDay
                            ? 'bg-slate-100 text-slate-400 border-slate-200 cursor-not-allowed opacity-75'
                            : active
                            ? 'bg-teal-700 text-white border-teal-700 cursor-pointer'
                            : 'bg-white text-slate-700 border-slate-200 hover:border-slate-300 cursor-pointer'
                        }`}
                      >
                        <span className="block font-semibold">
                          {d.dayName === d.weekdayName
                            ? d.dayName
                            : `${d.dayName} (${d.weekdayName})`}
                        </span>
                        <span className="block text-[11px] opacity-80">
                          {isWorkingDay ? d.shortDate : 'لا تعمل'}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {editingClinicSlots.length > 0 && (
                <div className="space-y-2">
                  <label className="block text-xs font-semibold text-slate-700">
                    اختر الساعة الجديدة
                  </label>
                  {isRescheduleDayFull ? (
                    <p className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg p-3">
                      اكتمل العدد اليومي في هذا اليوم. يرجى اختيار يوم آخر.
                    </p>
                  ) : (
                    <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
                      {editingClinicSlots.map((slot) => {
                        const active = nextSlot === slot;
                        return (
                          <button
                            key={slot}
                            type="button"
                            onClick={() => setNextSlot(slot)}
                            className={`py-2 px-2 rounded-lg border text-xs font-medium tabular-nums transition-colors cursor-pointer ${
                              active
                                ? 'bg-teal-700 text-white border-teal-700'
                                : 'bg-white text-slate-800 border-slate-200 hover:border-teal-700'
                            }`}
                          >
                            {slot}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}

              <div className="pt-4 border-t border-slate-200 flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setEditingBooking(null)}
                  className="px-4 py-2 text-sm font-medium text-slate-700 hover:text-slate-900 cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={
                    !nextDate ||
                    (editingClinicSlots.length > 0 && !nextSlot) ||
                    isRescheduleDayFull ||
                    busyId === editingBooking.id
                  }
                  className="px-5 py-2 text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:bg-slate-300 rounded-lg transition-colors cursor-pointer"
                >
                  حفظ الموعد الجديد
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Barcode & Booking Link Modal */}
      {ticketBooking && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="ticket-modal-title"
          className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4 overflow-y-auto"
        >
          <div className="bg-white border border-slate-200 rounded-xl max-w-2xl w-full p-6 space-y-5 my-8">
            <div className="flex items-start justify-between gap-4 pb-3 border-b border-slate-200">
              <div>
                <h3 id="ticket-modal-title" className="font-display text-lg font-bold text-slate-900">
                  تذكرة الحجز والباركود
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {ticketBooking.patientName} · {ticketBooking.patientAge} سنة ·{' '}
                  <span dir="ltr" className="font-mono">
                    {ticketBooking.patientPhone}
                  </span>
                </p>
              </div>
              <button
                type="button"
                onClick={onCloseTicket}
                aria-label="إغلاق نافذة التذكرة"
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <dl className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs bg-white border border-slate-200 rounded-lg p-3.5">
              <div>
                <dt className="text-slate-500">العيادة</dt>
                <dd className="font-semibold text-slate-900 mt-0.5">{ticketBooking.clinicName}</dd>
              </div>
              <div>
                <dt className="text-slate-500">نوع الكشف</dt>
                <dd className="font-semibold text-slate-900 mt-0.5">{ticketBooking.visitType}</dd>
              </div>
              <div>
                <dt className="text-slate-500">الموعد</dt>
                <dd className="font-semibold text-teal-800 mt-0.5 tabular-nums">
                  {formatIsoDateArabic(ticketBooking.date)} · {ticketBooking.timeSlot}
                </dd>
              </div>
              {ticketBooking.nationalId && (
                <div>
                  <dt className="text-slate-500">رقم البطاقة</dt>
                  <dd className="font-mono font-semibold text-slate-900 mt-0.5 tabular-nums">
                    {ticketBooking.nationalId}
                  </dd>
                </div>
              )}
              {ticketBooking.address && (
                <div>
                  <dt className="text-slate-500">العنوان</dt>
                  <dd className="font-semibold text-slate-900 mt-0.5">{ticketBooking.address}</dd>
                </div>
              )}
              {ticketBooking.customValues &&
                settings.customFields.map((cf) => {
                  const val = ticketBooking.customValues?.[cf.id];
                  if (!val) return null;
                  return (
                    <div key={cf.id}>
                      <dt className="text-slate-500">{cf.label}</dt>
                      <dd className="font-semibold text-slate-900 mt-0.5">{val}</dd>
                    </div>
                  );
                })}
            </dl>

            <BookingBarcodeTicket
              booking={ticketBooking}
              centerName={settings.centerName}
              logoUrl={settings.logoUrl}
            />
          </div>
        </div>
      )}

      {/* Individual Patient Report Modal */}
      {activeReportPatient && (
        <PatientReportModal
          patientName={activeReportPatient.patientName}
          patientPhone={activeReportPatient.patientPhone}
          bookings={activeReportPatient.bookings}
          centerName={settings.centerName}
          hotline={settings.hotline}
          onClose={() => setReportPatientKey(null)}
        />
      )}
    </section>
  );
}
