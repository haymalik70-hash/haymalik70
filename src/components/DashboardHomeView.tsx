import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Banknote,
  BedDouble,
  BellRing,
  CalendarDays,
  CalendarPlus,
  Check,
  ChevronLeft,
  FlaskConical,
  MessageSquareText,
  QrCode,
  RefreshCw,
  Search,
  Users,
  X,
} from 'lucide-react';
import { DEFAULT_UPDATE_ALERT_MESSAGE } from '../data/clinics.ts';
import type {
  AuthActor,
  Booking,
  BookingStatus,
  CalledPatientEvent,
  Clinic,
  ReceptionVisitStage,
  RolePermissionsMap,
  Room,
  StationRole,
} from '../types.ts';
import {
  formatCairoDateTimeArabic,
  formatIsoDateArabic,
  getCairoTodayIso,
} from '../utils/dates.ts';
import { DEFAULT_ROLE_PERMISSIONS, hasActorPermission } from '../utils/permissions.ts';

interface DashboardHomeViewProps {
  clinics: Clinic[];
  bookings: Booking[];
  rooms: Room[];
  loading: boolean;
  currentActor?: AuthActor | null;
  rolePermissions?: RolePermissionsMap;
  stationRole: StationRole;
  stationLocked: boolean;
  latestCalledPatient: CalledPatientEvent | null;
  pendingLabOrdersCount?: number;
  openInquiriesCount?: number;
  onStartBooking: () => void;
  onOpenAppointments: () => void;
  onOpenPatients?: () => void;
  onOpenAccounting?: () => void;
  onOpenLabOrders?: () => void;
  onOpenComplaints?: () => void;
  onOpenRooms: () => void;
  onOpenPublicLink: () => void;
  onOpenTicket: (booking: Booking) => void;
  onUpdateBooking: (
    id: string,
    updates: { status?: BookingStatus; receptionStage?: ReceptionVisitStage }
  ) => Promise<void>;
  onCallPatient?: (booking: Booking) => Promise<void>;
  updateAlertEnabled?: boolean;
  updateAlertMessage?: string;
  updateAlertUpdatedAt?: string;
  recentDataUpdate?: { id: string; summary: string; at: string } | null;
  onRefreshDataNow?: () => Promise<void>;
  onDismissDataUpdate?: () => void;
}

const AVATAR_THEMES = [
  { bg: '#E3F2EE', fg: '#12433C' },
  { bg: '#E0F2FE', fg: '#0369A1' },
  { bg: '#FEF3C7', fg: '#B45309' },
  { bg: '#EDE9FE', fg: '#5B21B6' },
  { bg: '#FFE4E6', fg: '#BE123C' },
];

function PatientAvatar({
  name,
  index,
}: {
  name: string;
  index: number;
  gender?: 'ذكر' | 'أنثى';
}) {
  const theme = AVATAR_THEMES[index % AVATAR_THEMES.length];
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const initials =
    parts.length >= 2
      ? `${parts[0].charAt(0)}${parts[1].charAt(0)}`
      : name.trim().slice(0, 2) || 'م';

  return (
    <div
      className="w-10 h-10 rounded-full shrink-0 flex items-center justify-center border border-[#D0E4DD] text-xs font-extrabold"
      style={{ backgroundColor: theme.bg, color: theme.fg }}
      aria-hidden="true"
    >
      {initials}
    </div>
  );
}

function getStatusDisplay(
  booking: Booking,
  isCurrentlyCalled: boolean
): { label: string; className: string } {
  if (isCurrentlyCalled && booking.status === 'confirmed') {
    return {
      label: 'في الكشف',
      className: 'bg-sky-50 text-sky-800 border border-sky-200',
    };
  }
  if (booking.status === 'completed') {
    return {
      label: 'تم الحضور',
      className: 'bg-emerald-50 text-emerald-800 border border-emerald-200',
    };
  }
  if (booking.status === 'cancelled') {
    return {
      label: 'ملغي',
      className: 'bg-rose-50 text-rose-700 border border-rose-200',
    };
  }
  return {
    label: 'في الانتظار',
    className: 'bg-amber-50 text-amber-800 border border-amber-200',
  };
}

