import {
  Banknote,
  BedDouble,
  CalendarDays,
  CalendarPlus,
  FileBarChart2,
  FlaskConical,
  Home,
  Lock,
  LogOut,
  MessageSquareText,
  Package,
  PhoneOff,
  Pill,
  Search,
  Settings,
  Stethoscope,
  UserCog,
  Users,
  X,
} from 'lucide-react';
import { DEFAULT_CENTER_LOGO } from '../data/clinics.ts';
import type { AuthActor, RolePermissionsMap, StationRole } from '../types.ts';
import { DEFAULT_ROLE_PERMISSIONS, hasActorPermission } from '../utils/permissions.ts';

export type DashboardPageId =
  | 'home'
  | 'appointments'
  | 'doctors'
  | 'employees'
  | 'medications'
  | 'booking'
  | 'doctor-station'
  | 'accounting-station'
  | 'inventory'
  | 'rooms'
  | 'patients'
  | 'lab-orders'
  | 'phone-lookup'
  | 'phone-cancel'
  | 'reports'
  | 'complaints';

interface DashboardSidebarProps {
  centerName: string;
  logoUrl?: string;
  currentActor?: AuthActor | null;
  rolePermissions?: RolePermissionsMap;
  stationRole: StationRole;
  stationLocked: boolean;
  activePage: DashboardPageId;
  openInquiriesCount: number;
  pendingLabOrdersCount?: number;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  onSelectPage: (page: DashboardPageId) => void;
  onOpenSettings: () => void;
  onLockApp: () => void;
}

interface SidebarNavItem {
  id: DashboardPageId;
  label: string;
  icon: typeof Home;
  badgeCount?: number;
  alwaysShowBadge?: boolean;
  locked?: boolean;
}

