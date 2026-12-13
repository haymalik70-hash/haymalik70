import type {
  AuthActor,
  RolePermissionKey,
  RolePermissionsMap,
  RolePermissionsSet,
  UserPermissionRole,
} from '../types.ts';

export const ROLE_PERMISSION_KEYS: RolePermissionKey[] = [
  'viewAppointments',
  'createBooking',
  'completeVisit',
  'cancelOrDeleteBooking',
  'callPatient',
  'manageRooms',
  'viewAccounting',
  'manageTreasury',
  'viewInventory',
  'manageInventory',
  'viewReports',
  'manageComplaints',
];

export const USER_PERMISSION_ROLES: {
  role: UserPermissionRole;
  label: string;
  badge: string;
  description: string;
}[] = [
  {
    role: 'secretary',
    label: 'السكرتيرة والاستقبال',
    badge: 'محطة السكرتيرة',
    description: 'مسئول استقبال المرضى وتسجيل الحجوزات والغرف والمخزون اليومي',
  },
  {
    role: 'doctor',
    label: 'الطبيب والعيادات',
    badge: 'محطة الطبيب',
    description: 'الطبيب المعالج ونداء المرضى وإتمام الكشوفات الطبية',
  },
  {
    role: 'lab',
    label: 'المعمل والتحاليل',
    badge: 'محطة المعمل',
    description: 'مسئول قسم المعمل واستقبال طلبات التحاليل وإعداد وتسليم النتائج',
  },
  {
    role: 'accounting',
    label: 'الحسابات والخزنة',
    badge: 'محطة الحسابات',
    description: 'مسئول التحصيل المالي ومتابعة الخزنة والمصروفات ومراجعة المخزون',
  },
  {
    role: 'inventory',
    label: 'المخزن والمستلزمات',
    badge: 'محطة المخزن',
    description: 'مسئول متابعة المخزون الطبي وصرف وتوريد المستلزمات وتنبيهات الصلاحية',
  },
  {
    role: 'editor',
    label: 'المحررون المعتمدون',
    badge: 'حسابات المحررين',
    description: 'الموظفون المسجلون بأسماء وأرقام سرية فردية في قائمة المحررين',
  },
];

export const ROLE_PERMISSION_DEFINITIONS: {
  key: RolePermissionKey;
  label: string;
  description: string;
  group: 'appointments' | 'clinic' | 'finance' | 'inventory';
}[] = [
  {
    key: 'viewAppointments',
    label: 'عرض سجل المواعيد',
    description: 'الاطلاع على مواعيد اليوم وسجل الحجوزات والاستعلام برقم التليفون',
    group: 'appointments',
  },
  {
    key: 'createBooking',
    label: 'إضافة حجز جديد',
    description: 'تسجيل مواعيد جديدة للمرضى وإصدار التذكرة والباركود',
    group: 'appointments',
  },
  {
    key: 'completeVisit',
    label: 'إتمام الكشف الطبي',
    description: 'تحويل حالة الحجز إلى مكتمل بعد الكشف أو التحصيل',
    group: 'appointments',
  },
  {
    key: 'cancelOrDeleteBooking',
    label: 'إلغاء أو حذف الحجوزات',
    description: 'إلغاء المواعيد القائمة أو حذف السجلات من الجدول',
    group: 'appointments',
  },
  {
    key: 'callPatient',
    label: 'نداء المرضى بالعيادة',
    description: 'إرسال تنبيه صوتي وشاشي للمريض التالي على شبكة العيادة',
    group: 'clinic',
  },
  {
    key: 'manageRooms',
    label: 'إدارة غرف المركز',
    description: 'تسكين المرضى بالغرف ومتابعة حالة الإشغال وتقارير الغرف',
    group: 'clinic',
  },
  {
    key: 'manageComplaints',
    label: 'متابعة الشكاوى والرد عليها',
    description: 'قراءة شكاوى واستفسارات المرضى وتسجيل رد الإدارة أو إغلاقها',
    group: 'clinic',
  },
  {
    key: 'viewReports',
    label: 'عرض وطباعة التقارير',
    description: 'الاطلاع على تقارير الكشوفات والمرضى وتصدير البيانات',
    group: 'clinic',
  },
  {
    key: 'viewAccounting',
    label: 'شاشة الحسابات والتحصيل',
    description: 'الاطلاع على دفاتر التحصيل المالي وتسجيل مبالغ الكشوفات',
    group: 'finance',
  },
  {
    key: 'manageTreasury',
    label: 'متابعة الخزنة والمصروفات',
    description: 'تسجيل المصروفات والتوريدات النقدية ومراجعة رصيد الخزنة',
    group: 'finance',
  },
  {
    key: 'viewInventory',
    label: 'عرض المخزون والمستلزمات',
    description: 'استعراض أصناف المخزون الطبي وتنبيهات النواقص والصلاحية',
    group: 'inventory',
  },
  {
    key: 'manageInventory',
    label: 'تعديل وحركة المخزون',
    description: 'إضافة أصناف جديدة وصرف وتوريد الكميات أو حذف الأصناف',
    group: 'inventory',
  },
];