export function DashboardHomeView({
  clinics,
  bookings,
  rooms,
  loading,
  currentActor,
  rolePermissions = DEFAULT_ROLE_PERMISSIONS,
  stationRole,
  stationLocked,
  latestCalledPatient,
  pendingLabOrdersCount = 0,
  openInquiriesCount = 0,
  onStartBooking,
  onOpenAppointments,
  onOpenPatients,
  onOpenAccounting,
  onOpenLabOrders,
  onOpenComplaints,
  onOpenRooms,
  onOpenPublicLink,
  onOpenTicket,
  onUpdateBooking,
  onCallPatient,
  updateAlertEnabled = false,
  updateAlertMessage,
  updateAlertUpdatedAt,
  recentDataUpdate = null,
  onRefreshDataNow,
  onDismissDataUpdate,
}: DashboardHomeViewProps) {
  const canCreateBooking = currentActor
    ? hasActorPermission(currentActor, 'createBooking', rolePermissions)
    : stationRole !== 'doctor' && stationRole !== 'accounting';
  const canCompleteVisit = currentActor
    ? hasActorPermission(currentActor, 'completeVisit', rolePermissions)
    : stationRole !== 'accounting';
  const canCancelBooking = currentActor
    ? hasActorPermission(currentActor, 'cancelOrDeleteBooking', rolePermissions)
    : !stationLocked && stationRole !== 'accounting';
  const canCallPatient = currentActor
    ? hasActorPermission(currentActor, 'callPatient', rolePermissions)
    : stationRole === 'doctor';
  const canManageRooms = currentActor
    ? hasActorPermission(currentActor, 'manageRooms', rolePermissions)
    : true;
  const canViewAccounting = currentActor
    ? hasActorPermission(currentActor, 'viewAccounting', rolePermissions) ||
      hasActorPermission(currentActor, 'manageTreasury', rolePermissions)
    : stationRole === 'accounting' || !stationLocked;
  const canViewPatients = currentActor
    ? hasActorPermission(currentActor, 'viewAppointments', rolePermissions)
    : true;
  const canManageComplaints = currentActor
    ? hasActorPermission(currentActor, 'manageComplaints', rolePermissions)
    : !stationLocked;

  const todayIso = useMemo(() => getCairoTodayIso(), []);
  const [dateScope, setDateScope] = useState<'today' | 'upcoming' | 'all'>('today');
  const [statusFilter, setStatusFilter] = useState<'all' | BookingStatus>('all');
  const [clinicFilter, setClinicFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [actionError, setActionError] = useState('');
  const [refreshingData, setRefreshingData] = useState(false);

  const formattedAlertTime = useMemo(
    () => formatCairoDateTimeArabic(updateAlertUpdatedAt),
    [updateAlertUpdatedAt]
  );
  const formattedRecentUpdateTime = useMemo(
    () => formatCairoDateTimeArabic(recentDataUpdate?.at),
    [recentDataUpdate?.at]
  );

  async function handleRefreshHomeData() {
    if (!onRefreshDataNow || refreshingData) return;
    setRefreshingData(true);
    try {
      await onRefreshDataNow();
    } finally {
      setRefreshingData(false);
    }
  }

  const todayAllBookings = useMemo(
    () => bookings.filter((b) => b.date === todayIso),
    [bookings, todayIso]
  );

  const scopedBookings = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return bookings
      .filter((b) => {
        if (dateScope === 'today' && b.date !== todayIso) return false;
        if (dateScope === 'upcoming' && b.date < todayIso) return false;
        if (statusFilter !== 'all' && b.status !== statusFilter) return false;
        if (clinicFilter !== 'all' && b.clinicId !== clinicFilter) return false;
        if (!q) return true;
        return (
          b.patientName.toLowerCase().includes(q) ||
          b.patientPhone.toLowerCase().includes(q) ||
          b.clinicName.toLowerCase().includes(q) ||
          b.referenceCode.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        if (a.date !== b.date) return a.date.localeCompare(b.date);
        const qa = typeof a.queueNumber === 'number' ? a.queueNumber : 9999;
        const qb = typeof b.queueNumber === 'number' ? b.queueNumber : 9999;
        if (qa !== qb) return qa - qb;
        return a.timeSlot.localeCompare(b.timeSlot);
      });
  }, [bookings, dateScope, todayIso, statusFilter, clinicFilter, searchQuery]);

  const stats = useMemo(() => {
    const todayActive = todayAllBookings.filter((b) => b.status !== 'cancelled').length;
    const todayWaiting = todayAllBookings.filter((b) => b.status === 'confirmed').length;
    const todayCompleted = todayAllBookings.filter((b) => b.status === 'completed').length;
    const unpaidBookings = bookings.filter(
      (b) => b.status !== 'cancelled' && (!b.paidAmount || b.paidAmount <= 0)
    ).length;
    const openClinics = clinics.filter((c) => !c.isClosed).length;
    const availableRooms = rooms.filter((r) => !r.isLocked && !r.isBooked).length;
    const bookedRooms = rooms.filter((r) => r.isBooked).length;
    return {
      todayActive,
      todayWaiting,
      todayCompleted,
      unpaidBookings,
      openClinics,
      totalClinics: clinics.length,
      availableRooms,
      bookedRooms,
      totalRooms: rooms.length,
    };
  }, [todayAllBookings, bookings, clinics, rooms]);

  async function handleQuickStatus(bookingId: string, status: BookingStatus) {
    setBusyId(bookingId);
    setActionError('');
    try {
      await onUpdateBooking(bookingId, {
        status,
        ...(status === 'completed' ? { receptionStage: 'completed' } : {}),
      });
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'تعذر تحديث حالة الموعد.');
    } finally {
      setBusyId(null);
    }
  }

  async function handleQuickCall(booking: Booking) {
    if (!onCallPatient) return;
    setBusyId(booking.id);
    setActionError('');
    try {
      await onCallPatient(booking);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'تعذر إرسال نداء المريض.');
    } finally {
      setBusyId(null);
    }
  }

  return (
    <section aria-label="لوحة العيادة" className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-5 space-y-4">
      {/* Staff Program / Data Update Alert Banners */}
      {updateAlertEnabled && (
        <div
          role="alert"
          className="p-4 rounded-2xl bg-amber-50 border-2 border-amber-300 text-amber-950 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        >
          <div className="flex items-start gap-3">
            <div className="p-2 rounded-xl bg-amber-500 text-white shrink-0 mt-0.5">
              <AlertTriangle className="w-5 h-5" aria-hidden="true" />
            </div>
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-display text-sm sm:text-base font-extrabold text-amber-950">
                  تنبيه تحديث البرنامج — يرجى الانتباه لعدم فقد أي بيانات
                </h2>
                {formattedAlertTime && (
                  <span className="text-[11px] font-mono text-amber-800 bg-white/80 px-2 py-0.5 rounded-md border border-amber-200 tabular-nums">
                    {formattedAlertTime.timeLabel}
                  </span>
                )}
              </div>
              <p className="text-xs sm:text-sm text-amber-900 leading-relaxed font-medium">
                {updateAlertMessage?.trim() || DEFAULT_UPDATE_ALERT_MESSAGE}
              </p>
            </div>
          </div>

          {onRefreshDataNow && (
            <button
              type="button"
              disabled={refreshingData}
              onClick={() => void handleRefreshHomeData()}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-amber-700 hover:bg-amber-800 disabled:opacity-60 rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${refreshingData ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              <span>{refreshingData ? 'جاري المزامنة...' : 'تحديث ومزامنة البيانات الآن'}</span>
            </button>
          )}
        </div>
      )}

      {recentDataUpdate && !updateAlertEnabled && (
        <div
          role="status"
          className="p-3.5 rounded-2xl bg-sky-50 border border-sky-200 text-sky-950 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        >
          <div className="flex items-start gap-2.5">
            <div className="p-1.5 rounded-lg bg-sky-600 text-white shrink-0 mt-0.5">
              <BellRing className="w-4 h-4" aria-hidden="true" />
            </div>
            <div className="space-y-0.5">
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-xs sm:text-sm font-bold text-sky-950">
                  تنبيه تحديث بيانات البرنامج
                </p>
                {formattedRecentUpdateTime && (
                  <span className="text-[11px] font-mono text-sky-800 tabular-nums">
                    ({formattedRecentUpdateTime.timeLabel})
                  </span>
                )}
              </div>
              <p className="text-xs text-sky-900 leading-relaxed">{recentDataUpdate.summary}</p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {onRefreshDataNow && (
              <button
                type="button"
                disabled={refreshingData}
                onClick={() => void handleRefreshHomeData()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-sky-700 hover:bg-sky-800 disabled:opacity-60 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${refreshingData ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                />
                <span>{refreshingData ? 'جاري التحديث...' : 'تحديث الآن'}</span>
              </button>
            )}
            {onDismissDataUpdate && (
              <button
                type="button"
                onClick={onDismissDataUpdate}
                aria-label="إخفاء تنبيه التحديث"
                className="px-2.5 py-1.5 text-xs font-medium text-sky-800 hover:bg-sky-100 rounded-lg transition-colors cursor-pointer"
              >
                إخفاء
              </button>
            )}
          </div>
        </div>
      )}

      {/* Actionable Attention Bar ("مطلوب منك الآن") matching Screenshot 2 */}
      {(stats.todayWaiting > 0 || stats.unpaidBookings > 0) && (
        <div className="bg-white border border-[#D8E5E1] rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-8 h-8 rounded-xl bg-[#E9F3F0] text-[#155E53] flex items-center justify-center shrink-0">
              <BellRing className="w-4 h-4" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-bold text-[#12433C]">
                مطلوب منك الآن ·{' '}
                {stats.todayWaiting > 0
                  ? `${stats.todayWaiting} مريض في انتظار الكشف اليوم`
                  : `${stats.unpaidBookings} حجز بانتظار تأكيد الدفع`}
              </p>
              <p className="text-[11px] text-slate-500 truncate">
                {stats.todayActive} موعد مسجل اليوم · {stats.openClinics} عيادة متاحة · {stats.availableRooms} غرفة جاهزة
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              if (stats.todayWaiting > 0) {
                setDateScope('today');
                setStatusFilter('confirmed');
              } else if (canViewAccounting && onOpenAccounting) {
                onOpenAccounting();
              } else {
                onOpenAppointments();
              }
            }}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-bold text-[#12433C] bg-[#E9F3F0] hover:bg-[#D7EBE5] border border-[#C6DFD7] rounded-xl transition-colors whitespace-nowrap cursor-pointer"
          >
            <span>فتح الآن</span>
          </button>
        </div>
      )}

      {/* Mediflow Mint-Sage Hero Card: "لوحة العيادة" */}
      <div className="bg-[#E9F3F0] border border-[#D0E4DD] rounded-2xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1">
            <h1
              className="font-display text-2xl sm:text-3xl font-extrabold text-[#0F3A34] tracking-tight"
              style={{ textWrap: 'balance' }}
            >
              لوحة العيادة
            </h1>
            <p className="text-xs sm:text-sm text-[#4A6862] tabular-nums">
              {formatIsoDateArabic(todayIso)} · متابعة اليوم والانتظار والحالات العاجلة من شاشة واحدة
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {canCreateBooking && (
              <button
                type="button"
                onClick={onStartBooking}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs sm:text-sm font-bold text-white bg-[#155E53] hover:bg-[#0F4A41] rounded-xl shadow-xs transition-colors whitespace-nowrap cursor-pointer"
              >
                <CalendarPlus className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>حجز موعد</span>
              </button>
            )}
            {canViewPatients && onOpenPatients && (
              <button
                type="button"
                onClick={onOpenPatients}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-semibold text-[#12433C] bg-white hover:bg-slate-50 border border-[#C6DFD7] rounded-xl transition-colors whitespace-nowrap cursor-pointer"
              >
                <Users className="w-4 h-4 text-[#155E53]" aria-hidden="true" />
                <span>ملفات المرضى</span>
              </button>
            )}
            {canViewAccounting && onOpenAccounting && (
              <button
                type="button"
                onClick={onOpenAccounting}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-semibold text-[#12433C] bg-white hover:bg-slate-50 border border-[#C6DFD7] rounded-xl transition-colors whitespace-nowrap cursor-pointer"
              >
                <Banknote className="w-4 h-4 text-[#155E53]" aria-hidden="true" />
                <span>الحسابات والخزنة</span>
              </button>
            )}
            <button
              type="button"
              onClick={onOpenPublicLink}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs sm:text-sm font-semibold text-[#12433C] bg-white hover:bg-slate-50 border border-[#C6DFD7] rounded-xl transition-colors whitespace-nowrap cursor-pointer"
            >
              <QrCode className="w-4 h-4 text-[#155E53]" aria-hidden="true" />
              <span>باركود الحجز</span>
            </button>
          </div>
        </div>

        {/* Integrated Instant Search Bar */}
        <div className="bg-white border border-[#D4E3DE] rounded-xl p-1.5 flex items-center gap-2">
          <Search className="w-4 h-4 text-slate-400 mr-2 shrink-0" aria-hidden="true" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="اسم المريض، رقم الموبايل، العيادة، أو كود الحجز..."
            className="flex-1 bg-transparent py-1.5 px-2 text-xs sm:text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="px-2.5 py-1 text-xs text-slate-500 hover:text-slate-800 cursor-pointer"
            >
              مسح
            </button>
          )}
          <button
            type="button"
            onClick={onOpenAppointments}
            className="px-4 py-1.5 text-xs font-bold text-[#12433C] bg-[#E9F3F0] hover:bg-[#D7EBE5] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
          >
            سجل المواعيد
          </button>
        </div>
      </div>

      {/* "تحتاج مراجعة" 4-Card Strip with Signature Gold Frame matching Screenshot 2 */}
      <div className="bg-white border border-[#DCE5E2] rounded-2xl p-4 sm:p-5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-display text-sm sm:text-base font-extrabold text-[#0F3A34] flex items-center gap-2">
            <BellRing className="w-4 h-4 text-[#C8A44D]" aria-hidden="true" />
            <span>تحتاج مراجعة ومتابعة سريعة</span>
          </h2>
          <span className="text-[11px] text-slate-500 tabular-nums">
            إجمالي الحجوزات المسجلة: {bookings.length}
          </span>
        </div>

        <div className="p-2.5 rounded-2xl border-2 border-[#C8A44D]/75 bg-[#FCFDFC] grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
          {/* Card 1: Waiting Today */}
          <button
            type="button"
            onClick={() => {
              setDateScope('today');
              setStatusFilter('confirmed');
            }}
            className="bg-white hover:bg-[#F5FAF8] border border-slate-200 rounded-xl p-3.5 text-right flex items-center justify-between gap-3 transition-colors cursor-pointer"
          >
            <div className="space-y-0.5 min-w-0">
              <p className="text-xs font-bold text-slate-900 truncate">حالات بانتظار الكشف اليوم</p>
              <p className="text-[11px] text-slate-500 truncate">اضغط لعرض قائمة الانتظار</p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <span className="min-w-[28px] h-7 px-2 rounded-lg bg-[#E9F3F0] text-[#12433C] font-bold text-xs inline-flex items-center justify-center tabular-nums">
                {stats.todayWaiting}
              </span>
              <ChevronLeft className="w-4 h-4 text-slate-400" aria-hidden="true" />
            </div>
          </button>

          {/* Card 2: Pending Payment Confirmation */}
          <button
            type="button"
            onClick={() => {
              if (canViewAccounting && onOpenAccounting) {
                onOpenAccounting();
              } else {
                onOpenAppointments();
              }
            }}
            className="bg-white hover:bg-[#F5FAF8] border border-slate-200 rounded-xl p-3.5 text-right flex items-center justify-between gap-3 transition-colors cursor-pointer"
          >
            <div className="space-y-0.5 min-w-0">
              <p className="text-xs font-bold text-slate-900 truncate">بانتظار تأكيد الدفع</p>
              <p className="text-[11px] text-slate-500 truncate">حجوزات غير مؤكدة بالحسابات</p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <span className="min-w-[28px] h-7 px-2 rounded-lg bg-amber-50 text-amber-800 border border-amber-200 font-bold text-xs inline-flex items-center justify-center tabular-nums">
                {stats.unpaidBookings}
              </span>
              <ChevronLeft className="w-4 h-4 text-slate-400" aria-hidden="true" />
            </div>
          </button>

          {/* Card 3: Lab Orders Pending */}
          <button
            type="button"
            onClick={() => {
              if (onOpenLabOrders) {
                onOpenLabOrders();
              } else {
                onOpenAppointments();
              }
            }}
            className="bg-white hover:bg-[#F5FAF8] border border-slate-200 rounded-xl p-3.5 text-right flex items-center justify-between gap-3 transition-colors cursor-pointer"
          >
            <div className="space-y-0.5 min-w-0">
              <p className="text-xs font-bold text-slate-900 truncate">طلبات تحاليل قيد التجهيز</p>
              <p className="text-[11px] text-slate-500 truncate flex items-center gap-1">
                <FlaskConical className="w-3 h-3 text-[#155E53]" aria-hidden="true" />
                <span>قسم المعمل</span>
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <span className="min-w-[28px] h-7 px-2 rounded-lg bg-sky-50 text-sky-800 border border-sky-200 font-bold text-xs inline-flex items-center justify-center tabular-nums">
                {pendingLabOrdersCount}
              </span>
              <ChevronLeft className="w-4 h-4 text-slate-400" aria-hidden="true" />
            </div>
          </button>

          {/* Card 4: Available Rooms or Open Inquiries */}
          <button
            type="button"
            onClick={() => {
              if (openInquiriesCount > 0 && canManageComplaints && onOpenComplaints) {
                onOpenComplaints();
              } else if (canManageRooms) {
                onOpenRooms();
              }
            }}
            className="bg-white hover:bg-[#F5FAF8] border border-slate-200 rounded-xl p-3.5 text-right flex items-center justify-between gap-3 transition-colors cursor-pointer"
          >
            <div className="space-y-0.5 min-w-0">
              <p className="text-xs font-bold text-slate-900 truncate">
                {openInquiriesCount > 0 && canManageComplaints
                  ? 'شكاوى واستفسارات مفتوحة'
                  : 'غرف المركز المتاحة'}
              </p>
              <p className="text-[11px] text-slate-500 truncate flex items-center gap-1">
                {openInquiriesCount > 0 && canManageComplaints ? (
                  <>
                    <MessageSquareText className="w-3 h-3 text-amber-700" aria-hidden="true" />
                    <span>تحتاج متابعة</span>
                  </>
                ) : (
                  <>
                    <BedDouble className="w-3 h-3 text-[#155E53]" aria-hidden="true" />
                    <span>من إجمالي {stats.totalRooms} غرفة</span>
                  </>
                )}
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <span className="min-w-[28px] h-7 px-2 rounded-lg bg-[#E9F3F0] text-[#12433C] font-bold text-xs inline-flex items-center justify-center tabular-nums">
                {openInquiriesCount > 0 && canManageComplaints
                  ? openInquiriesCount
                  : stats.availableRooms}
              </span>
              <ChevronLeft className="w-4 h-4 text-slate-400" aria-hidden="true" />
            </div>
          </button>
        </div>
      </div>

      {/* Live Appointments Queue Card */}
      <div className="bg-white border border-[#DCE5E2] rounded-2xl overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#E9F3F0] text-[#155E53] flex items-center justify-center shrink-0">
              <CalendarDays className="w-4 h-4" aria-hidden="true" />
            </div>
            <div>
              <h2 className="font-display text-base sm:text-lg font-extrabold text-[#0F3A34]">
                {dateScope === 'today'
                  ? 'مواعيد اليوم'
                  : dateScope === 'upcoming'
                  ? 'المواعيد القادمة'
                  : 'جميع المواعيد'}
              </h2>
              <p className="text-xs text-slate-500 tabular-nums">
                {scopedBookings.length} موعد معروض · {stats.todayCompleted} مكتمل اليوم
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={clinicFilter}
              onChange={(e) => setClinicFilter(e.target.value)}
              aria-label="تصفية حسب العيادة"
              className="px-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-xl text-slate-700 focus:outline-none focus:ring-2 focus:ring-[#155E53] cursor-pointer"
            >
              <option value="all">كل العيادات</option>
              {clinics.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>

            <div className="inline-flex items-center gap-1 p-1 bg-[#EFF4F2] rounded-xl">
              {(
                [
                  { id: 'today', label: 'اليوم' },
                  { id: 'upcoming', label: 'القادمة' },
                  { id: 'all', label: 'الكل' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setDateScope(tab.id)}
                  className={`px-3 py-1 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    dateScope === tab.id
                      ? 'bg-white text-[#12433C] shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="inline-flex items-center gap-1 p-1 bg-[#EFF4F2] rounded-xl">
              {(
                [
                  { id: 'all', label: 'الكل' },
                  { id: 'confirmed', label: 'في الانتظار' },
                  { id: 'completed', label: 'تم الحضور' },
                  { id: 'cancelled', label: 'ملغي' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setStatusFilter(tab.id)}
                  className={`px-3 py-1 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    statusFilter === tab.id
                      ? 'bg-white text-[#12433C] shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {actionError && (
          <div
            role="alert"
            className="mx-5 mt-4 px-4 py-2.5 rounded-xl bg-rose-50 border border-rose-200 text-xs sm:text-sm text-rose-800 flex items-center justify-between gap-2"
          >
            <span>{actionError}</span>
            <button
              type="button"
              onClick={() => setActionError('')}
              className="text-rose-700 hover:text-rose-900 cursor-pointer"
              aria-label="إغلاق التنبيه"
            >
              <X className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        )}

        <div className="divide-y divide-slate-100">
          {loading ? (
            <div className="px-6 py-6 space-y-4">
              {[1, 2, 3, 4].map((row) => (
                <div
                  key={row}
                  className="flex items-center justify-between gap-4 py-2 animate-pulse"
                >
                  <div className="flex items-center gap-3.5">
                    <div className="w-10 h-10 rounded-full bg-slate-200" />
                    <div className="space-y-2">
                      <div className="h-3.5 w-36 bg-slate-200 rounded" />
                      <div className="h-2.5 w-24 bg-slate-100 rounded" />
                    </div>
                  </div>
                  <div className="h-7 w-24 bg-slate-100 rounded-lg" />
                  <div className="h-4 w-16 bg-slate-200 rounded" />
                </div>
              ))}
            </div>
          ) : scopedBookings.length === 0 ? (
            <div className="px-6 py-14 text-center space-y-3.5">
              <p className="font-display text-lg font-bold text-slate-800">
                {dateScope === 'today'
                  ? 'لا توجد مواعيد مسجلة لليوم حتى الآن'
                  : 'لا توجد مواعيد مطابقة للبحث'}
              </p>
              <p className="text-sm text-slate-500 max-w-md mx-auto">
                {dateScope === 'today' && bookings.length > 0
                  ? 'يمكنك إضافة حجز جديد ليوم اليوم أو استعراض كل المواعيد المسجلة.'
                  : 'ابدأ بإضافة حجز جديد ليظهر هنا مباشرة مع حالة المريض وموعد الكشف.'}
              </p>
              <div className="flex flex-wrap items-center justify-center gap-2.5 pt-2">
                {canCreateBooking && (
                  <button
                    type="button"
                    onClick={onStartBooking}
                    className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-[#155E53] hover:bg-[#0F4A41] rounded-xl transition-colors cursor-pointer"
                  >
                    <CalendarPlus className="w-4 h-4" aria-hidden="true" />
                    <span>إضافة حجز جديد</span>
                  </button>
                )}
                {dateScope === 'today' && bookings.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setDateScope('all')}
                    className="px-4 py-2.5 text-sm font-semibold text-[#12433C] bg-[#E9F3F0] hover:bg-[#D7EBE5] border border-[#C6DFD7] rounded-xl transition-colors cursor-pointer"
                  >
                    عرض جميع المواعيد ({bookings.length})
                  </button>
                )}
              </div>
            </div>
          ) : (
            scopedBookings.slice(0, 25).map((booking, idx) => {
              const isCalled = latestCalledPatient?.bookingId === booking.id;
              const statusUI = getStatusDisplay(booking, isCalled);
              const isBusy = busyId === booking.id;

              return (
                <div
                  key={booking.id}
                  className="px-5 py-3.5 hover:bg-[#F7FAF9] transition-colors"
                >
                  <div className="grid grid-cols-1 md:grid-cols-12 items-center gap-3">
                    {/* Right Column: Avatar + Patient */}
                    <div className="md:col-span-4 flex items-center gap-3 min-w-0">
                      <PatientAvatar
                        name={booking.patientName}
                        index={idx}
                        gender={booking.patientGender}
                      />
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <p className="font-display text-sm font-bold text-slate-900 truncate">
                            {booking.patientName}
                          </p>
                          {typeof booking.queueNumber === 'number' && (
                            <span className="text-xs font-mono font-semibold text-[#155E53] tabular-nums shrink-0">
                              #{booking.queueNumber}
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-slate-500 truncate">
                          {booking.visitType} · {booking.clinicName}
                        </p>
                      </div>
                    </div>

                    {/* Status + Payment Tag */}
                    <div className="md:col-span-3 flex flex-wrap items-center md:justify-center gap-1.5">
                      <span
                        className={`inline-flex items-center justify-center px-2.5 py-1 rounded-lg text-[11px] font-bold whitespace-nowrap ${statusUI.className}`}
                      >
                        {statusUI.label}
                      </span>
                      {booking.status !== 'cancelled' && (
                        <span
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-[11px] font-bold whitespace-nowrap ${
                            (booking.paidAmount ?? 0) > 0
                              ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                              : 'bg-amber-50 text-amber-800 border-amber-200'
                          }`}
                        >
                          {(booking.paidAmount ?? 0) > 0 ? (
                            <>
                              <span>تم تأكيد الدفع من خلال الحسابات</span>
                              <span className="text-emerald-950 font-extrabold tabular-nums">
                                · {(booking.paidAmount ?? 0).toLocaleString('en-US', { maximumFractionDigits: 2 })} ج.م
                              </span>
                            </>
                          ) : (
                            'بانتظار الدفع بالحسابات'
                          )}
                        </span>
                      )}
                    </div>

                    {/* Actions */}
                    <div className="md:col-span-3 flex flex-wrap items-center md:justify-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => onOpenTicket(booking)}
                        title="عرض وطباعة تذكرة الباركود"
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-[#12433C] bg-[#EFF5F3] hover:bg-[#E1EDE9] rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                      >
                        <QrCode className="w-3.5 h-3.5 text-[#155E53]" aria-hidden="true" />
                        <span>التذكرة</span>
                      </button>

                      {booking.status === 'confirmed' && canCallPatient && onCallPatient && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleQuickCall(booking)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-sky-800 bg-sky-50 hover:bg-sky-100 border border-sky-200 rounded-lg transition-colors whitespace-nowrap cursor-pointer disabled:opacity-50"
                        >
                          <BellRing className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>نداء</span>
                        </button>
                      )}

                      {booking.status === 'confirmed' && canCompleteVisit && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleQuickStatus(booking.id, 'completed')}
                          title="تسجيل إتمام الكشف"
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-lg transition-colors whitespace-nowrap cursor-pointer disabled:opacity-50"
                        >
                          <Check className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>تم الكشف</span>
                        </button>
                      )}

                      {booking.status === 'confirmed' && canCancelBooking && (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleQuickStatus(booking.id, 'cancelled')}
                          title="إلغاء الموعد"
                          aria-label={`إلغاء موعد ${booking.patientName}`}
                          className="p-1.5 text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded-lg transition-colors cursor-pointer disabled:opacity-50"
                        >
                          <X className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      )}
                    </div>

                    {/* Time & Reference */}
                    <div className="md:col-span-2 flex md:flex-col items-center md:items-end justify-between md:justify-center text-left">
                      <span className="font-display text-sm sm:text-base font-bold text-[#0F3A34] tabular-nums whitespace-nowrap">
                        {booking.timeSlot}
                      </span>
                      <span className="text-[11px] font-mono text-slate-400 tabular-nums">
                        {dateScope === 'today' ? booking.referenceCode : booking.date}
                      </span>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {scopedBookings.length > 25 && (
          <div className="px-5 py-3 border-t border-slate-100 bg-[#F8FBFA] text-center">
            <button
              type="button"
              onClick={onOpenAppointments}
              className="text-xs sm:text-sm font-semibold text-[#155E53] hover:text-[#0F3A34] transition-colors cursor-pointer"
            >
              عرض السجل الكامل ({scopedBookings.length} موعد) ←
            </button>
          </div>
        )}
      </div>
    </section>
  );
}