export function DashboardSidebar({
  centerName,
  logoUrl,
  currentActor,
  rolePermissions = DEFAULT_ROLE_PERMISSIONS,
  stationRole,
  stationLocked,
  activePage,
  openInquiriesCount,
  pendingLabOrdersCount = 0,
  mobileOpen,
  onCloseMobile,
  onSelectPage,
  onOpenSettings,
  onLockApp,
}: DashboardSidebarProps) {
  const canViewAppointments = hasActorPermission(
    currentActor,
    'viewAppointments',
    rolePermissions
  );
  const canCreateBooking = hasActorPermission(currentActor, 'createBooking', rolePermissions);
  const canCallPatient = hasActorPermission(currentActor, 'callPatient', rolePermissions);
  const canManageRooms = hasActorPermission(currentActor, 'manageRooms', rolePermissions);
  const canViewAccounting =
    hasActorPermission(currentActor, 'viewAccounting', rolePermissions) ||
    hasActorPermission(currentActor, 'manageTreasury', rolePermissions);
  const canViewInventory = hasActorPermission(currentActor, 'viewInventory', rolePermissions);
  const canCancelBooking = hasActorPermission(
    currentActor,
    'cancelOrDeleteBooking',
    rolePermissions
  );
  const canViewReports = hasActorPermission(currentActor, 'viewReports', rolePermissions);
  const canManageComplaints = hasActorPermission(
    currentActor,
    'manageComplaints',
    rolePermissions
  );

  const isEditorActor = currentActor?.role === 'editor';
  const isFullAdminActor = currentActor?.role === 'admin' && !currentActor?.stationLocked;
  const canOpenDoctorStation =
    !isEditorActor && (isFullAdminActor || (canCallPatient && stationRole === 'doctor'));
  const canOpenLabStation =
    !isEditorActor && (isFullAdminActor || stationRole === 'lab');
  const canOpenAccountingStation =
    !isEditorActor && (isFullAdminActor || (canViewAccounting && stationRole === 'accounting'));
  const canOpenInventoryStation =
    !isEditorActor && (isFullAdminActor || (canViewInventory && stationRole === 'inventory'));

  const mainItems: SidebarNavItem[] = [{ id: 'home', label: 'لوحة العيادة', icon: Home }];

  if (stationRole === 'lab') {
    mainItems.push({
      id: 'lab-orders',
      label: 'المعمل',
      icon: FlaskConical,
      badgeCount: pendingLabOrdersCount,
      alwaysShowBadge: true,
      locked: !canOpenLabStation,
    });
  }
  if (stationRole === 'accounting') {
    mainItems.push({
      id: 'accounting-station',
      label: 'الحسابات والخزنة',
      icon: Banknote,
      locked: !canOpenAccountingStation,
    });
  }
  if (stationRole === 'inventory') {
    mainItems.push({
      id: 'inventory',
      label: 'المخزون والمستلزمات',
      icon: Package,
      locked: !canOpenInventoryStation,
    });
  }

  if (canManageRooms) {
    mainItems.push({ id: 'rooms', label: 'غرف المركز', icon: BedDouble });
  }

  if (canViewAppointments) {
    mainItems.push({ id: 'appointments', label: 'المواعيد', icon: CalendarDays });
  }

  if (canCreateBooking) {
    mainItems.push({ id: 'booking', label: 'حجز موعد', icon: CalendarPlus });
  }

  if (
    canViewAppointments &&
    stationRole !== 'doctor' &&
    stationRole !== 'lab' &&
    stationRole !== 'accounting' &&
    stationRole !== 'inventory'
  ) {
    mainItems.push({
      id: 'phone-lookup',
      label: 'الاستعلام برقم التليفون',
      icon: Search,
    });
  }

  if (canCancelBooking) {
    mainItems.push({
      id: 'phone-cancel',
      label: 'إلغاء الكشف برقم التليفون',
      icon: PhoneOff,
    });
  }

  mainItems.push({
    id: 'doctor-station',
    label: 'الكشف والفحص',
    icon: Stethoscope,
    locked: !canOpenDoctorStation,
  });

  if (canViewReports) {
    mainItems.push({ id: 'reports', label: 'مركز التقارير', icon: FileBarChart2 });
  }

  if (stationRole !== 'accounting') {
    mainItems.push({
      id: 'accounting-station',
      label: 'الحسابات والخزنة',
      icon: Banknote,
      locked: !canOpenAccountingStation,
    });
  }

  if (stationRole !== 'inventory') {
    mainItems.push({
      id: 'inventory',
      label: 'المخزون والمستلزمات',
      icon: Package,
      locked: !canOpenInventoryStation,
    });
  }

  if (!stationLocked || stationRole === 'doctor') {
    mainItems.push({ id: 'medications', label: 'أدوية للروشتات', icon: Pill });
  }

  const dataItems: SidebarNavItem[] = [];

  if (canViewAppointments) {
    dataItems.push({ id: 'patients', label: 'ملفات المرضى', icon: Users });
  }

  if (!stationLocked || stationRole === 'secretary' || stationRole === 'doctor') {
    dataItems.push({ id: 'doctors', label: 'دكاترة', icon: Stethoscope });
  }

  if (!stationLocked || stationRole === 'secretary') {
    dataItems.push({ id: 'employees', label: 'الموظفين', icon: UserCog });
  }

  if (stationRole !== 'lab') {
    dataItems.push({
      id: 'lab-orders',
      label: 'المعمل',
      icon: FlaskConical,
      badgeCount: pendingLabOrdersCount,
      alwaysShowBadge: true,
      locked: !canOpenLabStation,
    });
  }

  if (canManageComplaints) {
    dataItems.push({
      id: 'complaints',
      label: 'الشكاوى والاستفسارات',
      icon: MessageSquareText,
      badgeCount: openInquiriesCount,
    });
  }

  function handleNavClick(page: DashboardPageId) {
    onSelectPage(page);
    onCloseMobile();
  }

  function renderNavButton(item: SidebarNavItem) {
    const Icon = item.icon;
    const isActive = activePage === item.id;
    const showBadge =
      typeof item.badgeCount === 'number' && (item.alwaysShowBadge || item.badgeCount > 0);
    return (
      <button
        key={item.id}
        type="button"
        onClick={() => handleNavClick(item.id)}
        aria-current={isActive ? 'page' : undefined}
        className={`w-full min-h-[40px] flex items-center justify-between gap-2.5 px-3 py-2 rounded-xl text-[13px] transition-all duration-150 whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300 ${
          isActive
            ? 'bg-[#19594F] text-white font-bold shadow-xs border border-[#2B7A6D]/80'
            : 'text-emerald-50/80 hover:text-white hover:bg-white/10 font-medium border border-transparent'
        }`}
      >
        <span className="flex items-center gap-2.5 min-w-0">
          <Icon
            className={`w-4 h-4 shrink-0 ${
              isActive
                ? 'text-[#7BE0CE]'
                : item.id === 'lab-orders'
                ? 'text-amber-300'
                : 'text-emerald-200/80'
            }`}
            aria-hidden="true"
          />
          <span className="truncate">{item.label}</span>
        </span>
        {item.locked ? (
          <Lock className="w-3.5 h-3.5 text-emerald-200/70 shrink-0" aria-label="مقفل" />
        ) : showBadge ? (
          <span className="min-w-[20px] h-5 px-1.5 inline-flex items-center justify-center text-[11px] font-bold bg-rose-600 text-white rounded-full tabular-nums leading-none shrink-0">
            {item.badgeCount}
          </span>
        ) : null}
      </button>
    );
  }

  const sidebarContent = (
    <div className="flex flex-col h-full py-4 px-3 text-white select-none">
      {/* Brand Card */}
      <div className="mb-4 px-2 pb-4 border-b border-white/10 flex items-center gap-3">
        <button
          type="button"
          onClick={() => handleNavClick('home')}
          className="w-11 h-11 rounded-xl bg-white p-1.5 shadow-sm flex items-center justify-center transition-transform duration-150 hover:scale-[1.03] cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300"
          title={centerName}
        >
          <img
            src={logoUrl || DEFAULT_CENTER_LOGO}
            onError={(e) => {
              e.currentTarget.src = DEFAULT_CENTER_LOGO;
            }}
            alt={`شعار ${centerName}`}
            className="w-full h-full object-contain"
          />
        </button>
        <div className="min-w-0">
          <p className="font-display text-xs sm:text-sm font-extrabold text-white leading-snug truncate">
            {centerName}
          </p>
          <p className="text-[11px] text-emerald-200/75 truncate">الفرع الرئيسي</p>
        </div>
      </div>

      {/* Main & Data Navigation Sections */}
      <nav aria-label="القائمة الرئيسية" className="flex-1 space-y-4 overflow-y-auto pr-0.5">
        <div className="space-y-1">
          <p className="px-3 text-[10px] font-bold tracking-wider text-emerald-200/60">
            العمل اليومي
          </p>
          <div className="space-y-1">{mainItems.map(renderNavButton)}</div>
        </div>

        {dataItems.length > 0 && (
          <div className="space-y-1 pt-2 border-t border-white/10">
            <p className="px-3 text-[10px] font-bold tracking-wider text-emerald-200/60">
              السجلات والأقسام
            </p>
            <div className="space-y-1">{dataItems.map(renderNavButton)}</div>
          </div>
        )}

        {!stationLocked && (
          <div className="pt-2 border-t border-white/10">
            <button
              type="button"
              onClick={() => {
                onCloseMobile();
                onOpenSettings();
              }}
              className="w-full min-h-[40px] flex items-center gap-2.5 px-3 py-2 rounded-xl text-[13px] font-medium text-emerald-50/80 hover:text-white hover:bg-white/10 transition-all duration-150 whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300"
            >
              <Settings className="w-4 h-4 shrink-0 text-emerald-200/80" aria-hidden="true" />
              <span className="truncate">الإعدادات</span>
            </button>
          </div>
        )}
      </nav>

      {/* Sidebar Bottom Logout */}
      <div className="pt-3 mt-3 border-t border-white/10">
        <button
          type="button"
          onClick={() => {
            onCloseMobile();
            onLockApp();
          }}
          className="w-full min-h-[40px] flex items-center gap-2.5 px-3 py-2 rounded-xl text-[13px] font-medium text-emerald-50/80 hover:text-white hover:bg-rose-500/20 transition-colors whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-400"
        >
          <LogOut className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>تسجيل الخروج</span>
        </button>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop Right Sidebar */}
      <aside className="no-print-chrome hidden lg:flex lg:w-64 lg:shrink-0 flex-col bg-[#0F3A34] border-l border-[#1B574E]/60">
        {sidebarContent}
      </aside>

      {/* Mobile Slide-over Drawer */}
      {mobileOpen && (
        <div
          className="no-print-chrome fixed inset-0 z-50 lg:hidden flex"
          role="dialog"
          aria-modal="true"
          aria-label="القائمة الجانبية"
        >
          <div
            className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs"
            onClick={onCloseMobile}
          />
          <aside className="relative z-10 w-72 max-w-[82vw] h-full bg-[#0F3A34] shadow-2xl flex flex-col">
            <button
              type="button"
              onClick={onCloseMobile}
              aria-label="إغلاق القائمة"
              className="absolute top-3 left-3 p-2 text-emerald-100 hover:text-white hover:bg-white/10 rounded-lg cursor-pointer"
            >
              <X className="w-5 h-5" aria-hidden="true" />
            </button>
            {sidebarContent}
          </aside>
        </div>
      )}
    </>
  );
}