export const DEFAULT_ROLE_PERMISSIONS: RolePermissionsMap = {
  secretary: {
    viewAppointments: true,
    createBooking: true,
    completeVisit: true,
    cancelOrDeleteBooking: true,
    callPatient: false,
    manageRooms: true,
    viewAccounting: false,
    manageTreasury: false,
    viewInventory: true,
    manageInventory: true,
    viewReports: true,
    manageComplaints: true,
  },
  doctor: {
    viewAppointments: true,
    createBooking: false,
    completeVisit: true,
    cancelOrDeleteBooking: false,
    callPatient: true,
    manageRooms: false,
    viewAccounting: false,
    manageTreasury: false,
    viewInventory: true,
    manageInventory: false,
    viewReports: true,
    manageComplaints: false,
  },
  lab: {
    viewAppointments: true,
    createBooking: false,
    completeVisit: false,
    cancelOrDeleteBooking: false,
    callPatient: false,
    manageRooms: false,
    viewAccounting: false,
    manageTreasury: false,
    viewInventory: false,
    manageInventory: false,
    viewReports: true,
    manageComplaints: false,
  },
  accounting: {
    viewAppointments: true,
    createBooking: false,
    completeVisit: true,
    cancelOrDeleteBooking: false,
    callPatient: false,
    manageRooms: false,
    viewAccounting: true,
    manageTreasury: true,
    viewInventory: true,
    manageInventory: true,
    viewReports: true,
    manageComplaints: false,
  },
  inventory: {
    viewAppointments: false,
    createBooking: false,
    completeVisit: false,
    cancelOrDeleteBooking: false,
    callPatient: false,
    manageRooms: false,
    viewAccounting: false,
    manageTreasury: false,
    viewInventory: true,
    manageInventory: true,
    viewReports: true,
    manageComplaints: false,
  },
  editor: {
    viewAppointments: true,
    createBooking: true,
    completeVisit: true,
    cancelOrDeleteBooking: true,
    callPatient: false,
    manageRooms: true,
    viewAccounting: false,
    manageTreasury: false,
    viewInventory: false,
    manageInventory: false,
    viewReports: true,
    manageComplaints: true,
  },
};

function sanitizeRoleSet(
  raw: unknown,
  fallback: RolePermissionsSet
): RolePermissionsSet {
  const src = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  return {
    viewAppointments:
      typeof src.viewAppointments === 'boolean' ? src.viewAppointments : fallback.viewAppointments,
    createBooking:
      typeof src.createBooking === 'boolean' ? src.createBooking : fallback.createBooking,
    completeVisit:
      typeof src.completeVisit === 'boolean' ? src.completeVisit : fallback.completeVisit,
    cancelOrDeleteBooking:
      typeof src.cancelOrDeleteBooking === 'boolean'
        ? src.cancelOrDeleteBooking
        : fallback.cancelOrDeleteBooking,
    callPatient: typeof src.callPatient === 'boolean' ? src.callPatient : fallback.callPatient,
    manageRooms: typeof src.manageRooms === 'boolean' ? src.manageRooms : fallback.manageRooms,
    viewAccounting:
      typeof src.viewAccounting === 'boolean' ? src.viewAccounting : fallback.viewAccounting,
    manageTreasury:
      typeof src.manageTreasury === 'boolean' ? src.manageTreasury : fallback.manageTreasury,
    viewInventory:
      typeof src.viewInventory === 'boolean' ? src.viewInventory : fallback.viewInventory,
    manageInventory:
      typeof src.manageInventory === 'boolean' ? src.manageInventory : fallback.manageInventory,
    viewReports: typeof src.viewReports === 'boolean' ? src.viewReports : fallback.viewReports,
    manageComplaints:
      typeof src.manageComplaints === 'boolean' ? src.manageComplaints : fallback.manageComplaints,
  };
}

export function sanitizeRolePermissionsMap(raw: unknown): RolePermissionsMap {
  const src = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  return {
    secretary: sanitizeRoleSet(src.secretary, DEFAULT_ROLE_PERMISSIONS.secretary),
    doctor: sanitizeRoleSet(src.doctor, DEFAULT_ROLE_PERMISSIONS.doctor),
    lab: sanitizeRoleSet(src.lab, DEFAULT_ROLE_PERMISSIONS.lab),
    accounting: sanitizeRoleSet(src.accounting, DEFAULT_ROLE_PERMISSIONS.accounting),
    inventory: sanitizeRoleSet(src.inventory, DEFAULT_ROLE_PERMISSIONS.inventory),
    editor: sanitizeRoleSet(src.editor, DEFAULT_ROLE_PERMISSIONS.editor),
  };
}

export function cloneRolePermissionsMap(map: RolePermissionsMap): RolePermissionsMap {
  return sanitizeRolePermissionsMap(map);
}

export function resolvePermissionRoleForActor(
  actor: AuthActor | null | undefined
): UserPermissionRole | 'admin_full' {
  if (!actor) return 'secretary';
  if (actor.role === 'editor') return 'editor';
  if (actor.stationLocked && actor.stationRole && actor.stationRole !== 'admin') {
    return actor.stationRole;
  }
  return 'admin_full';
}

export function hasActorPermission(
  actor: AuthActor | null | undefined,
  permission: RolePermissionKey,
  permissionsMap: RolePermissionsMap = DEFAULT_ROLE_PERMISSIONS
): boolean {
  if (!actor) return false;
  const resolved = resolvePermissionRoleForActor(actor);
  if (resolved === 'admin_full') return true;
  return Boolean(permissionsMap[resolved]?.[permission]);
}
