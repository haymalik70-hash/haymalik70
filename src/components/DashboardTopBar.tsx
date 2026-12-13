import { useMemo, useState } from 'react';
import {
  Building2,
  Lock,
  LockOpen,
  Megaphone,
  Menu,
  QrCode,
  Search,
  UserCheck,
  X,
} from 'lucide-react';
import type { AuthActor, Booking, StationRole } from '../types.ts';
import { formatCairoDateTimeArabic } from '../utils/dates.ts';
import type { DashboardPageId } from './DashboardSidebar.tsx';
import { LiveClockDate } from './LiveClockDate.tsx';

interface DashboardTopBarProps {
  centerName: string;
  currentActor?: AuthActor | null;
  stationRole: StationRole;
  stationLocked: boolean;
  bookingPageLocked: boolean;
  togglingBookingLock: boolean;
  canCreateBooking?: boolean;
  activePage?: DashboardPageId;
  bookings?: Booking[];
  onSelectPage?: (page: DashboardPageId) => void;
  onSelectBookingTicket?: (booking: Booking) => void;
  onToggleMobileMenu: () => void;
  onToggleBookingLock: () => void;
  onOpenNotices: () => void;
  onOpenPublicLink: () => void;
  onJumpToBooking: () => void;
}

function getStationLabel(stationRole: StationRole): string {
  switch (stationRole) {
    case 'secretary':
      return 'السكرتيرة';
    case 'doctor':
      return 'الطبيب';
    case 'lab':
      return 'المعمل';
    case 'accounting':
      return 'الحسابات';
    case 'inventory':
      return 'المخزن';
    default:
      return '';
  }
}

const PAGE_BREADCRUMB: Record<DashboardPageId, { section: string; title: string }> = {
  home: { section: 'العمل اليومي', title: 'لوحة العيادة' },
  appointments: { section: 'الاستقبال والمواعيد', title: 'المواعيد' },
  patients: { section: 'الاستقبال والمواعيد', title: 'ملفات المرضى' },
  booking: { section: 'الاستقبال والمواعيد', title: 'حجز موعد جديد' },
  'doctor-station': { section: 'الإدارة الطبية', title: 'الكشف والفحص' },
  'accounting-station': { section: 'الإدارة المالية', title: 'الحسابات والخزنة' },
  rooms: { section: 'الإدارة والتشغيل', title: 'غرف المركز' },
  inventory: { section: 'الإدارة والتشغيل', title: 'المخزون والمستلزمات' },
  reports: { section: 'التقارير', title: 'مركز التقارير' },
  doctors: { section: 'السجلات والبيانات', title: 'الدكاترة والأطباء' },
  employees: { section: 'السجلات والبيانات', title: 'شؤون الموظفين' },
  medications: { section: 'الإدارة الطبية', title: 'أدوية للروشتات' },
  'lab-orders': { section: 'المعمل', title: 'طلبات التحاليل' },
  'phone-lookup': { section: 'الاستعلام', title: 'الاستعلام برقم التليفون' },
  'phone-cancel': { section: 'الاستقبال والمواعيد', title: 'إلغاء الكشف' },
  complaints: { section: 'التواصل', title: 'الشكاوى والاستفسارات' },
};

export function DashboardTopBar({
  centerName,
  currentActor,
  stationRole,
  stationLocked,
  bookingPageLocked,
  togglingBookingLock,
  canCreateBooking,
  activePage = 'home',
  bookings = [],
  onSelectPage,
  onSelectBookingTicket,
  onToggleMobileMenu,
  onToggleBookingLock,
  onOpenNotices,
  onOpenPublicLink,
  onJumpToBooking,
}: DashboardTopBarProps) {
  const [globalQuery, setGlobalQuery] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);

  const showQuickBook =
    typeof canCreateBooking === 'boolean'
      ? canCreateBooking
      : stationRole !== 'doctor' &&
        stationRole !== 'lab' &&
        stationRole !== 'accounting' &&
        stationRole !== 'inventory';
  const stationLabel = getStationLabel(stationRole);
  const editorLoginInfo =
    currentActor?.role === 'editor'
      ? formatCairoDateTimeArabic(currentActor.loginAt)
      : null;

  const pageMeta = PAGE_BREADCRUMB[activePage] ?? PAGE_BREADCRUMB.home;

  const quickMatches = useMemo(() => {
    const q = globalQuery.trim().toLowerCase();
    if (!q || q.length < 2) return [];
    return bookings
      .filter(
        (b) =>
          b.patientName.toLowerCase().includes(q) ||
          b.patientPhone.toLowerCase().includes(q) ||
          b.referenceCode.toLowerCase().includes(q) ||
          b.clinicName.toLowerCase().includes(q)
      )
      .slice(0, 6);
  }, [globalQuery, bookings]);

  return (
    <header className="no-print-chrome bg-[#12433C] border-b border-[#1D5A50]/60 px-3 sm:px-5 py-2.5 flex items-center justify-between gap-3 text-white">
      {/* Right Side (RTL): Mobile Menu + Page Breadcrumb + Branch Tag */}
      <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
        <button
          type="button"
          onClick={onToggleMobileMenu}
          aria-label="فتح القائمة الجانبية"
          className="lg:hidden p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white transition-colors cursor-pointer shrink-0"
        >
          <Menu className="w-5 h-5" aria-hidden="true" />
        </button>

        <div className="min-w-0 leading-tight">
          <p className="text-[10px] font-medium text-emerald-200/75 truncate hidden sm:block">
            {pageMeta.section}
          </p>
          <p className="font-display text-sm sm:text-base font-bold text-white truncate">
            {pageMeta.title}
          </p>
        </div>

        <div className="hidden xl:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-[#0D312C] border border-white/15 text-xs font-semibold text-emerald-50 whitespace-nowrap shrink-0">
          <Building2 className="w-3.5 h-3.5 text-[#7BE0CE] shrink-0" aria-hidden="true" />
          <span className="truncate max-w-[140px]">{centerName}</span>
        </div>

        {currentActor && (
          <div
            title={
              currentActor.role === 'editor'
                ? `المحرر المسجل حالياً: ${currentActor.name}${
                    currentActor.title ? ` (${currentActor.title})` : ''
                  }${stationLabel ? ` · ${stationLabel}` : ''}${
                    editorLoginInfo ? ` — وقت الدخول: ${editorLoginInfo.fullLabel}` : ''
                  }`
                : currentActor.stationLocked
                ? `المحطة الحالية: ${currentActor.name}`
                : `الحساب الحالي: الإدارة${stationLabel ? ` · ${stationLabel}` : ''}`
            }
            className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-white/10 border border-white/15 text-xs font-semibold text-emerald-50 whitespace-nowrap shrink-0"
          >
            <UserCheck className="w-3.5 h-3.5 text-[#7BE0CE] shrink-0" aria-hidden="true" />
            <span>
              {currentActor.role === 'editor'
                ? currentActor.name
                : currentActor.stationLocked
                ? currentActor.name
                : `الإدارة${stationLabel ? ` · ${stationLabel}` : ''}`}
            </span>
            {editorLoginInfo && (
              <span className="text-[11px] font-normal text-emerald-200/85 tabular-nums">
                ({editorLoginInfo.shortTimeLabel})
              </span>
            )}
          </div>
        )}
      </div>

      {/* Center: Global Search Input matching Mediflow Top Bar */}
      {bookings.length > 0 && (
        <div className="relative hidden md:block flex-1 max-w-xs">
          <Search
            className="w-3.5 h-3.5 text-emerald-800/70 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <input
            type="search"
            value={globalQuery}
            onFocus={() => setSearchFocused(true)}
            onBlur={() => window.setTimeout(() => setSearchFocused(false), 180)}
            onChange={(e) => setGlobalQuery(e.target.value)}
            placeholder="بحث في العيادة..."
            aria-label="بحث سريع في العيادة"
            className="w-full bg-white text-slate-900 placeholder:text-slate-400 rounded-xl pr-8 pl-7 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-[#7BE0CE]"
          />
          {globalQuery && (
            <button
              type="button"
              onClick={() => setGlobalQuery('')}
              aria-label="مسح البحث"
              className="absolute left-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}

          {searchFocused && quickMatches.length > 0 && (
            <div className="absolute right-0 left-0 top-full mt-1.5 bg-white border border-slate-200 rounded-xl shadow-xl overflow-hidden z-50 text-slate-900">
              <div className="px-3 py-1.5 bg-[#E9F3F0] border-b border-[#D0E4DD] text-[11px] font-bold text-[#12433C]">
                نتائج البحث السريع ({quickMatches.length})
              </div>
              <div className="divide-y divide-slate-100 max-h-64 overflow-y-auto">
                {quickMatches.map((b) => (
                  <button
                    key={b.id}
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      setGlobalQuery('');
                      if (onSelectBookingTicket) {
                        onSelectBookingTicket(b);
                      } else {
                        onSelectPage?.('appointments');
                      }
                    }}
                    className="w-full px-3 py-2 text-right hover:bg-[#F3F7F6] transition-colors flex items-center justify-between gap-2 cursor-pointer"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-slate-900 truncate">{b.patientName}</p>
                      <p className="text-[11px] text-slate-500 truncate">
                        {b.clinicName} · {b.date}
                      </p>
                    </div>
                    <span className="text-[11px] font-mono text-[#155E53] font-semibold tabular-nums shrink-0">
                      {b.referenceCode}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Left Side (RTL): Clock + Quick Actions */}
      <div className="flex items-center gap-2 shrink-0">
        <div className="hidden xl:block shrink-0">
          <LiveClockDate variant="dark" compact />
        </div>

        {!stationLocked && (
          <button
            type="button"
            disabled={togglingBookingLock}
            onClick={onToggleBookingLock}
            title={
              bookingPageLocked
                ? 'صفحة الحجز مقفولة حالياً للصيانة والتحديث — اضغط لفتحها'
                : 'قفل صفحة الحجز مؤقتاً أثناء تحديث البيانات أو أعمال الصيانة'
            }
            aria-label={bookingPageLocked ? 'فتح صفحة الحجز' : 'قفل صفحة الحجز'}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold rounded-xl border transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60 ${
              bookingPageLocked
                ? 'bg-rose-600 hover:bg-rose-700 text-white border-rose-500'
                : 'bg-[#0D312C] hover:bg-white/15 text-emerald-50 border-white/15'
            }`}
          >
            {bookingPageLocked ? (
              <>
                <LockOpen className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span className="hidden sm:inline">فتح الحجز</span>
              </>
            ) : (
              <>
                <Lock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span className="hidden sm:inline">قفل الحجز</span>
              </>
            )}
          </button>
        )}

        {!stationLocked && (
          <button
            type="button"
            onClick={onOpenNotices}
            title="رسائل تنويه صفحة الحجز"
            aria-label="رسائل تنويه"
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold text-amber-100 bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/30 rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Megaphone className="w-3.5 h-3.5 text-amber-300 shrink-0" aria-hidden="true" />
            <span className="hidden 2xl:inline">رسائل تنويه</span>
          </button>
        )}

        {!stationLocked && (
          <button
            type="button"
            onClick={onOpenPublicLink}
            title="روابط الويب المستقلة للبرنامج وبوابة المرضى"
            aria-label="روابط الويب المستقلة"
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold text-emerald-50 bg-[#0D312C] hover:bg-white/15 border border-white/15 rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <QrCode className="w-3.5 h-3.5 text-[#7BE0CE] shrink-0" aria-hidden="true" />
            <span className="hidden lg:inline">روابط الويب</span>
          </button>
        )}

        {showQuickBook && (
          <button
            type="button"
            onClick={onJumpToBooking}
            className="px-3.5 py-1.5 text-xs font-bold text-[#0F3A34] bg-[#7BE0CE] hover:bg-[#62D4C0] rounded-xl shadow-xs transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            + حجز موعد
          </button>
        )}
      </div>
    </header>
  );
}
