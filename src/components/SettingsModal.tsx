import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BedDouble,
  BellRing,
  CalendarDays,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  Globe,
  Image as ImageIcon,
  KeyRound,
  Lock,
  LockOpen,
  Network,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldCheck,
  Trash2,
  Upload,
  UserCheck,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import {
  DEFAULT_BOOKING_LOCK_MESSAGE,
  DEFAULT_CENTER_LOGO,
  DEFAULT_CLINIC_SECTIONS,
  DEFAULT_UPDATE_ALERT_MESSAGE,
} from '../data/clinics.ts';
import type { AppUpdatesController } from '../hooks/useAppUpdates.ts';
import type {
  AppSettings,
  AuthActor,
  Booking,
  Clinic,
  ClinicCategory,
  ClinicSectionOption,
  CustomBookingField,
  EditorAccount,
  EditorLoginRecord,
  PublicStationConfiguredMap,
  RolePermissionKey,
  RolePermissionsMap,
  Room,
  StationPasscodeRole,
  StationPasscodeStatusMap,
  UserPermissionRole,
  VisitTypeOption,
} from '../types.ts';
import { formatCairoDateTimeArabic, WEEKDAYS_ARABIC } from '../utils/dates.ts';
import {
  cloneRolePermissionsMap,
  DEFAULT_ROLE_PERMISSIONS,
  ROLE_PERMISSION_DEFINITIONS,
  USER_PERMISSION_ROLES,
} from '../utils/permissions.ts';
import { getStandaloneAppUrl } from '../utils/portalUrl.ts';
import { PWAInstallButton, PWAInstallCard } from './PWAInstallBanner.tsx';
import { SystemUpdatesTab } from './SystemUpdatesTab.tsx';

interface SettingsModalProps {
  clinics: Clinic[];
  settings: AppSettings;
  rooms: Room[];
  bookingsCount: number;
  bookings?: Booking[];
  authToken?: string | null;
  settingsToken?: string | null;
  currentActor?: AuthActor | null;
  managedByEnv?: boolean;
  settingsManagedByEnv?: boolean;
  onSaveConfig: (
    nextClinics: Clinic[],
    nextSettings: AppSettings,
    nextRooms?: Room[]
  ) => Promise<void>;
  onToggleClinicLock?: (clinicId: string, isClosed: boolean) => Promise<void>;
  onToggleRoomState?: (
    roomId: string,
    patch: { isLocked?: boolean; isBooked?: boolean }
  ) => Promise<void>;
  onResetDefaults: () => Promise<void>;
  onResetRoomsDefaults?: () => Promise<Room[]>;
  onClearAllBookings: () => Promise<void>;
  onChangePasscode?: (currentPasscode: string, newPasscode: string) => Promise<void>;
  onChangeSettingsPasscode?: (currentPasscode: string, newPasscode: string) => Promise<void>;
  onStationPasscodesChanged?: (next: PublicStationConfiguredMap) => void;
  rolePermissions?: RolePermissionsMap;
  onSaveRolePermissions?: (next: RolePermissionsMap) => Promise<void>;
  connectedStationsCount?: number;
  onOpenNetworkModal?: () => void;
  appUpdates?: AppUpdatesController;
  onBroadcastRefresh?: (message?: string) => Promise<void>;
  onToggleUpdateAlert?: (
    enabled: boolean,
    message?: string,
    autoOnData?: boolean
  ) => Promise<void>;
  onSessionExpired?: () => void;
  onSettingsExpired?: () => void;
  onLogout?: () => void;
  onClose: () => void;
}

const STATION_PASSCODE_META: {
  role: StationPasscodeRole;
  title: string;
  subtitle: string;
}[] = [
  {
    role: 'doctor',
    title: 'الرقم السري لجهاز الطبيب',
    subtitle: 'يسمح بدخول شاشة الطبيب ونداء المرضى وإتمام الكشوفات فقط',
  },
  {
    role: 'lab',
    title: 'الرقم السري لجهاز المعمل',
    subtitle: 'يسمح بدخول قسم المعمل وطلبات التحاليل وتسليم النتائج فقط',
  },
  {
    role: 'accounting',
    title: 'الرقم السري لجهاز الحسابات',
    subtitle: 'يسمح بدخول شاشة الحسابات والتحصيل والخزنة وتقارير الإيرادات فقط',
  },
  {
    role: 'inventory',
    title: 'الرقم السري لجهاز المخزن',
    subtitle: 'يسمح بدخول شاشة المخزون الطبي وصرف وتوريد المستلزمات فقط',
  },
];

type SettingsTab =
  | 'clinics'
  | 'rooms'
  | 'visit-types'
  | 'form-fields'
  | 'editors'
  | 'permissions'
  | 'account'
  | 'updates';

export function SettingsModal({
  clinics,
  settings,
  rooms,
  bookingsCount,
  bookings = [],
  authToken,
  settingsToken,
  currentActor,
  managedByEnv = false,
  settingsManagedByEnv = false,
  onSaveConfig,
  onToggleClinicLock,
  onToggleRoomState,
  onResetDefaults,
  onResetRoomsDefaults,
  onClearAllBookings,
  onChangePasscode,
  onChangeSettingsPasscode,
  onStationPasscodesChanged,
  rolePermissions = DEFAULT_ROLE_PERMISSIONS,
  onSaveRolePermissions,
  connectedStationsCount = 0,
  onOpenNetworkModal,
  appUpdates,
  onBroadcastRefresh,
  onToggleUpdateAlert,
  onSessionExpired,
  onSettingsExpired,
  onLogout,
  onClose,
}: SettingsModalProps) {
  const canManagePermissions = !currentActor?.stationLocked && currentActor?.role === 'admin';
  const [activeTab, setActiveTab] = useState<SettingsTab>('clinics');
  const [draftClinics, setDraftClinics] = useState<Clinic[]>(() =>
    clinics.map((c) => ({
      ...c,
      services: [...c.services],
      availableSlots: [...c.availableSlots],
      workingDays: c.workingDays ? [...c.workingDays] : undefined,
    }))
  );
  const [draftSettings, setDraftSettings] = useState<AppSettings>(() => ({
    ...settings,
    sections: (settings.sections && settings.sections.length > 0
      ? settings.sections
      : DEFAULT_CLINIC_SECTIONS
    ).map((s) => ({ ...s })),
    visitTypes: settings.visitTypes.map((v) => ({ ...v })),
    customFields: settings.customFields.map((f) => ({
      ...f,
      options: f.options ? [...f.options] : undefined,
    })),
  }));
  const [draftRooms, setDraftRooms] = useState<Room[]>(() =>
    rooms.map((r) => ({ ...r }))
  );
  const [roomSearch, setRoomSearch] = useState('');
  const [roomFilter, setRoomFilter] = useState<'all' | 'available' | 'booked' | 'locked'>('all');
  const [showAddRoom, setShowAddRoom] = useState(false);
  const [newRoomNumber, setNewRoomNumber] = useState('');
  const [newRoomPrice, setNewRoomPrice] = useState('0');
  const [newRoomNotes, setNewRoomNotes] = useState('');
  const [bulkPriceInput, setBulkPriceInput] = useState('');
  const [busyRoomId, setBusyRoomId] = useState<string | null>(null);
  const [roomNotice, setRoomNotice] = useState('');
  const [confirmResetRooms, setConfirmResetRooms] = useState(false);

  const [selectedEditClinicId, setSelectedEditClinicId] = useState<string>(
    clinics[0]?.id ?? ''
  );
  const [newServiceInput, setNewServiceInput] = useState('');
  const [newSlotInput, setNewSlotInput] = useState('');
  const [newSectionLabel, setNewSectionLabel] = useState('');
  const [sectionFilter, setSectionFilter] = useState<string>('all');

  // New clinic form state
  const [showAddClinic, setShowAddClinic] = useState(false);
  const [newClinicName, setNewClinicName] = useState('');
  const [newClinicFloor, setNewClinicFloor] = useState('الدور الأول');
  const [newClinicPhone, setNewClinicPhone] = useState('');
  const [newClinicCategory, setNewClinicCategory] = useState<ClinicCategory>(
    () =>
      (settings.sections && settings.sections.length > 0
        ? settings.sections
        : DEFAULT_CLINIC_SECTIONS)[0]?.id ?? 'medical-surgical'
  );
  const [newClinicDesc, setNewClinicDesc] = useState('');

  // New visit type state
  const [newVisitLabel, setNewVisitLabel] = useState('');
  const [newVisitNote, setNewVisitNote] = useState('');

  // New custom booking field state
  const [newFieldLabel, setNewFieldLabel] = useState('');
  const [newFieldType, setNewFieldType] = useState<'text' | 'number' | 'select'>('text');
  const [newFieldRequired, setNewFieldRequired] = useState(false);
  const [newFieldOptions, setNewFieldOptions] = useState('');

  const [saving, setSaving] = useState(false);
  const [togglingUpdateAlert, setTogglingUpdateAlert] = useState(false);
  const [updateAlertFeedback, setUpdateAlertFeedback] = useState('');
  const [togglingClinicId, setTogglingClinicId] = useState<string | null>(null);
  const [clinicToggleNotice, setClinicToggleNotice] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [confirmClearBookings, setConfirmClearBookings] = useState(false);
  const [confirmResetBookingsConfig, setConfirmResetBookingsConfig] = useState(false);
  const [copiedWebUrl, setCopiedWebUrl] = useState(false);
  const standaloneWebUrl = useMemo(() => getStandaloneAppUrl('/'), []);

  // Change secret passcode state
  const [currPasscode, setCurrPasscode] = useState('');
  const [nextPasscode, setNextPasscode] = useState('');
  const [confirmNextPasscode, setConfirmNextPasscode] = useState('');
  const [passcodeSaving, setPasscodeSaving] = useState(false);
  const [passcodeSuccess, setPasscodeSuccess] = useState('');

  // Change settings icon password state
  const [currSettingsPass, setCurrSettingsPass] = useState('');
  const [nextSettingsPass, setNextSettingsPass] = useState('');
  const [confirmNextSettingsPass, setConfirmNextSettingsPass] = useState('');
  const [settingsPassSaving, setSettingsPassSaving] = useState(false);
  const [settingsPassSuccess, setSettingsPassSuccess] = useState('');

  // Station passcodes management state (Secretary, Doctor, Accounting)
  const [stationPasscodes, setStationPasscodes] = useState<StationPasscodeStatusMap | null>(null);
  const [loadingStationPasscodes, setLoadingStationPasscodes] = useState(true);
  const [stationPasscodeError, setStationPasscodeError] = useState('');
  const [stationPasscodeNotice, setStationPasscodeNotice] = useState('');
  const [stationInputs, setStationInputs] = useState<Record<StationPasscodeRole, string>>({
    secretary: '',
    doctor: '',
    lab: '',
    accounting: '',
    inventory: '',
  });
  const [stationShowPass, setStationShowPass] = useState<Record<StationPasscodeRole, boolean>>({
    secretary: false,
    doctor: false,
    lab: false,
    accounting: false,
    inventory: false,
  });
  const [busyStationRole, setBusyStationRole] = useState<StationPasscodeRole | null>(null);

  // Editors management state
  const [editors, setEditors] = useState<EditorAccount[]>([]);
  const [editorLogins, setEditorLogins] = useState<EditorLoginRecord[]>([]);
  const [loginFilterEditorId, setLoginFilterEditorId] = useState<string>('all');
  const [loadingEditors, setLoadingEditors] = useState(true);
  const [editorsError, setEditorsError] = useState('');
  const [editorNotice, setEditorNotice] = useState('');
  const [newEditorName, setNewEditorName] = useState('');
  const [newEditorTitle, setNewEditorTitle] = useState('');
  const [newEditorPasscode, setNewEditorPasscode] = useState('');
  const [showNewEditorPasscode, setShowNewEditorPasscode] = useState(false);
  const [creatingEditor, setCreatingEditor] = useState(false);
  const [editingEditorId, setEditingEditorId] = useState<string | null>(null);
  const [editEditorName, setEditEditorName] = useState('');
  const [editEditorTitle, setEditEditorTitle] = useState('');
  const [editEditorPasscode, setEditEditorPasscode] = useState('');
  const [showEditEditorPasscode, setShowEditEditorPasscode] = useState(false);
  const [busyEditorId, setBusyEditorId] = useState<string | null>(null);
  const [confirmDeleteEditorId, setConfirmDeleteEditorId] = useState<string | null>(null);

  // Per-Role Permissions Matrix State
  const [draftPermissions, setDraftPermissions] = useState<RolePermissionsMap>(() =>
    cloneRolePermissionsMap(rolePermissions)
  );
  const [selectedPermissionRole, setSelectedPermissionRole] =
    useState<UserPermissionRole>('doctor');
  const [savingPermissions, setSavingPermissions] = useState(false);
  const [permissionsNotice, setPermissionsNotice] = useState('');
  const [permissionsError, setPermissionsError] = useState('');
  const [permissionsDirty, setPermissionsDirty] = useState(false);

  useEffect(() => {
    if (!permissionsDirty) {
      setDraftPermissions(cloneRolePermissionsMap(rolePermissions));
    }
  }, [rolePermissions, permissionsDirty]);

  const filteredEditorLogins = useMemo(() => {
    if (loginFilterEditorId === 'all') return editorLogins;
    return editorLogins.filter((entry) => entry.editorId === loginFilterEditorId);
  }, [editorLogins, loginFilterEditorId]);

  const selectedClinic = draftClinics.find((c) => c.id === selectedEditClinicId) ?? draftClinics[0];

  const editorStatsMap = useMemo(() => {
    const map = new Map<string, { addedCount: number; completedCount: number; collectedAmount: number }>();
    for (const ed of editors) {
      map.set(ed.id, { addedCount: 0, completedCount: 0, collectedAmount: 0 });
    }
    for (const b of bookings) {
      for (const ed of editors) {
        const addedByEd =
          b.createdById === ed.id || (!b.createdById && b.createdByName === ed.name);
        if (addedByEd) {
          const stat = map.get(ed.id)!;
          stat.addedCount += 1;
        }
        const completedByEd =
          b.status === 'completed' &&
          (b.completedById === ed.id ||
            (!b.completedById && b.completedByName === ed.name) ||
            (!b.completedById && !b.completedByName && addedByEd));
        if (completedByEd) {
          const stat = map.get(ed.id)!;
          stat.completedCount += 1;
          if (typeof b.paidAmount === 'number') {
            stat.collectedAmount = Math.round((stat.collectedAmount + b.paidAmount) * 100) / 100;
          }
        }
      }
    }
    return map;
  }, [editors, bookings]);

  const buildSettingsHeaders = useCallback(
    (withJson = false): Record<string, string> => ({
      ...(withJson ? { 'Content-Type': 'application/json' } : {}),
      'X-Requested-With': 'XMLHttpRequest',
      ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
      ...(settingsToken ? { 'X-Settings-Token': settingsToken } : {}),
    }),
    [authToken, settingsToken]
  );

  const onSessionExpiredRef = useRef(onSessionExpired);
  onSessionExpiredRef.current = onSessionExpired;
  const onSettingsExpiredRef = useRef(onSettingsExpired);
  onSettingsExpiredRef.current = onSettingsExpired;
  const onStationPasscodesChangedRef = useRef(onStationPasscodesChanged);
  onStationPasscodesChangedRef.current = onStationPasscodesChanged;

  const fetchEditors = useCallback(async () => {
    setLoadingEditors(true);
    setEditorsError('');
    try {
      const res = await fetch('/api/editors', {
        cache: 'no-store',
        credentials: 'same-origin',
        headers: buildSettingsHeaders(false),
      });
      if (res.status === 401) {
        onSessionExpiredRef.current?.();
        return;
      }
      if (res.status === 403) {
        onSettingsExpiredRef.current?.();
        return;
      }
      const data = (await res.json()) as {
        editors?: EditorAccount[];
        logins?: EditorLoginRecord[];
        error?: string;
      };
      if (!res.ok) {
        throw new Error(data.error || 'تعذر تحميل قائمة المحررين.');
      }
      setEditors(data.editors ?? []);
      setEditorLogins(Array.isArray(data.logins) ? data.logins : []);
    } catch (err) {
      setEditorsError(err instanceof Error ? err.message : 'تعذر تحميل قائمة المحررين.');
    } finally {
      setLoadingEditors(false);
    }
  }, [buildSettingsHeaders]);

  const fetchStationPasscodes = useCallback(async () => {
    setLoadingStationPasscodes((prev) => (stationPasscodes ? prev : true));
    setStationPasscodeError('');
    try {
      const res = await fetch('/api/stations/passcodes', {
        cache: 'no-store',
        credentials: 'same-origin',
        headers: buildSettingsHeaders(false),
      });
      if (res.status === 401) {
        onSessionExpiredRef.current?.();
        return;
      }
      if (res.status === 403) {
        onSettingsExpiredRef.current?.();
        return;
      }
      const data = (await res.json()) as {
        passcodes?: StationPasscodeStatusMap;
        error?: string;
      };
      if (!res.ok || !data.passcodes) {
        throw new Error(data.error || 'تعذر تحميل حالة الأرقام السرية للمحطات.');
      }
      setStationPasscodes(data.passcodes);
      onStationPasscodesChangedRef.current?.({
        secretary: data.passcodes.secretary.configured,
        doctor: data.passcodes.doctor.configured,
        lab: data.passcodes.lab.configured,
        accounting: data.passcodes.accounting.configured,
        inventory: data.passcodes.inventory.configured,
      });
    } catch (err) {
      setStationPasscodeError(
        err instanceof Error ? err.message : 'تعذر تحميل حالة الأرقام السرية للمحطات.'
      );
    } finally {
      setLoadingStationPasscodes(false);
    }
  }, [buildSettingsHeaders]);

  useEffect(() => {
    void fetchEditors();
    void fetchStationPasscodes();
  }, [fetchEditors, fetchStationPasscodes]);

  async function saveSingleStationPasscode(role: StationPasscodeRole, rawPasscode: string): Promise<boolean> {
    const cleanPass = rawPasscode.trim();
    if (cleanPass.length < 4) {
      throw new Error('الرقم السري للمحطة يجب أن لا يقل عن 4 أرقام أو أحرف.');
    }
    const res = await fetch(`/api/stations/passcodes/${role}`, {
      method: 'PUT',
      credentials: 'same-origin',
      headers: buildSettingsHeaders(true),
      body: JSON.stringify({ passcode: cleanPass }),
    });
    if (res.status === 401) {
      onSessionExpiredRef.current?.();
      return false;
    }
    if (res.status === 403) {
      onSettingsExpiredRef.current?.();
      return false;
    }
    const data = (await res.json()) as {
      passcodes?: StationPasscodeStatusMap;
      error?: string;
    };
    if (!res.ok || !data.passcodes) {
      throw new Error(data.error || 'تعذر حفظ الرقم السري للمحطة.');
    }
    setStationPasscodes(data.passcodes);
    setStationInputs((prev) => ({ ...prev, [role]: '' }));
    setStationShowPass((prev) => ({ ...prev, [role]: false }));
    onStationPasscodesChangedRef.current?.({
      secretary: data.passcodes.secretary.configured,
      doctor: data.passcodes.doctor.configured,
      lab: data.passcodes.lab.configured,
      accounting: data.passcodes.accounting.configured,
      inventory: data.passcodes.inventory.configured,
    });
    return true;
  }

  async function handleSaveStationPasscode(role: StationPasscodeRole) {
    setStationPasscodeError('');
    setStationPasscodeNotice('');
    setBusyStationRole(role);
    try {
      const saved = await saveSingleStationPasscode(role, stationInputs[role]);
      if (!saved) return;
      const label =
        role === 'secretary'
          ? 'جهاز السكرتيرة'
          : role === 'doctor'
          ? 'جهاز الطبيب'
          : role === 'lab'
          ? 'جهاز المعمل'
          : role === 'inventory'
          ? 'جهاز المخزن'
          : 'جهاز الحسابات';
      setStationPasscodeNotice(`تم حفظ الرقم السري المستقل الخاص بـ${label} بنجاح.`);
    } catch (err) {
      setStationPasscodeError(
        err instanceof Error ? err.message : 'تعذر حفظ الرقم السري للمحطة.'
      );
    } finally {
      setBusyStationRole(null);
    }
  }

  async function handleClearStationPasscode(role: StationPasscodeRole) {
    setStationPasscodeError('');
    setStationPasscodeNotice('');
    setBusyStationRole(role);
    try {
      const res = await fetch(`/api/stations/passcodes/${role}`, {
        method: 'DELETE',
        credentials: 'same-origin',
        headers: buildSettingsHeaders(false),
      });
      if (res.status === 401) {
        onSessionExpiredRef.current?.();
        return;
      }
      if (res.status === 403) {
        onSettingsExpiredRef.current?.();
        return;
      }
      const data = (await res.json()) as {
        passcodes?: StationPasscodeStatusMap;
        error?: string;
      };
      if (!res.ok || !data.passcodes) {
        throw new Error(data.error || 'تعذر إلغاء الرقم السري للمحطة.');
      }
      setStationPasscodes(data.passcodes);
      onStationPasscodesChangedRef.current?.({
        secretary: data.passcodes.secretary.configured,
        doctor: data.passcodes.doctor.configured,
        lab: data.passcodes.lab.configured,
        accounting: data.passcodes.accounting.configured,
        inventory: data.passcodes.inventory.configured,
      });
      const label =
        role === 'secretary'
          ? 'جهاز السكرتيرة'
          : role === 'doctor'
          ? 'جهاز الطبيب'
          : role === 'lab'
          ? 'جهاز المعمل'
          : role === 'inventory'
          ? 'جهاز المخزن'
          : 'جهاز الحسابات';
      setStationPasscodeNotice(`تم إلغاء الرقم السري الخاص بـ${label}.`);
    } catch (err) {
      setStationPasscodeError(
        err instanceof Error ? err.message : 'تعذر إلغاء الرقم السري للمحطة.'
      );
    } finally {
      setBusyStationRole(null);
    }
  }

  async function handleCreateEditor(e: React.FormEvent) {
    e.preventDefault();
    setEditorsError('');
    setEditorNotice('');
    const cleanName = newEditorName.trim();
    const cleanTitle = newEditorTitle.trim();
    const cleanPass = newEditorPasscode.trim();

    if (cleanName.length < 2) {
      setEditorsError('يرجى إدخال اسم المحرر (حرفان على الأقل).');
      return;
    }
    if (cleanPass.length < 4) {
      setEditorsError('الرقم السري للمحرر يجب أن لا يقل عن 4 أرقام أو أحرف.');
      return;
    }

    setCreatingEditor(true);
    try {
      const res = await fetch('/api/editors', {
        method: 'POST',
        credentials: 'same-origin',
        headers: buildSettingsHeaders(true),
        body: JSON.stringify({
          name: cleanName,
          title: cleanTitle || undefined,
          passcode: cleanPass,
        }),
      });
      if (res.status === 401) {
        onSessionExpired?.();
        return;
      }
      if (res.status === 403) {
        onSettingsExpired?.();
        return;
      }
      const data = (await res.json()) as { editor?: EditorAccount; error?: string };
      if (!res.ok || !data.editor) {
        throw new Error(data.error || 'تعذر إضافة المحرر.');
      }
      setEditors((prev) => [...prev, data.editor!]);
      setNewEditorName('');
      setNewEditorTitle('');
      setNewEditorPasscode('');
      setShowNewEditorPasscode(false);
      setEditorNotice(`تمت إضافة المحرر «${data.editor.name}» بنجاح وحفظه سحابياً.`);
    } catch (err) {
      setEditorsError(err instanceof Error ? err.message : 'تعذر إضافة المحرر.');
    } finally {
      setCreatingEditor(false);
    }
  }

  function startEditingEditor(ed: EditorAccount) {
    setEditingEditorId(ed.id);
    setEditEditorName(ed.name);
    setEditEditorTitle(ed.title ?? '');
    setEditEditorPasscode('');
    setShowEditEditorPasscode(false);
    setEditorsError('');
    setEditorNotice('');
  }

  async function handleSaveEditorEdit(editorId: string) {
    setEditorsError('');
    setEditorNotice('');
    const cleanName = editEditorName.trim();
    const cleanTitle = editEditorTitle.trim();
    const cleanPass = editEditorPasscode.trim();

    if (cleanName.length < 2) {
      setEditorsError('اسم المحرر يجب أن لا يقل عن حرفين.');
      return;
    }
    if (cleanPass.length > 0 && cleanPass.length < 4) {
      setEditorsError('الرقم السري الجديد للمحرر يجب أن لا يقل عن 4 أرقام أو أحرف.');
      return;
    }

    setBusyEditorId(editorId);
    try {
      const res = await fetch(`/api/editors/${encodeURIComponent(editorId)}`, {
        method: 'PATCH',
        credentials: 'same-origin',
        headers: buildSettingsHeaders(true),
        body: JSON.stringify({
          name: cleanName,
          title: cleanTitle,
          ...(cleanPass ? { passcode: cleanPass } : {}),
        }),
      });
      if (res.status === 401) {
        onSessionExpired?.();
        return;
      }
      if (res.status === 403) {
        onSettingsExpired?.();
        return;
      }
      const data = (await res.json()) as { editor?: EditorAccount; error?: string };
      if (!res.ok || !data.editor) {
        throw new Error(data.error || 'تعذر تحديث بيانات المحرر.');
      }
      setEditors((prev) => prev.map((item) => (item.id === editorId ? data.editor! : item)));
      setEditingEditorId(null);
      setEditEditorPasscode('');
      setEditorNotice(`تم تحديث بيانات المحرر «${data.editor.name}» بنجاح.`);
    } catch (err) {
      setEditorsError(err instanceof Error ? err.message : 'تعذر تحديث بيانات المحرر.');
    } finally {
      setBusyEditorId(null);
    }
  }

  async function handleToggleEditorActive(ed: EditorAccount) {
    setEditorsError('');
    setEditorNotice('');
    setBusyEditorId(ed.id);
    try {
      const res = await fetch(`/api/editors/${encodeURIComponent(ed.id)}`, {
        method: 'PATCH',
        credentials: 'same-origin',
        headers: buildSettingsHeaders(true),
        body: JSON.stringify({ isActive: !ed.isActive }),
      });
      if (res.status === 401) {
        onSessionExpired?.();
        return;
      }
      if (res.status === 403) {
        onSettingsExpired?.();
        return;
      }
      const data = (await res.json()) as { editor?: EditorAccount; error?: string };
      if (!res.ok || !data.editor) {
        throw new Error(data.error || 'تعذر تحديث حالة المحرر.');
      }
      setEditors((prev) => prev.map((item) => (item.id === ed.id ? data.editor! : item)));
      setEditorNotice(
        data.editor.isActive
          ? `تم تفعيل حساب المحرر «${data.editor.name}».`
          : `تم إيقاف حساب المحرر «${data.editor.name}» مؤقتاً.`
      );
    } catch (err) {
      setEditorsError(err instanceof Error ? err.message : 'تعذر تحديث حالة المحرر.');
    } finally {
      setBusyEditorId(null);
    }
  }

  async function handleDeleteEditor(editorId: string) {
    setEditorsError('');
    setEditorNotice('');
    setBusyEditorId(editorId);
    try {
      const res = await fetch(`/api/editors/${encodeURIComponent(editorId)}`, {
        method: 'DELETE',
        credentials: 'same-origin',
        headers: buildSettingsHeaders(false),
      });
      if (res.status === 401) {
        onSessionExpired?.();
        return;
      }
      if (res.status === 403) {
        onSettingsExpired?.();
        return;
      }
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        throw new Error(data.error || 'تعذر حذف المحرر.');
      }
      setEditors((prev) => prev.filter((item) => item.id !== editorId));
      setConfirmDeleteEditorId(null);
      if (editingEditorId === editorId) {
        setEditingEditorId(null);
      }
      setEditorNotice('تم حذف حساب المحرر بنجاح مع بقاء السجلات القديمة باسمه.');
    } catch (err) {
      setEditorsError(err instanceof Error ? err.message : 'تعذر حذف المحرر.');
    } finally {
      setBusyEditorId(null);
    }
  }

  const draftSections: ClinicSectionOption[] = useMemo(
    () =>
      draftSettings.sections && draftSettings.sections.length > 0
        ? draftSettings.sections
        : DEFAULT_CLINIC_SECTIONS,
    [draftSettings.sections]
  );

  const filteredDraftClinics = useMemo(() => {
    if (sectionFilter === 'all') return draftClinics;
    return draftClinics.filter((c) => c.category === sectionFilter);
  }, [draftClinics, sectionFilter]);

  function handleAddSection() {
    const label = newSectionLabel.trim();
    if (label.length < 2) {
      setErrorMsg('يرجى كتابة اسم القسم الجديد (حرفان على الأقل).');
      return;
    }
    const nextSection: ClinicSectionOption = {
      id: `sec-${Date.now()}`,
      label: label.slice(0, 80),
    };
    setDraftSettings((prev) => ({
      ...prev,
      sections: [...(prev.sections && prev.sections.length > 0 ? prev.sections : DEFAULT_CLINIC_SECTIONS), nextSection],
    }));
    setNewSectionLabel('');
    setErrorMsg('');
  }

  function handleRenameSection(sectionId: string, nextLabel: string) {
    setDraftSettings((prev) => ({
      ...prev,
      sections: (prev.sections && prev.sections.length > 0
        ? prev.sections
        : DEFAULT_CLINIC_SECTIONS
      ).map((s) => (s.id === sectionId ? { ...s, label: nextLabel } : s)),
    }));
    setDraftClinics((prev) =>
      prev.map((c) => (c.category === sectionId ? { ...c, categoryLabel: nextLabel } : c))
    );
  }

  function handleDeleteSection(sectionId: string) {
    if (draftSections.length <= 1) {
      setErrorMsg('يجب أن يبقى قسم واحد على الأقل في النظام.');
      return;
    }
    const remaining = draftSections.filter((s) => s.id !== sectionId);
    const fallback = remaining[0];
    setDraftSettings((prev) => ({
      ...prev,
      sections: remaining,
    }));
    setDraftClinics((prev) =>
      prev.map((c) =>
        c.category === sectionId
          ? { ...c, category: fallback.id, categoryLabel: fallback.label }
          : c
      )
    );
    if (newClinicCategory === sectionId) {
      setNewClinicCategory(fallback.id);
    }
    if (sectionFilter === sectionId) {
      setSectionFilter('all');
    }
    setErrorMsg('');
  }

  function updateClinic(id: string, patch: Partial<Clinic>) {
    setDraftClinics((prev) => prev.map((c) => (c.id === id ? { ...c, ...patch } : c)));
  }

  function handleAddService() {
    if (!selectedClinic || !newServiceInput.trim()) return;
    updateClinic(selectedClinic.id, {
      services: [...selectedClinic.services, newServiceInput.trim()],
    });
    setNewServiceInput('');
  }

  function handleUpdateService(index: number, nextValue: string) {
    if (!selectedClinic) return;
    updateClinic(selectedClinic.id, {
      services: selectedClinic.services.map((srv, idx) => (idx === index ? nextValue : srv)),
    });
  }

  function handleRemoveService(index: number) {
    if (!selectedClinic) return;
    updateClinic(selectedClinic.id, {
      services: selectedClinic.services.filter((_, idx) => idx !== index),
    });
  }

  function handleAddSlot() {
    if (!selectedClinic || !newSlotInput.trim()) return;
    const val = newSlotInput.trim();
    if (!selectedClinic.availableSlots.includes(val)) {
      updateClinic(selectedClinic.id, {
        availableSlots: [...selectedClinic.availableSlots, val],
      });
    }
    setNewSlotInput('');
  }

  function handleRemoveSlot(slot: string) {
    if (!selectedClinic) return;
    updateClinic(selectedClinic.id, {
      availableSlots: selectedClinic.availableSlots.filter((s) => s !== slot),
    });
  }

  useEffect(() => {
    setDraftClinics((prev) =>
      prev.map((draft) => {
        const fresh = clinics.find((c) => c.id === draft.id);
        return fresh && fresh.isClosed !== draft.isClosed
          ? { ...draft, isClosed: fresh.isClosed }
          : draft;
      })
    );
  }, [clinics]);

  useEffect(() => {
    setDraftRooms((prev) =>
      prev.map((draft) => {
        const fresh = rooms.find((r) => r.id === draft.id);
        if (!fresh) return draft;
        if (fresh.isLocked !== draft.isLocked || fresh.isBooked !== draft.isBooked) {
          return { ...draft, isLocked: fresh.isLocked, isBooked: fresh.isBooked };
        }
        return draft;
      })
    );
  }, [rooms]);

  const filteredDraftRooms = useMemo(() => {
    const q = roomSearch.trim().toLowerCase();
    return draftRooms.filter((r) => {
      if (roomFilter === 'available' && (r.isLocked || r.isBooked)) return false;
      if (roomFilter === 'booked' && !r.isBooked) return false;
      if (roomFilter === 'locked' && !r.isLocked) return false;
      if (!q) return true;
      return (
        r.roomNumber.toLowerCase().includes(q) ||
        (r.notes ?? '').toLowerCase().includes(q)
      );
    });
  }, [draftRooms, roomFilter, roomSearch]);

  function updateRoomDraft(roomId: string, patch: Partial<Room>) {
    setDraftRooms((prev) => prev.map((r) => (r.id === roomId ? { ...r, ...patch } : r)));
  }

  async function handleToggleRoomLock(roomId: string) {
    const target = draftRooms.find((r) => r.id === roomId);
    if (!target || busyRoomId) return;
    const prevRooms = draftRooms;
    const nextLocked = !target.isLocked;
    const nextRooms = draftRooms.map((r) =>
      r.id === roomId ? { ...r, isLocked: nextLocked } : r
    );
    setErrorMsg('');
    setRoomNotice('');
    setDraftRooms(nextRooms);
    setBusyRoomId(roomId);
    try {
      if (onToggleRoomState) {
        await onToggleRoomState(roomId, { isLocked: nextLocked });
      }
      setRoomNotice(
        `تم حفظ حالة الغرفة ${target.roomNumber}: ${nextLocked ? 'مقفولة' : 'مفتوحة'}`
      );
    } catch (err) {
      setDraftRooms(prevRooms);
      setErrorMsg(err instanceof Error ? err.message : 'تعذر تحديث حالة قفل الغرفة.');
    } finally {
      setBusyRoomId(null);
    }
  }

  async function handleToggleRoomBooked(roomId: string) {
    const target = draftRooms.find((r) => r.id === roomId);
    if (!target || busyRoomId) return;
    const prevRooms = draftRooms;
    const nextBooked = !target.isBooked;
    const nextRooms = draftRooms.map((r) =>
      r.id === roomId ? { ...r, isBooked: nextBooked } : r
    );
    setErrorMsg('');
    setRoomNotice('');
    setDraftRooms(nextRooms);
    setBusyRoomId(roomId);
    try {
      if (onToggleRoomState) {
        await onToggleRoomState(roomId, { isBooked: nextBooked });
      }
      setRoomNotice(
        `تم تحديث حالة حجز الغرفة ${target.roomNumber}: ${nextBooked ? 'محجوزة' : 'غير محجوزة'}`
      );
    } catch (err) {
      setDraftRooms(prevRooms);
      setErrorMsg(err instanceof Error ? err.message : 'تعذر تحديث حالة حجز الغرفة.');
    } finally {
      setBusyRoomId(null);
    }
  }

  function handleAddRoom() {
    setErrorMsg('');
    setRoomNotice('');
    const cleanNum = newRoomNumber.trim();
    if (!cleanNum) {
      setErrorMsg('يرجى إدخال رقم الغرفة الجديدة.');
      return;
    }
    if (draftRooms.some((r) => r.roomNumber.trim() === cleanNum)) {
      setErrorMsg(`رقم الغرفة (${cleanNum}) موجود بالفعل.`);
      return;
    }
    const parsedPrice = Number(newRoomPrice);
    const safePrice =
      Number.isFinite(parsedPrice) && parsedPrice >= 0
        ? Math.min(1000000, Math.round(parsedPrice * 100) / 100)
        : 0;
    const numericSort = Number.parseInt(cleanNum, 10);
    const maxSort = draftRooms.reduce((m, r) => Math.max(m, r.sortOrder), 140);
    const created: Room = {
      id: `room-${Date.now()}`,
      roomNumber: cleanNum.slice(0, 30),
      price: safePrice,
      isLocked: false,
      isBooked: false,
      notes: newRoomNotes.trim().slice(0, 300),
      sortOrder: Number.isFinite(numericSort) && numericSort >= 0 ? numericSort : maxSort + 1,
    };
    setDraftRooms((prev) =>
      [...prev, created].sort((a, b) =>
        a.roomNumber.localeCompare(b.roomNumber, 'en', { numeric: true })
      )
    );
    setNewRoomNumber('');
    setNewRoomPrice('0');
    setNewRoomNotes('');
    setShowAddRoom(false);
    setRoomNotice(`تمت إضافة الغرفة ${created.roomNumber}. اضغط "حفظ التغييرات" لتأكيد الحفظ.`);
  }

  function handleDeleteRoom(roomId: string) {
    if (draftRooms.length <= 1) {
      setErrorMsg('يجب أن تبقى غرفة واحدة على الأقل في النظام.');
      return;
    }
    setDraftRooms((prev) => prev.filter((r) => r.id !== roomId));
  }

  function handleApplyBulkPrice() {
    setErrorMsg('');
    const parsed = Number(bulkPriceInput);
    if (!Number.isFinite(parsed) || parsed < 0 || parsed > 1000000) {
      setErrorMsg('يرجى إدخال سعر صحيح لتطبيقه على الغرف.');
      return;
    }
    const cleanPrice = Math.round(parsed * 100) / 100;
    setDraftRooms((prev) => prev.map((r) => ({ ...r, price: cleanPrice })));
    setBulkPriceInput('');
    setRoomNotice(
      `تم تطبيق السعر (${cleanPrice.toLocaleString('en-US')} ج.م) على جميع الغرف. اضغط "حفظ التغييرات" لتأكيد الحفظ.`
    );
  }

  async function handleToggleClinicClosed(clinicId: string) {
    const target = draftClinics.find((c) => c.id === clinicId);
    if (!target || togglingClinicId) return;

    const prevClinics = draftClinics;
    const nextClosed = !target.isClosed;
    const nextClinics = draftClinics.map((c) =>
      c.id === clinicId ? { ...c, isClosed: nextClosed } : c
    );

    setErrorMsg('');
    setClinicToggleNotice('');
    setDraftClinics(nextClinics);
    setTogglingClinicId(clinicId);
    try {
      if (onToggleClinicLock) {
        await onToggleClinicLock(clinicId, nextClosed);
      } else {
        await onSaveConfig(nextClinics, draftSettings);
      }
      setClinicToggleNotice(
        `تم حفظ حالة ${target.name}: ${nextClosed ? 'مغلقة' : 'مفتوحة للحجز'}`
      );
    } catch (err) {
      setDraftClinics(prevClinics);
      setErrorMsg(err instanceof Error ? err.message : 'تعذر حفظ حالة قفل العيادة.');
    } finally {
      setTogglingClinicId(null);
    }
  }

  function handleCreateClinic() {
    const cleanName = newClinicName.trim();
    if (cleanName.length < 2) {
      setErrorMsg('يرجى كتابة اسم العيادة الجديدة.');
      return;
    }
    const catLabel =
      draftSections.find((c) => c.id === newClinicCategory)?.label ??
      draftSections[0]?.label ??
      'تخصصات دقيقة';
    const created: Clinic = {
      id: `clinic-${Date.now()}`,
      code: String(draftClinics.length + 1).padStart(2, '0'),
      name: cleanName,
      category: newClinicCategory,
      categoryLabel: catLabel,
      shortDescription: newClinicDesc.trim() || `خدمات الكشف والمتابعة في ${cleanName}.`,
      services: ['كشف ومتابعة تخصصية'],
      durationMinutes: 0,
      floor: newClinicFloor.trim() || 'الدور الأول',
      workingHours: '',
      phone: newClinicPhone.trim(),
      availableSlots: [],
      dailyLimit: 30,
      isClosed: false,
    };
    setDraftClinics((prev) => [...prev, created]);
    setSelectedEditClinicId(created.id);
    setShowAddClinic(false);
    setNewClinicName('');
    setNewClinicPhone('');
    setNewClinicDesc('');
    setErrorMsg('');
  }

  function handleDeleteClinic(id: string) {
    if (draftClinics.length <= 1) {
      setErrorMsg('يجب أن تبقى عيادة واحدة على الأقل في النظام.');
      return;
    }
    const remaining = draftClinics
      .filter((c) => c.id !== id)
      .map((c, idx) => ({ ...c, code: String(idx + 1).padStart(2, '0') }));
    setDraftClinics(remaining);
    if (selectedEditClinicId === id && remaining[0]) {
      setSelectedEditClinicId(remaining[0].id);
    }
  }

  function handleAddVisitType() {
    const label = newVisitLabel.trim();
    if (!label) return;
    const item: VisitTypeOption = {
      id: `vt-${Date.now()}`,
      label,
      note: newVisitNote.trim() || 'بند زيارة طبية مخصص',
      enabled: true,
    };
    setDraftSettings((prev) => ({
      ...prev,
      visitTypes: [...prev.visitTypes, item],
    }));
    setNewVisitLabel('');
    setNewVisitNote('');
  }

  function handleAddCustomField() {
    const label = newFieldLabel.trim();
    if (!label) return;
    const options =
      newFieldType === 'select'
        ? newFieldOptions
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean)
        : undefined;
    if (newFieldType === 'select' && (!options || options.length === 0)) {
      setErrorMsg('يرجى كتابة اختيارات القائمة مفصولة بفاصلة (مثال: خيار 1, خيار 2).');
      return;
    }
    const field: CustomBookingField = {
      id: `cf-${Date.now()}`,
      label,
      type: newFieldType,
      required: newFieldRequired,
      options,
    };
    setDraftSettings((prev) => ({
      ...prev,
      customFields: [...prev.customFields, field],
    }));
    setNewFieldLabel('');
    setNewFieldOptions('');
    setNewFieldRequired(false);
    setErrorMsg('');
  }

  async function handleSaveAll() {
    setErrorMsg('');
    if (!draftSettings.visitTypes.some((v) => v.enabled)) {
      setErrorMsg('يجب تفعيل نوع كشف واحد على الأقل.');
      return;
    }

    const seenRoomNumbers = new Set<string>();
    for (const room of draftRooms) {
      const cleanNum = room.roomNumber.trim();
      if (!cleanNum) {
        setActiveTab('rooms');
        setErrorMsg('يرجى إدخال رقم لكل غرفة قبل الحفظ.');
        return;
      }
      if (seenRoomNumbers.has(cleanNum)) {
        setActiveTab('rooms');
        setErrorMsg(`يوجد تكرار في رقم الغرفة (${cleanNum}). يرجى استخدام رقم فريد لكل غرفة.`);
        return;
      }
      seenRoomNumbers.add(cleanNum);
      if (!Number.isFinite(room.price) || room.price < 0 || room.price > 1000000) {
        setActiveTab('rooms');
        setErrorMsg(`يرجى إدخال سعر صحيح للغرفة ${cleanNum}.`);
        return;
      }
    }

    const normalizedRooms = draftRooms.map((r) => ({
      ...r,
      roomNumber: r.roomNumber.trim(),
      notes: (r.notes ?? '').trim(),
    }));

    setSaving(true);
    try {
      for (const role of ['secretary', 'doctor', 'accounting', 'inventory'] as const) {
        if (stationInputs[role].trim()) {
          await saveSingleStationPasscode(role, stationInputs[role]);
        }
      }
      if (canManagePermissions && permissionsDirty && onSaveRolePermissions) {
        await onSaveRolePermissions(draftPermissions);
        setPermissionsDirty(false);
      }
      await onSaveConfig(draftClinics, draftSettings, normalizedRooms);
      onClose();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'تعذر حفظ الإعدادات.';
      if (msg.includes('محطة') || msg.includes('الرقم السري')) {
        setActiveTab('account');
        setStationPasscodeError(msg);
      }
      setErrorMsg(msg);
    } finally {
      setSaving(false);
    }
  }

  async function handleReset() {
    setSaving(true);
    setErrorMsg('');
    try {
      await onResetDefaults();
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر استعادة الإعدادات الافتراضية.');
    } finally {
      setSaving(false);
    }
  }

  async function handleClearAll() {
    setSaving(true);
    setErrorMsg('');
    setClinicToggleNotice('');
    try {
      await onClearAllBookings();
      setConfirmClearBookings(false);
      setClinicToggleNotice(
        'تم تصفير سجل الحجوزات وأرقام الدور اليومية بنجاح — يبدأ العد من رقم 1 من جديد.'
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر مسح الحجوزات.');
    } finally {
      setSaving(false);
    }
  }

  async function handleResetBookingsConfig() {
    setSaving(true);
    setErrorMsg('');
    setClinicToggleNotice('');
    try {
      const nextClinics: Clinic[] = draftClinics.map((c) => ({
        ...c,
        isClosed: false,
        dailyLimit: 30,
        durationMinutes: 0,
        availableSlots: [],
        workingDays: undefined,
      }));
      const nextSettings: AppSettings = {
        ...draftSettings,
        bookingPageLocked: false,
      };
      setDraftClinics(nextClinics);
      setDraftSettings(nextSettings);
      await onSaveConfig(nextClinics, nextSettings, draftRooms);
      setConfirmResetBookingsConfig(false);
      setClinicToggleNotice(
        'تمت إعادة ضبط إعدادات الحجوزات: جميع العيادات مفتوحة بالحد اليومي الافتراضي (30 فرداً) وبوابة الحجز متاحة.'
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر إعادة ضبط إعدادات الحجوزات.');
    } finally {
      setSaving(false);
    }
  }

  async function handleToggleStaffUpdateAlert(explicitEnabled?: boolean) {
    const nextEnabled =
      typeof explicitEnabled === 'boolean'
        ? explicitEnabled
        : !Boolean(draftSettings.updateAlertEnabled);
    const nextMessage =
      draftSettings.updateAlertMessage?.trim() || DEFAULT_UPDATE_ALERT_MESSAGE;
    const nextAutoOnData = draftSettings.updateAlertAutoOnData !== false;

    setErrorMsg('');
    setUpdateAlertFeedback('');
    setDraftSettings((prev) => ({
      ...prev,
      updateAlertEnabled: nextEnabled,
      updateAlertMessage: nextMessage,
      updateAlertAutoOnData: nextAutoOnData,
    }));

    if (!onToggleUpdateAlert) return;
    setTogglingUpdateAlert(true);
    try {
      await onToggleUpdateAlert(nextEnabled, nextMessage, nextAutoOnData);
      setUpdateAlertFeedback(
        nextEnabled
          ? 'تم إظهار رسالة تنبيه التحديث في الصفحة الرئيسية لجميع الموظفين فوراً.'
          : 'تم إخفاء رسالة تنبيه التحديث من الصفحة الرئيسية للموظفين.'
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'تعذر تحديث حالة رسالة تنبيه التحديث.'
      );
    } finally {
      setTogglingUpdateAlert(false);
    }
  }

  function renderUpdateAlertCard() {
    const isShown = Boolean(draftSettings.updateAlertEnabled);
    const isAutoOnData = draftSettings.updateAlertAutoOnData !== false;

    return (
      <div
        className={`p-4 rounded-xl border space-y-3 ${
          isShown ? 'bg-amber-50/75 border-amber-300' : 'bg-white border-slate-200'
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <div
              className={`p-2 rounded-lg shrink-0 ${
                isShown ? 'bg-amber-600 text-white' : 'bg-amber-50 text-amber-700'
              }`}
            >
              <AlertTriangle className="w-4 h-4" aria-hidden="true" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-sm font-bold text-slate-900">
                  رسالة تنبيه التحديث للموظفين في الصفحة الرئيسية
                </p>
                <span
                  className={`px-2 py-0.5 text-[11px] font-bold rounded-md border ${
                    isShown
                      ? 'bg-amber-100 text-amber-900 border-amber-300'
                      : 'bg-slate-100 text-slate-600 border-slate-200'
                  }`}
                >
                  {isShown ? 'ظاهرة الآن للموظفين' : 'مخفية حالياً'}
                </span>
              </div>
              <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">
                عند التحديث يمكنك إظهار التنبيه ليظهر فوراً بالصفحة الرئيسية لجميع الموظفين لحفظ العمل وعدم فقد أي بيانات، وعند الانتهاء اضغط إخفاء لإزالته.
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={togglingUpdateAlert}
            onClick={() => void handleToggleStaffUpdateAlert(!isShown)}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold rounded-lg border transition-colors cursor-pointer disabled:opacity-60 whitespace-nowrap ${
              isShown
                ? 'bg-slate-900 text-white border-slate-900 hover:bg-slate-800'
                : 'bg-amber-600 text-white border-amber-600 hover:bg-amber-700'
            }`}
          >
            <BellRing className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>
              {togglingUpdateAlert
                ? 'جاري التطبيق...'
                : isShown
                ? 'إخفاء رسالة التنبيه الآن'
                : 'إظهار رسالة التنبيه الآن'}
            </span>
          </button>
        </div>

        <div className="space-y-1.5">
          <label className="block text-xs font-semibold text-slate-700">
            نص رسالة التنبيه الظاهرة للموظفين بالصفحة الرئيسية
          </label>
          <textarea
            rows={2}
            maxLength={400}
            value={draftSettings.updateAlertMessage ?? DEFAULT_UPDATE_ALERT_MESSAGE}
            onChange={(e) =>
              setDraftSettings((prev) => ({
                ...prev,
                updateAlertMessage: e.target.value,
              }))
            }
            placeholder={DEFAULT_UPDATE_ALERT_MESSAGE}
            className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-xs text-slate-900 focus:outline-none focus:border-amber-600"
          />
          <div className="flex flex-wrap items-center gap-2 pt-0.5">
            <button
              type="button"
              onClick={() =>
                setDraftSettings((prev) => ({
                  ...prev,
                  updateAlertMessage:
                    'تنبيه هام للموظفين: يجري حالياً تحديث بيانات والبرنامج — يرجى حفظ أي بيانات قيد العمل وتحديث الشاشة لضمان عدم فقدان أي بيانات.',
                }))
              }
              className="px-2.5 py-1 text-[11px] font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md cursor-pointer"
            >
              صيغة: جاري التحديث
            </button>
            <button
              type="button"
              onClick={() =>
                setDraftSettings((prev) => ({
                  ...prev,
                  updateAlertMessage:
                    'تم تحديث بيانات النظام — يرجى الضغط على "تحديث ومزامنة البيانات الآن" لضمان ظهور أحدث التعديلات دون فقد أي بيانات.',
                }))
              }
              className="px-2.5 py-1 text-[11px] font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md cursor-pointer"
            >
              صيغة: تم التحديث يرجى المزامنة
            </button>
            {isShown && onToggleUpdateAlert && (
              <button
                type="button"
                disabled={togglingUpdateAlert}
                onClick={() => void handleToggleStaffUpdateAlert(true)}
                className="px-3 py-1 text-[11px] font-bold text-amber-900 bg-amber-100 hover:bg-amber-200 border border-amber-300 rounded-md cursor-pointer"
              >
                تحديث نص التنبيه الظاهر فوراً
              </button>
            )}
          </div>
        </div>

        <label className="flex items-center justify-between gap-3 p-3 bg-white border border-slate-200 rounded-lg cursor-pointer">
          <div>
            <span className="block text-xs font-semibold text-slate-900">
              إظهار تنبيه تلقائي بالصفحة الرئيسية عند تحديث أي بيانات بالبرنامج
            </span>
            <span className="block text-[11px] text-slate-500 mt-0.5">
              يُنبّه الموظفين تلقائياً عند تعديل الحجوزات أو العيادات أو الغرف أو الإعدادات لضمان مزامنة الشاشات وعدم فقد أي بيانات.
            </span>
          </div>
          <input
            type="checkbox"
            checked={isAutoOnData}
            onChange={(e) =>
              setDraftSettings((prev) => ({
                ...prev,
                updateAlertAutoOnData: e.target.checked,
              }))
            }
            className="w-4 h-4 accent-amber-600 shrink-0"
          />
        </label>

        {updateAlertFeedback && (
          <div
            role="status"
            className="p-2.5 rounded-lg bg-teal-50 border border-teal-200 text-xs font-medium text-teal-900"
          >
            {updateAlertFeedback}
          </div>
        )}
      </div>
    );
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-modal-title"
      className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4 overflow-y-auto"
    >
      <div className="bg-white border border-slate-200 rounded-xl max-w-4xl w-full my-6 overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4 shrink-0">
          <div>
            <h2 id="settings-modal-title" className="font-display text-xl font-bold text-slate-900">
              إعدادات التطبيق وإدارة بنود الحجز
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              إغلاق أو فتح العيادات، إضافة عيادات أو خدمات جديدة، وتعديل بنود نموذج الحجز
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {onOpenNetworkModal && (
              <button
                type="button"
                onClick={onOpenNetworkModal}
                title={`الشبكة الداخلية وربط الأجهزة (${connectedStationsCount} متصل الآن)`}
                aria-label="الشبكة الداخلية وربط الأجهزة"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-teal-900 bg-teal-50 hover:bg-teal-100 border border-teal-200 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
              >
                <Network className="w-4 h-4 text-teal-700 shrink-0" aria-hidden="true" />
                <span>الشبكة الداخلية</span>
                {connectedStationsCount > 0 && (
                  <span className="text-[11px] font-mono font-bold text-teal-800 tabular-nums">
                    ({connectedStationsCount})
                  </span>
                )}
              </button>
            )}
            <PWAInstallButton compact showWhenInstalled />
            <button
              type="button"
              onClick={onClose}
              aria-label="إغلاق الإعدادات"
              className="p-2 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Tabs */}
        <div className="px-6 pt-3 pb-3 border-b border-slate-200 bg-slate-50 shrink-0">
          <div className="inline-flex flex-wrap gap-1 p-1 bg-slate-200/70 rounded-lg">
            <button
              type="button"
              onClick={() => setActiveTab('clinics')}
              className={`px-4 py-2 text-xs sm:text-sm font-medium rounded-md transition-colors cursor-pointer ${
                activeTab === 'clinics'
                  ? 'bg-white text-slate-900 shadow-sm font-semibold'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              إدارة العيادات والقفل ({draftClinics.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('rooms')}
              className={`px-4 py-2 text-xs sm:text-sm font-medium rounded-md transition-colors cursor-pointer tabular-nums ${
                activeTab === 'rooms'
                  ? 'bg-white text-slate-900 shadow-sm font-semibold'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              إدارة الغرف ({draftRooms.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('visit-types')}
              className={`px-4 py-2 text-xs sm:text-sm font-medium rounded-md transition-colors cursor-pointer ${
                activeTab === 'visit-types'
                  ? 'bg-white text-slate-900 shadow-sm font-semibold'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              أنواع الكشف ({draftSettings.visitTypes.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('form-fields')}
              className={`px-4 py-2 text-xs sm:text-sm font-medium rounded-md transition-colors cursor-pointer ${
                activeTab === 'form-fields'
                  ? 'bg-white text-slate-900 shadow-sm font-semibold'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              بنود نموذج الحجز والعامة
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('editors')}
              className={`px-4 py-2 text-xs sm:text-sm font-medium rounded-md transition-colors cursor-pointer tabular-nums ${
                activeTab === 'editors'
                  ? 'bg-white text-slate-900 shadow-sm font-semibold'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              المحررين ({editors.length})
            </button>
            {canManagePermissions && (
              <button
                type="button"
                onClick={() => setActiveTab('permissions')}
                className={`px-4 py-2 text-xs sm:text-sm font-medium rounded-md transition-colors cursor-pointer ${
                  activeTab === 'permissions'
                    ? 'bg-white text-slate-900 shadow-sm font-semibold'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                صلاحيات المستخدمين
              </button>
            )}
            <button
              type="button"
              onClick={() => setActiveTab('account')}
              className={`px-4 py-2 text-xs sm:text-sm font-medium rounded-md transition-colors cursor-pointer ${
                activeTab === 'account'
                  ? 'bg-white text-slate-900 shadow-sm font-semibold'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              الرقم السري والأمان
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('updates')}
              className={`px-4 py-2 text-xs sm:text-sm font-medium rounded-md transition-colors cursor-pointer inline-flex items-center gap-1.5 ${
                activeTab === 'updates'
                  ? 'bg-white text-slate-900 shadow-sm font-semibold'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <span>التحديثات والتطوير</span>
              {appUpdates?.updateAvailable && (
                <span className="w-2 h-2 rounded-full bg-amber-500" aria-hidden="true" />
              )}
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="p-6 overflow-y-auto flex-1 space-y-6">
          {errorMsg && (
            <div
              role="alert"
              className="p-3.5 rounded-lg bg-rose-50 border border-rose-200 text-sm text-rose-800"
            >
              {errorMsg}
            </div>
          )}

          {clinicToggleNotice && (
            <div
              role="status"
              className="p-3 rounded-lg bg-teal-50 border border-teal-200 text-xs sm:text-sm font-medium text-teal-900"
            >
              {clinicToggleNotice}
            </div>
          )}

          {activeTab === 'clinics' && (
            <div className="space-y-6">
              {/* Sections Management (Add / Rename / Delete Sections) */}
              <div className="p-4 rounded-xl border border-slate-200 bg-slate-50 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">
                      إدارة الأقسام الرئيسية ({draftSections.length})
                    </h3>
                    <p className="text-xs text-slate-500">
                      أضف أقساماً جديدة أو عدّل أسماءها أو امسح قسماً (تُرحّل عياداته تلقائياً للقسم الأول المتبقي).
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap gap-2">
                  <input
                    type="text"
                    value={newSectionLabel}
                    onChange={(e) => setNewSectionLabel(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleAddSection();
                      }
                    }}
                    placeholder="اسم القسم الجديد (مثال: الرمد والليزك)..."
                    className="flex-1 min-w-[200px] bg-white border border-slate-300 rounded-lg px-3 py-2 text-xs"
                  />
                  <button
                    type="button"
                    onClick={handleAddSection}
                    className="inline-flex items-center gap-1 px-3.5 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>إضافة قسم جديد</span>
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                  {draftSections.map((sec) => {
                    const secCount = draftClinics.filter((c) => c.category === sec.id).length;
                    return (
                      <div
                        key={sec.id}
                        className="flex items-center gap-2 bg-white border border-slate-200 rounded-lg p-2"
                      >
                        <input
                          type="text"
                          value={sec.label}
                          onChange={(e) => handleRenameSection(sec.id, e.target.value)}
                          aria-label={`تعديل اسم قسم ${sec.label}`}
                          className="flex-1 min-w-0 bg-slate-50 border border-slate-200 focus:bg-white focus:border-teal-700 rounded px-2.5 py-1 text-xs font-semibold text-slate-900 focus:outline-none"
                        />
                        <span className="text-[11px] text-slate-500 tabular-nums shrink-0">
                          ({secCount})
                        </span>
                        <button
                          type="button"
                          disabled={draftSections.length <= 1}
                          onClick={() => handleDeleteSection(sec.id)}
                          title={
                            draftSections.length <= 1
                              ? 'يجب الإبقاء على قسم واحد على الأقل'
                              : `مسح قسم ${sec.label}`
                          }
                          aria-label={`مسح قسم ${sec.label}`}
                          className="p-1.5 text-slate-400 hover:text-rose-700 disabled:opacity-35 disabled:cursor-not-allowed cursor-pointer shrink-0"
                        >
                          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              {/* Clinics List */}
              <div className="lg:col-span-5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-bold text-slate-900">
                    العيادات المسجلة ({filteredDraftClinics.length})
                  </h3>
                  <button
                    type="button"
                    onClick={() => setShowAddClinic((v) => !v)}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-teal-800 hover:text-teal-900 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>إضافة عيادة</span>
                  </button>
                </div>

                <div className="flex flex-wrap gap-1 p-1 bg-slate-100 rounded-lg">
                  <button
                    type="button"
                    onClick={() => setSectionFilter('all')}
                    className={`px-2.5 py-1 text-[11px] font-semibold rounded-md cursor-pointer ${
                      sectionFilter === 'all'
                        ? 'bg-white text-slate-900 shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    كل الأقسام
                  </button>
                  {draftSections.map((sec) => (
                    <button
                      key={sec.id}
                      type="button"
                      onClick={() => setSectionFilter(sec.id)}
                      className={`px-2.5 py-1 text-[11px] font-semibold rounded-md cursor-pointer ${
                        sectionFilter === sec.id
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {sec.label}
                    </button>
                  ))}
                </div>

                {showAddClinic && (
                  <div className="p-4 rounded-xl border border-teal-700/30 bg-teal-50/40 space-y-3">
                    <p className="text-xs font-bold text-slate-900">عيادة جديدة</p>
                    <input
                      type="text"
                      value={newClinicName}
                      onChange={(e) => setNewClinicName(e.target.value)}
                      placeholder="اسم العيادة (مثال: عيادة الأطفال)"
                      className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-xs"
                    />
                    <div className="grid grid-cols-2 gap-2">
                      <select
                        value={newClinicCategory}
                        onChange={(e) => setNewClinicCategory(e.target.value as ClinicCategory)}
                        className="bg-white border border-slate-300 rounded-lg px-2.5 py-2 text-xs"
                      >
                        {draftSections.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.label}
                          </option>
                        ))}
                      </select>
                      <input
                        type="text"
                        value={newClinicFloor}
                        onChange={(e) => setNewClinicFloor(e.target.value)}
                        placeholder="الدور / الجناح"
                        className="bg-white border border-slate-300 rounded-lg px-3 py-2 text-xs"
                      />
                    </div>
                    <input
                      type="tel"
                      dir="ltr"
                      value={newClinicPhone}
                      onChange={(e) => setNewClinicPhone(e.target.value)}
                      placeholder="أدخل رقم تليفون العيادة يدوياً (اختياري)"
                      className="w-full text-right bg-white border border-slate-300 rounded-lg px-3 py-2 text-xs font-mono tabular-nums"
                    />
                    <input
                      type="text"
                      value={newClinicDesc}
                      onChange={(e) => setNewClinicDesc(e.target.value)}
                      placeholder="وصف مختصر للعيادة"
                      className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-xs"
                    />
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setShowAddClinic(false)}
                        className="px-3 py-1.5 text-xs text-slate-600 cursor-pointer"
                      >
                        إلغاء
                      </button>
                      <button
                        type="button"
                        onClick={handleCreateClinic}
                        className="px-3.5 py-1.5 text-xs font-semibold text-white bg-teal-700 rounded-lg cursor-pointer"
                      >
                        إضافة للقائمة
                      </button>
                    </div>
                  </div>
                )}

                <div className="space-y-2">
                  {filteredDraftClinics.map((c) => {
                    const active = c.id === selectedClinic?.id;
                    return (
                      <div
                        key={c.id}
                        className={`p-3 rounded-lg border flex items-center justify-between gap-2 transition-colors ${
                          active
                            ? 'border-teal-700 bg-teal-50/40'
                            : 'border-slate-200 bg-white hover:border-slate-300'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => setSelectedEditClinicId(c.id)}
                          className="flex-1 text-right min-w-0 cursor-pointer"
                        >
                          <p className="text-sm font-semibold text-slate-900 truncate">
                            {c.code}. {c.name}
                          </p>
                          <p className="text-xs text-slate-500 tabular-nums">
                            {c.isClosed ? 'مغلقة مؤقتاً' : 'مفتوحة للحجز'}
                            {c.availableSlots.length > 0 ? ` · ${c.availableSlots.length} مواعيد` : ''}
                            {c.durationMinutes > 0 ? ` · ${c.durationMinutes} د` : ''}
                            {c.phone ? ` · ${c.phone}` : ''}
                          </p>
                        </button>

                        <button
                          type="button"
                          disabled={togglingClinicId === c.id}
                          onClick={() => void handleToggleClinicClosed(c.id)}
                          title={c.isClosed ? 'فتح العيادة للحجز' : 'قفل العيادة مؤقتاً'}
                          className={`px-2.5 py-1.5 rounded-md text-xs font-semibold inline-flex items-center gap-1 shrink-0 cursor-pointer transition-colors disabled:opacity-60 ${
                            c.isClosed
                              ? 'bg-rose-50 text-rose-700 border border-rose-200 hover:bg-rose-100'
                              : 'bg-teal-50 text-teal-800 border border-teal-200 hover:bg-teal-100'
                          }`}
                        >
                          {c.isClosed ? (
                            <>
                              <Lock className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>مغلقة</span>
                            </>
                          ) : (
                            <>
                              <LockOpen className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>مفتوحة</span>
                            </>
                          )}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Selected Clinic Editor */}
              {selectedClinic && (
                <div className="lg:col-span-7 bg-slate-50 border border-slate-200 rounded-xl p-5 space-y-5">
                  <div className="flex items-center justify-between gap-3 pb-3 border-b border-slate-200">
                    <div>
                      <h3 className="font-display text-base font-bold text-slate-900">
                        تعديل بيانات: {selectedClinic.name}
                      </h3>
                      <p className="text-xs text-slate-500">
                        يمكنك تغيير الاسم والوصف والمواعيد أو قفل العيادة مؤقتاً
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={togglingClinicId === selectedClinic.id}
                        onClick={() => void handleToggleClinicClosed(selectedClinic.id)}
                        className={`px-2.5 py-1.5 rounded-md text-xs font-semibold inline-flex items-center gap-1 cursor-pointer transition-colors disabled:opacity-60 ${
                          selectedClinic.isClosed
                            ? 'bg-rose-50 text-rose-700 border border-rose-200 hover:bg-rose-100'
                            : 'bg-teal-50 text-teal-800 border border-teal-200 hover:bg-teal-100'
                        }`}
                      >
                        {selectedClinic.isClosed ? (
                          <>
                            <Lock className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>مغلقة (اضغط للفتح)</span>
                          </>
                        ) : (
                          <>
                            <LockOpen className="w-3.5 h-3.5" aria-hidden="true" />
                            <span>مفتوحة (اضغط للقفل)</span>
                          </>
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteClinic(selectedClinic.id)}
                        className="text-xs text-rose-700 hover:text-rose-800 inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>حذف العيادة</span>
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <label className="block text-xs font-medium text-slate-700">اسم العيادة</label>
                      <input
                        type="text"
                        value={selectedClinic.name}
                        onChange={(e) => updateClinic(selectedClinic.id, { name: e.target.value })}
                        className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-sm"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="block text-xs font-medium text-slate-700">القسم التابع له</label>
                      <select
                        value={selectedClinic.category}
                        onChange={(e) => {
                          const nextCatId = e.target.value;
                          const nextCatLabel =
                            draftSections.find((s) => s.id === nextCatId)?.label ??
                            selectedClinic.categoryLabel;
                          updateClinic(selectedClinic.id, {
                            category: nextCatId,
                            categoryLabel: nextCatLabel,
                          });
                        }}
                        className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-sm"
                      >
                        {draftSections.map((sec) => (
                          <option key={sec.id} value={sec.id}>
                            {sec.label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="space-y-1">
                      <label className="block text-xs font-medium text-slate-700">
                        الدور / الجناح
                      </label>
                      <input
                        type="text"
                        value={selectedClinic.floor}
                        onChange={(e) => updateClinic(selectedClinic.id, { floor: e.target.value })}
                        className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-sm"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="block text-xs font-medium text-slate-700">
                        الميعاد المثبت لبداية العمل / ساعات العمل
                      </label>
                      <input
                        type="text"
                        value={selectedClinic.workingHours}
                        onChange={(e) =>
                          updateClinic(selectedClinic.id, { workingHours: e.target.value })
                        }
                        placeholder="مثال: من 5:00 م إلى 9:00 م"
                        className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-sm"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="block text-xs font-medium text-slate-700">
                        الحد الأقصى اليومي للحجز (فرد)
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={200}
                        value={selectedClinic.dailyLimit ?? 30}
                        onChange={(e) =>
                          updateClinic(selectedClinic.id, {
                            dailyLimit: Math.max(1, Number(e.target.value) || 30),
                          })
                        }
                        className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-sm tabular-nums"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="block text-xs font-medium text-slate-700">
                        مدة الكشف بالدقائق (اختياري)
                      </label>
                      <input
                        type="number"
                        min={0}
                        max={240}
                        value={selectedClinic.durationMinutes > 0 ? selectedClinic.durationMinutes : ''}
                        onChange={(e) => {
                          const raw = e.target.value.trim();
                          updateClinic(selectedClinic.id, {
                            durationMinutes: raw ? Math.max(0, Number(raw) || 0) : 0,
                          });
                        }}
                        placeholder="أدخل الدقائق يدوياً (اختياري)"
                        className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-sm tabular-nums"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="block text-xs font-medium text-slate-700">
                        رقم تليفون العيادة
                      </label>
                      <input
                        type="tel"
                        dir="ltr"
                        value={selectedClinic.phone ?? ''}
                        onChange={(e) =>
                          updateClinic(selectedClinic.id, { phone: e.target.value })
                        }
                        placeholder="أدخل رقم تليفون العيادة يدوياً"
                        className="w-full text-right bg-white border border-slate-300 rounded-lg px-3 py-2 text-sm font-mono tabular-nums"
                      />
                    </div>
                  </div>

                  <div className="space-y-1">
                    <label className="block text-xs font-medium text-slate-700">الوصف الطبي</label>
                    <textarea
                      rows={2}
                      value={selectedClinic.shortDescription}
                      onChange={(e) =>
                        updateClinic(selectedClinic.id, { shortDescription: e.target.value })
                      }
                      className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-sm"
                    />
                  </div>

                  {/* Working Days of Week */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <label className="block text-xs font-medium text-slate-700">
                        أيام العمل الأسبوعية
                      </label>
                      {selectedClinic.workingDays && selectedClinic.workingDays.length > 0 && (
                        <button
                          type="button"
                          onClick={() => updateClinic(selectedClinic.id, { workingDays: undefined })}
                          className="text-[11px] font-medium text-teal-800 hover:underline cursor-pointer"
                        >
                          تفعيل طوال الأسبوع
                        </button>
                      )}
                    </div>
                    <div className="grid grid-cols-4 sm:grid-cols-7 gap-1.5">
                      {WEEKDAYS_ARABIC.map((day) => {
                        const activeDays =
                          selectedClinic.workingDays && selectedClinic.workingDays.length > 0
                            ? selectedClinic.workingDays
                            : WEEKDAYS_ARABIC.map((w) => w.id);
                        const isSelected = activeDays.includes(day.id);
                        return (
                          <button
                            key={day.id}
                            type="button"
                            onClick={() => {
                              const nextDays = isSelected
                                ? activeDays.filter((d) => d !== day.id)
                                : [...activeDays, day.id];
                              if (nextDays.length === 0) return;
                              updateClinic(selectedClinic.id, {
                                workingDays: nextDays.length === 7 ? undefined : nextDays,
                              });
                            }}
                            className={`py-1.5 px-2 rounded-md border text-xs font-medium transition-colors cursor-pointer ${
                              isSelected
                                ? 'bg-teal-700 text-white border-teal-700'
                                : 'bg-white text-slate-500 border-slate-200 hover:border-slate-300'
                            }`}
                          >
                            {day.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Services */}
                  <div className="space-y-2">
                    <label className="block text-xs font-medium text-slate-700">
                      الخدمات والبنود داخل العيادة
                    </label>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={newServiceInput}
                        onChange={(e) => setNewServiceInput(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            handleAddService();
                          }
                        }}
                        placeholder="أضف خدمة جديدة..."
                        className="flex-1 bg-white border border-slate-300 rounded-lg px-3 py-1.5 text-xs"
                      />
                      <button
                        type="button"
                        onClick={handleAddService}
                        className="px-3 py-1.5 text-xs font-semibold text-white bg-slate-900 hover:bg-teal-700 rounded-lg cursor-pointer"
                      >
                        إضافة
                      </button>
                    </div>
                    <div className="space-y-1.5">
                      {selectedClinic.services.map((srv, idx) => (
                        <div
                          key={idx}
                          className="flex items-center justify-between gap-2 bg-white border border-slate-200 rounded-md px-2.5 py-1 text-xs"
                        >
                          <input
                            type="text"
                            value={srv}
                            onChange={(e) => handleUpdateService(idx, e.target.value)}
                            aria-label={`تعديل البند ${idx + 1}`}
                            className="flex-1 bg-transparent text-slate-800 py-1 px-1 focus:outline-none focus:bg-slate-50 rounded"
                          />
                          <button
                            type="button"
                            onClick={() => handleRemoveService(idx)}
                            className="text-slate-400 hover:text-rose-700 cursor-pointer shrink-0 p-1"
                            aria-label={`حذف ${srv}`}
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Available Time Slots */}
                  <div className="space-y-2">
                    <label className="block text-xs font-medium text-slate-700">
                      المواعيد اليومية المتاحة للعيادة
                    </label>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={newSlotInput}
                        onChange={(e) => setNewSlotInput(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            handleAddSlot();
                          }
                        }}
                        placeholder="مثال: 02:30 م"
                        className="flex-1 bg-white border border-slate-300 rounded-lg px-3 py-1.5 text-xs"
                      />
                      <button
                        type="button"
                        onClick={handleAddSlot}
                        className="px-3 py-1.5 text-xs font-semibold text-white bg-slate-900 hover:bg-teal-700 rounded-lg cursor-pointer"
                      >
                        إضافة موعد
                      </button>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {selectedClinic.availableSlots.length === 0 ? (
                        <p className="text-xs text-slate-500">
                          لا توجد توقيتات مضافة — العيادة مفتوحة بالحجز اليومي ويمكنك إضافة
                          التوقيتات يدوياً أعلاه.
                        </p>
                      ) : (
                        selectedClinic.availableSlots.map((slot) => (
                          <div
                            key={slot}
                            className="inline-flex items-center gap-1.5 bg-white border border-slate-200 rounded-md px-2.5 py-1 text-xs tabular-nums"
                          >
                            <span>{slot}</span>
                            <button
                              type="button"
                              onClick={() => handleRemoveSlot(slot)}
                              className="text-slate-400 hover:text-rose-700 cursor-pointer"
                              aria-label={`حذف ${slot}`}
                            >
                              <X className="w-3 h-3" />
                            </button>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                </div>
              )}
              </div>

              {/* Bookings Reset Card */}
              <div className="p-4 rounded-xl border border-amber-200 bg-amber-50/50 space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">
                      إعادة ضبط الحجوزات وأرقام الدور
                    </h3>
                    <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">
                      يمكنك إعادة ضبط حدود ومواعيد الحجز للعيادات للوضع الافتراضي أو تصفير سجل الحجوزات وعدادات الدور لتبدأ الأرقام من جديد.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {!confirmResetBookingsConfig ? (
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => setConfirmResetBookingsConfig(true)}
                        className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-amber-900 bg-white hover:bg-amber-100 border border-amber-300 rounded-lg cursor-pointer"
                      >
                        <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>ضبط حدود ومواعيد الحجز افتراضياً</span>
                      </button>
                    ) : (
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() => void handleResetBookingsConfig()}
                          className="px-3 py-2 text-xs font-bold text-white bg-amber-700 hover:bg-amber-800 rounded-lg cursor-pointer"
                        >
                          تأكيد إعادة ضبط المواعيد والحدود
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmResetBookingsConfig(false)}
                          className="px-2.5 py-2 text-xs text-slate-600 cursor-pointer"
                        >
                          تراجع
                        </button>
                      </div>
                    )}

                    {!confirmClearBookings ? (
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => setConfirmClearBookings(true)}
                        className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-rose-800 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded-lg cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>تصفير سجل الحجوزات وأرقام الدور ({bookingsCount})</span>
                      </button>
                    ) : (
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() => void handleClearAll()}
                          className="px-3 py-2 text-xs font-bold text-white bg-rose-700 hover:bg-rose-800 rounded-lg cursor-pointer"
                        >
                          تأكيد تصفير الحجوزات والعدادات
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmClearBookings(false)}
                          className="px-2.5 py-2 text-xs text-slate-600 cursor-pointer"
                        >
                          تراجع
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'rooms' && (
            <div className="space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-3 pb-3 border-b border-slate-200">
                <div className="flex items-start gap-2.5">
                  <div className="p-2 rounded-lg bg-teal-50 text-teal-700 shrink-0">
                    <BedDouble className="w-5 h-5" aria-hidden="true" />
                  </div>
                  <div>
                    <h3 className="text-sm sm:text-base font-bold text-slate-900">
                      إدارة الغرف (100 - 140) والأسعار والملاحظات والحجز والقفل
                    </h3>
                    <p className="text-xs text-slate-600 mt-0.5">
                      تحكم كامل في تعديل رقم كل غرفة، تحديد السعر، إضافة ملاحظات، قفل/فتح الغرفة، وتحديد ما إذا كانت محجوزة أم متاحة.
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowAddRoom((v) => !v)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>إضافة غرفة</span>
                  </button>
                  {onResetRoomsDefaults && (
                    confirmResetRooms ? (
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={saving}
                          onClick={async () => {
                            setSaving(true);
                            setErrorMsg('');
                            try {
                              const resetList = await onResetRoomsDefaults();
                              setDraftRooms(resetList.map((r) => ({ ...r })));
                              setConfirmResetRooms(false);
                              setRoomNotice('تمت استعادة الغرف الافتراضية (100 - 140) بنجاح.');
                            } catch (err) {
                              setErrorMsg(
                                err instanceof Error ? err.message : 'تعذر استعادة الغرف الافتراضية.'
                              );
                            } finally {
                              setSaving(false);
                            }
                          }}
                          className="px-2.5 py-1.5 text-xs font-semibold text-white bg-rose-700 hover:bg-rose-800 rounded-lg cursor-pointer"
                        >
                          تأكيد إعادة ضبط 100-140
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmResetRooms(false)}
                          className="px-2 py-1.5 text-xs text-slate-600 cursor-pointer"
                        >
                          تراجع
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmResetRooms(true)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
                      >
                        <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>ضبط 100 - 140</span>
                      </button>
                    )
                  )}
                </div>
              </div>

              {roomNotice && (
                <div
                  role="status"
                  className="p-3 rounded-lg bg-teal-50 border border-teal-200 text-xs sm:text-sm font-medium text-teal-900"
                >
                  {roomNotice}
                </div>
              )}

              {showAddRoom && (
                <div className="p-4 rounded-xl border border-teal-700/30 bg-teal-50/40 space-y-3">
                  <p className="text-xs font-bold text-slate-900">إضافة غرفة جديدة</p>
                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                    <div className="sm:col-span-3 space-y-1">
                      <label className="block text-[11px] font-medium text-slate-700">
                        رقم الغرفة
                      </label>
                      <input
                        type="text"
                        maxLength={30}
                        value={newRoomNumber}
                        onChange={(e) => setNewRoomNumber(e.target.value)}
                        placeholder="مثال: 141"
                        className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-xs tabular-nums"
                      />
                    </div>
                    <div className="sm:col-span-3 space-y-1">
                      <label className="block text-[11px] font-medium text-slate-700">
                        السعر (ج.م)
                      </label>
                      <input
                        type="number"
                        min={0}
                        max={1000000}
                        step="any"
                        value={newRoomPrice}
                        onChange={(e) => setNewRoomPrice(e.target.value)}
                        className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-xs tabular-nums"
                      />
                    </div>
                    <div className="sm:col-span-6 space-y-1">
                      <label className="block text-[11px] font-medium text-slate-700">
                        ملاحظات الغرفة (اختياري)
                      </label>
                      <input
                        type="text"
                        maxLength={300}
                        value={newRoomNotes}
                        onChange={(e) => setNewRoomNotes(e.target.value)}
                        placeholder="مثال: غرفة عناية مركزة / تجهيز خاص"
                        className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-xs"
                      />
                    </div>
                  </div>
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setShowAddRoom(false)}
                      className="px-3 py-1.5 text-xs text-slate-600 cursor-pointer"
                    >
                      إلغاء
                    </button>
                    <button
                      type="button"
                      onClick={handleAddRoom}
                      className="px-3.5 py-1.5 text-xs font-semibold text-white bg-teal-700 rounded-lg cursor-pointer"
                    >
                      إضافة الغرفة
                    </button>
                  </div>
                </div>
              )}

              {/* Search, Filter & Bulk Price Bar */}
              <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <div className="inline-flex flex-wrap gap-1 p-1 bg-slate-200/70 rounded-lg">
                    {(
                      [
                        { id: 'all', label: `الكل (${draftRooms.length})` },
                        {
                          id: 'available',
                          label: `متاحة (${draftRooms.filter((r) => !r.isLocked && !r.isBooked).length})`,
                        },
                        {
                          id: 'booked',
                          label: `محجوزة (${draftRooms.filter((r) => r.isBooked).length})`,
                        },
                        {
                          id: 'locked',
                          label: `مقفولة (${draftRooms.filter((r) => r.isLocked).length})`,
                        },
                      ] as const
                    ).map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => setRoomFilter(f.id)}
                        className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors cursor-pointer tabular-nums ${
                          roomFilter === f.id
                            ? 'bg-white text-slate-900 shadow-xs'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>

                  <div className="relative">
                    <Search
                      className="w-3.5 h-3.5 text-slate-400 absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
                      aria-hidden="true"
                    />
                    <input
                      type="text"
                      value={roomSearch}
                      onChange={(e) => setRoomSearch(e.target.value)}
                      placeholder="بحث برقم الغرفة أو الملاحظة..."
                      className="bg-white border border-slate-300 rounded-lg pr-8 pl-3 py-1.5 text-xs text-slate-900 w-48"
                    />
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    min={0}
                    max={1000000}
                    step="any"
                    value={bulkPriceInput}
                    onChange={(e) => setBulkPriceInput(e.target.value)}
                    placeholder="سعر موحد لكل الغرف"
                    className="w-36 bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs tabular-nums"
                  />
                  <button
                    type="button"
                    onClick={handleApplyBulkPrice}
                    className="px-3 py-1.5 text-xs font-semibold text-slate-800 bg-white border border-slate-300 hover:bg-slate-100 rounded-lg cursor-pointer whitespace-nowrap"
                  >
                    تطبيق على الكل
                  </button>
                </div>
              </div>

              {/* Rooms List */}
              <div className="space-y-2.5">
                {filteredDraftRooms.length === 0 ? (
                  <div className="p-8 bg-white border border-slate-200 rounded-xl text-center text-xs text-slate-500">
                    لا توجد غرف مطابقة للبحث أو التصفية الحالية.
                  </div>
                ) : (
                  filteredDraftRooms.map((room) => {
                    const isBusy = busyRoomId === room.id;
                    return (
                      <div
                        key={room.id}
                        className={`p-3.5 rounded-xl border space-y-3 ${
                          room.isLocked
                            ? 'bg-rose-50/40 border-rose-200'
                            : room.isBooked
                            ? 'bg-amber-50/40 border-amber-200'
                            : 'bg-white border-slate-200'
                        }`}
                      >
                        <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
                          <div className="sm:col-span-2 space-y-1">
                            <label className="block text-[11px] font-medium text-slate-600">
                              رقم الغرفة
                            </label>
                            <input
                              type="text"
                              maxLength={30}
                              value={room.roomNumber}
                              onChange={(e) =>
                                updateRoomDraft(room.id, { roomNumber: e.target.value })
                              }
                              className="w-full bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs font-bold text-slate-900 tabular-nums"
                            />
                          </div>

                          <div className="sm:col-span-2 space-y-1">
                            <label className="block text-[11px] font-medium text-slate-600">
                              السعر (ج.م)
                            </label>
                            <input
                              type="number"
                              min={0}
                              max={1000000}
                              step="any"
                              value={room.price}
                              onChange={(e) => {
                                const raw = e.target.value;
                                const parsed = raw === '' ? 0 : Number(raw);
                                updateRoomDraft(room.id, {
                                  price:
                                    Number.isFinite(parsed) && parsed >= 0
                                      ? Math.min(1000000, parsed)
                                      : 0,
                                });
                              }}
                              className="w-full bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-teal-900 tabular-nums"
                            />
                          </div>

                          <div className="sm:col-span-4 space-y-1">
                            <label className="block text-[11px] font-medium text-slate-600">
                              ملاحظات الغرفة
                            </label>
                            <input
                              type="text"
                              maxLength={300}
                              value={room.notes ?? ''}
                              onChange={(e) =>
                                updateRoomDraft(room.id, { notes: e.target.value })
                              }
                              placeholder="أضف ملاحظة للغرفة..."
                              className="w-full bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs text-slate-900"
                            />
                          </div>

                          <div className="sm:col-span-4 flex flex-wrap items-center justify-end gap-1.5">
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleToggleRoomLock(room.id)}
                              title={room.isLocked ? 'فتح الغرفة' : 'قفل الغرفة'}
                              className={`px-2.5 py-1.5 rounded-md text-xs font-semibold inline-flex items-center gap-1 cursor-pointer transition-colors disabled:opacity-60 ${
                                room.isLocked
                                  ? 'bg-rose-50 text-rose-700 border border-rose-200 hover:bg-rose-100'
                                  : 'bg-teal-50 text-teal-800 border border-teal-200 hover:bg-teal-100'
                              }`}
                            >
                              {room.isLocked ? (
                                <>
                                  <Lock className="w-3.5 h-3.5" aria-hidden="true" />
                                  <span>مقفولة (فتح)</span>
                                </>
                              ) : (
                                <>
                                  <LockOpen className="w-3.5 h-3.5" aria-hidden="true" />
                                  <span>مفتوحة (قفل)</span>
                                </>
                              )}
                            </button>

                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleToggleRoomBooked(room.id)}
                              title={room.isBooked ? 'تحديد كغير محجوزة' : 'تحديد كمحجوزة'}
                              className={`px-2.5 py-1.5 rounded-md text-xs font-semibold inline-flex items-center gap-1 cursor-pointer transition-colors disabled:opacity-60 ${
                                room.isBooked
                                  ? 'bg-amber-100 text-amber-900 border border-amber-300 hover:bg-amber-200'
                                  : 'bg-emerald-50 text-emerald-800 border border-emerald-200 hover:bg-emerald-100'
                              }`}
                            >
                              {room.isBooked ? (
                                <>
                                  <BedDouble className="w-3.5 h-3.5" aria-hidden="true" />
                                  <span>محجوزة</span>
                                </>
                              ) : (
                                <>
                                  <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                                  <span>غير محجوزة</span>
                                </>
                              )}
                            </button>

                            {draftRooms.length > 1 && (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => handleDeleteRoom(room.id)}
                                aria-label={`حذف غرفة ${room.roomNumber}`}
                                className="p-1.5 text-slate-400 hover:text-rose-700 cursor-pointer"
                              >
                                <Trash2 className="w-4 h-4" aria-hidden="true" />
                              </button>
                            )}
                          </div>
                        </div>
                        {room.patientName && room.patientName.trim().length > 0 && (
                          <div className="pt-2 border-t border-amber-200/70 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-amber-900">
                            <span className="font-semibold">
                              محجوزة للمريض: {room.patientName}
                            </span>
                            {typeof room.patientAge === 'number' && room.patientAge > 0 && (
                              <span className="tabular-nums">السن: {room.patientAge}</span>
                            )}
                            {room.patientPhone && (
                              <span dir="ltr" className="tabular-nums font-mono">
                                {room.patientPhone}
                              </span>
                            )}
                            {room.nationalId && (
                              <span className="tabular-nums font-mono">
                                البطاقة: {room.nationalId}
                              </span>
                            )}
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          )}

          {activeTab === 'visit-types' && (
            <div className="space-y-5">
              <div className="space-y-2">
                <h3 className="text-sm font-bold text-slate-900">
                  إدارة أنواع الكشف (أول مرة / إعادة / بنود مخصصة)
                </h3>
                <p className="text-xs text-slate-500">
                  يمكنك تعديل مسميات أنواع الكشف أو تفعيلها أو إضافة بنود جديدة تظهر مباشرة في
                  العيادات ونموذج الحجز.
                </p>
              </div>

              <div className="space-y-3">
                {draftSettings.visitTypes.map((vt, idx) => (
                  <div
                    key={vt.id}
                    className="p-4 bg-slate-50 border border-slate-200 rounded-xl grid grid-cols-1 sm:grid-cols-12 gap-3 items-center"
                  >
                    <div className="sm:col-span-4">
                      <input
                        type="text"
                        value={vt.label}
                        onChange={(e) => {
                          const val = e.target.value;
                          setDraftSettings((prev) => ({
                            ...prev,
                            visitTypes: prev.visitTypes.map((item, i) =>
                              i === idx ? { ...item, label: val } : item
                            ),
                          }));
                        }}
                        className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-sm font-semibold"
                      />
                    </div>
                    <div className="sm:col-span-5">
                      <input
                        type="text"
                        value={vt.note}
                        onChange={(e) => {
                          const val = e.target.value;
                          setDraftSettings((prev) => ({
                            ...prev,
                            visitTypes: prev.visitTypes.map((item, i) =>
                              i === idx ? { ...item, note: val } : item
                            ),
                          }));
                        }}
                        className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-xs"
                      />
                    </div>
                    <div className="sm:col-span-3 flex items-center justify-end gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          setDraftSettings((prev) => ({
                            ...prev,
                            visitTypes: prev.visitTypes.map((item, i) =>
                              i === idx ? { ...item, enabled: !item.enabled } : item
                            ),
                          }))
                        }
                        className={`px-3 py-1.5 text-xs font-semibold rounded-md border cursor-pointer ${
                          vt.enabled
                            ? 'bg-teal-50 text-teal-800 border-teal-200'
                            : 'bg-slate-200 text-slate-600 border-slate-300'
                        }`}
                      >
                        {vt.enabled ? 'مفعل' : 'معطل'}
                      </button>
                      {draftSettings.visitTypes.length > 1 && (
                        <button
                          type="button"
                          onClick={() =>
                            setDraftSettings((prev) => ({
                              ...prev,
                              visitTypes: prev.visitTypes.filter((_, i) => i !== idx),
                            }))
                          }
                          aria-label={`حذف ${vt.label}`}
                          className="p-1.5 text-slate-400 hover:text-rose-700 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>

              <div className="p-4 bg-white border border-slate-200 rounded-xl space-y-3">
                <p className="text-xs font-bold text-slate-900">إضافة بند كشف جديد</p>
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                  <input
                    type="text"
                    value={newVisitLabel}
                    onChange={(e) => setNewVisitLabel(e.target.value)}
                    placeholder="اسم البند (مثال: استشارة طبية سريعة)"
                    className="sm:col-span-4 bg-slate-50 border border-slate-300 rounded-lg px-3 py-2 text-xs"
                  />
                  <input
                    type="text"
                    value={newVisitNote}
                    onChange={(e) => setNewVisitNote(e.target.value)}
                    placeholder="وصف مختصر للبند"
                    className="sm:col-span-6 bg-slate-50 border border-slate-300 rounded-lg px-3 py-2 text-xs"
                  />
                  <button
                    type="button"
                    onClick={handleAddVisitType}
                    className="sm:col-span-2 px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg cursor-pointer"
                  >
                    إضافة البند
                  </button>
                </div>
              </div>
            </div>
          )}

          {activeTab === 'form-fields' && (
            <div className="space-y-6">
              {/* General Info */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 p-4 bg-slate-50 border border-slate-200 rounded-xl">
                <div className="space-y-1.5">
                  <label className="block text-xs font-semibold text-slate-700">
                    اسم المركز / العيادات
                  </label>
                  <input
                    type="text"
                    value={draftSettings.centerName}
                    onChange={(e) =>
                      setDraftSettings((prev) => ({ ...prev, centerName: e.target.value }))
                    }
                    className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-sm"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="block text-xs font-semibold text-slate-700">
                    رقم هاتف الاستعلامات
                  </label>
                  <input
                    type="text"
                    value={draftSettings.hotline}
                    onChange={(e) =>
                      setDraftSettings((prev) => ({ ...prev, hotline: e.target.value }))
                    }
                    className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-sm tabular-nums"
                  />
                </div>
              </div>

              {/* Center Logo Management */}
              <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="flex items-center gap-3.5">
                    <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-xl bg-white border border-slate-300 p-1.5 shrink-0 flex items-center justify-center overflow-hidden">
                      <img
                        src={draftSettings.logoUrl || DEFAULT_CENTER_LOGO}
                        onError={(e) => {
                          e.currentTarget.src = DEFAULT_CENTER_LOGO;
                        }}
                        alt={`معاينة شعار ${draftSettings.centerName}`}
                        className="w-full h-full object-contain"
                      />
                    </div>
                    <div className="space-y-1">
                      <p className="inline-flex items-center gap-1.5 text-sm font-bold text-slate-900">
                        <ImageIcon className="w-4 h-4 text-teal-700 shrink-0" aria-hidden="true" />
                        <span>تغيير شعار / لوجو المركز</span>
                      </p>
                      <p className="text-xs text-slate-600 leading-relaxed">
                        يظهر الشعار في شاشة الدخول، القائمة الجانبية، بوابة الحجز، التذكرة الإلكترونية، والروشتة.
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <label className="inline-flex items-center justify-center gap-1.5 min-h-[42px] px-3.5 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors whitespace-nowrap cursor-pointer">
                      <Upload className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      <span>رفع شعار من الجهاز</span>
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp,image/gif"
                        className="sr-only"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          e.target.value = '';
                          if (!file) return;
                          if (!file.type.startsWith('image/')) {
                            setErrorMsg('يرجى اختيار ملف صورة صالح (PNG أو JPG أو WebP).');
                            return;
                          }
                          setErrorMsg('');
                          const objectUrl = URL.createObjectURL(file);
                          const img = new window.Image();
                          img.onload = () => {
                            try {
                              const maxDim = 256;
                              const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
                              const targetW = Math.max(1, Math.round((img.width || 128) * scale));
                              const targetH = Math.max(1, Math.round((img.height || 128) * scale));
                              const canvas = document.createElement('canvas');
                              canvas.width = targetW;
                              canvas.height = targetH;
                              const ctx = canvas.getContext('2d');
                              if (!ctx) {
                                setErrorMsg('تعذر معالجة الصورة في المتصفح.');
                                return;
                              }
                              ctx.clearRect(0, 0, targetW, targetH);
                              ctx.drawImage(img, 0, 0, targetW, targetH);

                              let encoded = canvas.toDataURL('image/png');
                              if (encoded.length > 60000) {
                                ctx.fillStyle = '#ffffff';
                                ctx.fillRect(0, 0, targetW, targetH);
                                ctx.drawImage(img, 0, 0, targetW, targetH);
                                encoded = canvas.toDataURL('image/jpeg', 0.85);
                              }
                              if (encoded.length > 90000) {
                                encoded = canvas.toDataURL('image/jpeg', 0.65);
                              }
                              if (encoded.length > 115000) {
                                setErrorMsg('حجم الصورة كبير جداً بعد الضغط، يرجى اختيار صورة أصغر.');
                                return;
                              }
                              setDraftSettings((prev) => ({ ...prev, logoUrl: encoded }));
                            } finally {
                              URL.revokeObjectURL(objectUrl);
                            }
                          };
                          img.onerror = () => {
                            URL.revokeObjectURL(objectUrl);
                            setErrorMsg('تعذر قراءة ملف الصورة المختار.');
                          };
                          img.src = objectUrl;
                        }}
                      />
                    </label>

                    <button
                      type="button"
                      onClick={() =>
                        setDraftSettings((prev) => ({ ...prev, logoUrl: DEFAULT_CENTER_LOGO }))
                      }
                      className="inline-flex items-center justify-center gap-1.5 min-h-[42px] px-3.5 py-2 text-xs font-semibold text-slate-700 bg-white hover:bg-slate-100 border border-slate-300 rounded-lg transition-colors whitespace-nowrap cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      <span>استعادة الافتراضي</span>
                    </button>
                  </div>
                </div>

                <div className="space-y-1">
                  <label className="block text-[11px] font-semibold text-slate-600">
                    أو أدخل رابط الشعار مباشرة (اختياري)
                  </label>
                  <input
                    type="text"
                    dir="ltr"
                    maxLength={120000}
                    value={draftSettings.logoUrl ?? ''}
                    onChange={(e) =>
                      setDraftSettings((prev) => ({ ...prev, logoUrl: e.target.value }))
                    }
                    placeholder={DEFAULT_CENTER_LOGO}
                    className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-xs font-mono text-slate-800"
                  />
                </div>
              </div>

              {/* Standalone Web Link (Separated from AI Studio) */}
              <div className="p-4 rounded-xl border border-teal-200 bg-teal-50/50 space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-0.5">
                    <p className="inline-flex items-center gap-1.5 text-sm font-bold text-slate-900">
                      <Globe className="w-4 h-4 text-teal-700 shrink-0" aria-hidden="true" />
                      <span>رابط الويب المستقل للبرنامج</span>
                    </p>
                    <p className="text-xs text-slate-600">
                      استخدم هذا الرابط المباشر لفتح البرنامج أو مشاركته مع الإدارة والمحطات في نافذة مستقلة خارج بيئة AI Studio.
                    </p>
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                  <input
                    type="text"
                    readOnly
                    dir="ltr"
                    value={standaloneWebUrl}
                    onFocus={(e) => e.currentTarget.select()}
                    aria-label="رابط الويب المستقل للبرنامج"
                    className="flex-1 min-w-0 bg-white border border-slate-300 rounded-lg px-3 py-2.5 text-xs font-mono text-slate-800 select-all"
                  />
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <a
                      href={standaloneWebUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center justify-center gap-1.5 min-h-[42px] px-3.5 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors whitespace-nowrap"
                    >
                      <Globe className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      <span>رابط الويب المستقل للبرنامج</span>
                      <ExternalLink className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    </a>
                    <button
                      type="button"
                      onClick={() => {
                        void navigator.clipboard
                          ?.writeText(standaloneWebUrl)
                          .then(() => {
                            setCopiedWebUrl(true);
                            window.setTimeout(() => setCopiedWebUrl(false), 2000);
                          })
                          .catch(() => {});
                      }}
                      title={standaloneWebUrl}
                      className="inline-flex items-center justify-center gap-1.5 min-h-[42px] px-3.5 py-2 text-xs font-semibold text-slate-800 bg-white hover:bg-slate-50 border border-slate-300 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                    >
                      {copiedWebUrl ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-700 shrink-0" aria-hidden="true" />
                          <span>تم نسخ رابط الويب</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5 text-teal-700 shrink-0" aria-hidden="true" />
                          <span>نسخ رابط الويب</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>
              </div>

              {/* Booking Page Maintenance Lock */}
              <div
                className={`p-4 rounded-xl border space-y-3 ${
                  draftSettings.bookingPageLocked
                    ? 'bg-rose-50/70 border-rose-200'
                    : 'bg-white border-slate-200'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-bold text-slate-900">
                      قفل صفحة الحجز للصيانة أو تحديث البيانات
                    </p>
                    <p className="text-xs text-slate-600 mt-0.5">
                      عند التفعيل تتوقف الحجوزات الجديدة مؤقتاً وتظهر رسالة الصيانة للمرضى.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setDraftSettings((prev) => ({
                        ...prev,
                        bookingPageLocked: !prev.bookingPageLocked,
                      }))
                    }
                    className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-lg border transition-colors cursor-pointer ${
                      draftSettings.bookingPageLocked
                        ? 'bg-rose-700 text-white border-rose-700 hover:bg-rose-800'
                        : 'bg-slate-100 text-slate-800 border-slate-300 hover:bg-slate-200'
                    }`}
                  >
                    {draftSettings.bookingPageLocked ? (
                      <>
                        <LockOpen className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>صفحة الحجز مقفولة (اضغط للفتح)</span>
                      </>
                    ) : (
                      <>
                        <Lock className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>قفل صفحة الحجز</span>
                      </>
                    )}
                  </button>
                </div>

                <div className="space-y-1">
                  <label className="block text-xs font-medium text-slate-700">
                    رسالة التوقف / الصيانة الظاهرة للمرضى
                  </label>
                  <input
                    type="text"
                    maxLength={400}
                    value={draftSettings.bookingPageLockMessage ?? DEFAULT_BOOKING_LOCK_MESSAGE}
                    onChange={(e) =>
                      setDraftSettings((prev) => ({
                        ...prev,
                        bookingPageLockMessage: e.target.value,
                      }))
                    }
                    placeholder={DEFAULT_BOOKING_LOCK_MESSAGE}
                    className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-xs text-slate-900"
                  />
                </div>
              </div>

              {/* Staff Home Page Update Alert Control */}
              {renderUpdateAlertCard()}

              {/* Built-in Optional Fields Toggles */}
              <div className="space-y-3">
                <h3 className="text-sm font-bold text-slate-900">بنود نموذج بيانات المريض</h3>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {/* National ID (14 digits) Setting */}
                  <div className="p-4 bg-white border border-slate-200 rounded-xl space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <p className="text-sm font-bold text-slate-900">رقم البطاقة (14 رقم)</p>
                        <p className="text-xs text-slate-500">
                          الرقم القومي للمريض المكون من 14 رقماً
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          setDraftSettings((prev) => ({
                            ...prev,
                            showNationalIdField: !prev.showNationalIdField,
                          }))
                        }
                        className={`px-3 py-1.5 text-xs font-semibold rounded-md border transition-colors cursor-pointer whitespace-nowrap ${
                          draftSettings.showNationalIdField
                            ? 'bg-teal-50 text-teal-800 border-teal-200 hover:bg-teal-100'
                            : 'bg-slate-100 text-slate-600 border-slate-300 hover:bg-slate-200'
                        }`}
                      >
                        {draftSettings.showNationalIdField ? 'ظاهر في الحجز' : 'مخفي'}
                      </button>
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100">
                      <span className="text-xs font-medium text-slate-600">حالة الإدخال:</span>
                      <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                        <button
                          type="button"
                          disabled={!draftSettings.showNationalIdField}
                          onClick={() =>
                            setDraftSettings((prev) => ({
                              ...prev,
                              requireNationalIdField: false,
                            }))
                          }
                          className={`px-3 py-1 text-xs font-semibold rounded-md transition-colors cursor-pointer disabled:opacity-50 ${
                            !draftSettings.requireNationalIdField
                              ? 'bg-white text-slate-900 shadow-xs'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          اختياري
                        </button>
                        <button
                          type="button"
                          disabled={!draftSettings.showNationalIdField}
                          onClick={() =>
                            setDraftSettings((prev) => ({
                              ...prev,
                              requireNationalIdField: true,
                            }))
                          }
                          className={`px-3 py-1 text-xs font-semibold rounded-md transition-colors cursor-pointer disabled:opacity-50 ${
                            draftSettings.requireNationalIdField
                              ? 'bg-teal-700 text-white shadow-xs'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          إجباري
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Address Setting */}
                  <div className="p-4 bg-white border border-slate-200 rounded-xl space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <p className="text-sm font-bold text-slate-900">العنوان</p>
                        <p className="text-xs text-slate-500">
                          عنوان سكن المريض (القرية / الشارع / المركز)
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          setDraftSettings((prev) => ({
                            ...prev,
                            showAddressField: !prev.showAddressField,
                          }))
                        }
                        className={`px-3 py-1.5 text-xs font-semibold rounded-md border transition-colors cursor-pointer whitespace-nowrap ${
                          draftSettings.showAddressField
                            ? 'bg-teal-50 text-teal-800 border-teal-200 hover:bg-teal-100'
                            : 'bg-slate-100 text-slate-600 border-slate-300 hover:bg-slate-200'
                        }`}
                      >
                        {draftSettings.showAddressField ? 'ظاهر في الحجز' : 'مخفي'}
                      </button>
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-100">
                      <span className="text-xs font-medium text-slate-600">حالة الإدخال:</span>
                      <div className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                        <button
                          type="button"
                          disabled={!draftSettings.showAddressField}
                          onClick={() =>
                            setDraftSettings((prev) => ({
                              ...prev,
                              requireAddressField: false,
                            }))
                          }
                          className={`px-3 py-1 text-xs font-semibold rounded-md transition-colors cursor-pointer disabled:opacity-50 ${
                            !draftSettings.requireAddressField
                              ? 'bg-white text-slate-900 shadow-xs'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          اختياري
                        </button>
                        <button
                          type="button"
                          disabled={!draftSettings.showAddressField}
                          onClick={() =>
                            setDraftSettings((prev) => ({
                              ...prev,
                              requireAddressField: true,
                            }))
                          }
                          className={`px-3 py-1 text-xs font-semibold rounded-md transition-colors cursor-pointer disabled:opacity-50 ${
                            draftSettings.requireAddressField
                              ? 'bg-teal-700 text-white shadow-xs'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          إجباري
                        </button>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label className="flex items-center justify-between p-3.5 bg-white border border-slate-200 rounded-lg cursor-pointer">
                    <span className="text-sm text-slate-800">إظهار حقل النوع (ذكر / أنثى)</span>
                    <input
                      type="checkbox"
                      checked={draftSettings.showGenderField}
                      onChange={(e) =>
                        setDraftSettings((prev) => ({
                          ...prev,
                          showGenderField: e.target.checked,
                        }))
                      }
                      className="w-4 h-4 accent-teal-700"
                    />
                  </label>
                  <label className="flex items-center justify-between p-3.5 bg-white border border-slate-200 rounded-lg cursor-pointer">
                    <span className="text-sm text-slate-800">إظهار حقل الملاحظات الأولية</span>
                    <input
                      type="checkbox"
                      checked={draftSettings.showNotesField}
                      onChange={(e) =>
                        setDraftSettings((prev) => ({
                          ...prev,
                          showNotesField: e.target.checked,
                        }))
                      }
                      className="w-4 h-4 accent-teal-700"
                    />
                  </label>
                </div>
              </div>

              {/* Custom Fields */}
              <div className="space-y-3">
                <h3 className="text-sm font-bold text-slate-900">
                  إضافة بنود مخصصة إضافية في نموذج الحجز
                </h3>

                {draftSettings.customFields.length > 0 && (
                  <div className="space-y-2">
                    {draftSettings.customFields.map((field) => (
                      <div
                        key={field.id}
                        className="flex items-center justify-between gap-3 p-3 bg-slate-50 border border-slate-200 rounded-lg text-xs"
                      >
                        <div>
                          <span className="font-semibold text-slate-900">{field.label}</span>
                          <span className="text-slate-500 mr-2">
                            · {field.type === 'number' ? 'رقم' : field.type === 'select' ? 'قائمة' : 'نص'} ·{' '}
                            {field.required ? 'إلزامي' : 'اختياري'}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            setDraftSettings((prev) => ({
                              ...prev,
                              customFields: prev.customFields.filter((f) => f.id !== field.id),
                            }))
                          }
                          className="text-rose-700 hover:text-rose-800 cursor-pointer"
                        >
                          حذف
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                <div className="p-4 bg-white border border-slate-200 rounded-xl space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                    <input
                      type="text"
                      value={newFieldLabel}
                      onChange={(e) => setNewFieldLabel(e.target.value)}
                      placeholder="اسم البند الجديد (مثال: الرقم القومي أو التأمين)"
                      className="sm:col-span-5 bg-slate-50 border border-slate-300 rounded-lg px-3 py-2 text-xs"
                    />
                    <select
                      value={newFieldType}
                      onChange={(e) =>
                        setNewFieldType(e.target.value as 'text' | 'number' | 'select')
                      }
                      className="sm:col-span-3 bg-slate-50 border border-slate-300 rounded-lg px-3 py-2 text-xs"
                    >
                      <option value="text">حقل نصي</option>
                      <option value="number">حقل رقمي</option>
                      <option value="select">قائمة اختيارات</option>
                    </select>
                    <label className="sm:col-span-2 flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={newFieldRequired}
                        onChange={(e) => setNewFieldRequired(e.target.checked)}
                        className="w-4 h-4 accent-teal-700"
                      />
                      <span>إلزامي</span>
                    </label>
                    <button
                      type="button"
                      onClick={handleAddCustomField}
                      className="sm:col-span-2 px-3 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg cursor-pointer"
                    >
                      إضافة بند
                    </button>
                  </div>

                  {newFieldType === 'select' && (
                    <input
                      type="text"
                      value={newFieldOptions}
                      onChange={(e) => setNewFieldOptions(e.target.value)}
                      placeholder="اكتب الاختيارات مفصولة بفاصلة، مثال: تأمين خاص, نفقة الدولة, نقدي"
                      className="w-full bg-slate-50 border border-slate-300 rounded-lg px-3 py-2 text-xs"
                    />
                  )}
                </div>
              </div>

              {/* Danger / Reset Actions */}
              <div className="pt-4 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={handleReset}
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>استعادة الإعدادات الافتراضية</span>
                </button>

                <div className="flex items-center gap-2">
                  {!confirmClearBookings ? (
                    <button
                      type="button"
                      onClick={() => setConfirmClearBookings(true)}
                      className="px-3.5 py-2 text-xs font-medium text-rose-700 bg-rose-50 hover:bg-rose-100 rounded-lg cursor-pointer"
                    >
                      تصفير سجل الحجوزات وأرقام الدور ({bookingsCount})
                    </button>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={handleClearAll}
                        disabled={saving}
                        className="px-3.5 py-2 text-xs font-semibold text-white bg-rose-700 hover:bg-rose-800 rounded-lg cursor-pointer"
                      >
                        تأكيد المسح النهائي
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmClearBookings(false)}
                        className="px-3 py-2 text-xs text-slate-600 cursor-pointer"
                      >
                        تراجع
                      </button>
                    </>
                  )}
                </div>
              </div>
            </div>
          )}

          {activeTab === 'editors' && (
            <div className="space-y-6">
              <div className="flex flex-wrap items-start justify-between gap-3 pb-3 border-b border-slate-200">
                <div className="flex items-start gap-2.5">
                  <div className="p-2 rounded-lg bg-teal-50 text-teal-700 shrink-0">
                    <Users className="w-5 h-5" aria-hidden="true" />
                  </div>
                  <div>
                    <h3 className="text-sm sm:text-base font-bold text-slate-900">
                      إدارة المحررين وموظفي الاستقبال
                    </h3>
                    <p className="text-xs text-slate-600 mt-0.5">
                      يمكن لكل محرر الدخول بالرقم السري الخاص به، ويتم تسجيل أي حجز أو تحصيل أو رد
                      تلقائياً باسمه في السجل والتقارير.
                    </p>
                  </div>
                </div>
                <span className="text-xs text-slate-500 tabular-nums">
                  الإجمالي: {editors.length} · النشطون: {editors.filter((e) => e.isActive).length}
                </span>
              </div>

              {editorsError && (
                <div
                  role="alert"
                  className="p-3.5 rounded-lg bg-rose-50 border border-rose-200 text-xs sm:text-sm text-rose-800 font-medium"
                >
                  {editorsError}
                </div>
              )}

              {editorNotice && (
                <div
                  role="status"
                  className="p-3.5 rounded-lg bg-teal-50 border border-teal-200 text-xs sm:text-sm text-teal-900 font-medium"
                >
                  {editorNotice}
                </div>
              )}

              {/* Add New Editor Form */}
              <form
                onSubmit={handleCreateEditor}
                noValidate
                className="p-4 sm:p-5 bg-slate-50 border border-slate-200 rounded-xl space-y-4"
              >
                <div className="flex items-center gap-2">
                  <UserPlus className="w-4 h-4 text-teal-700" aria-hidden="true" />
                  <h4 className="text-xs sm:text-sm font-bold text-slate-900">إضافة محرر جديد</h4>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                  <div className="sm:col-span-4 space-y-1">
                    <label
                      htmlFor="new-editor-name"
                      className="block text-xs font-medium text-slate-700"
                    >
                      اسم المحرر <span className="text-rose-600">*</span>
                    </label>
                    <input
                      id="new-editor-name"
                      type="text"
                      maxLength={100}
                      value={newEditorName}
                      onChange={(e) => setNewEditorName(e.target.value)}
                      placeholder="مثال: أحمد محمد"
                      className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-sm text-slate-900"
                    />
                  </div>

                  <div className="sm:col-span-4 space-y-1">
                    <label
                      htmlFor="new-editor-title"
                      className="block text-xs font-medium text-slate-700"
                    >
                      المسمى الوظيفي (اختياري)
                    </label>
                    <input
                      id="new-editor-title"
                      type="text"
                      maxLength={80}
                      value={newEditorTitle}
                      onChange={(e) => setNewEditorTitle(e.target.value)}
                      placeholder="مثال: موظف استقبال / مشرف فترة"
                      className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-sm text-slate-900"
                    />
                  </div>

                  <div className="sm:col-span-4 space-y-1">
                    <label
                      htmlFor="new-editor-passcode"
                      className="block text-xs font-medium text-slate-700"
                    >
                      الرقم السري للمحرر <span className="text-rose-600">*</span>
                    </label>
                    <div className="relative">
                      <input
                        id="new-editor-passcode"
                        type={showNewEditorPasscode ? 'text' : 'password'}
                        dir="ltr"
                        maxLength={128}
                        value={newEditorPasscode}
                        onChange={(e) => setNewEditorPasscode(e.target.value)}
                        placeholder="4 أرقام أو أحرف فأكثر"
                        className="w-full text-right bg-white border border-slate-300 rounded-lg pr-3 pl-9 py-2 text-sm font-mono text-slate-900"
                      />
                      <button
                        type="button"
                        onClick={() => setShowNewEditorPasscode((v) => !v)}
                        aria-label={showNewEditorPasscode ? 'إخفاء الرقم السري' : 'إظهار الرقم السري'}
                        className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                      >
                        {showNewEditorPasscode ? (
                          <EyeOff className="w-4 h-4" aria-hidden="true" />
                        ) : (
                          <Eye className="w-4 h-4" aria-hidden="true" />
                        )}
                      </button>
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3">
                  <p className="text-[11px] text-slate-500">
                    يُحفظ المحرر مباشرة في السحابة ويمكنه تسجيل الدخول فور إضافته.
                  </p>
                  <button
                    type="submit"
                    disabled={creatingEditor}
                    className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:bg-slate-300 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{creatingEditor ? 'جاري الإضافة...' : 'إضافة المحرر'}</span>
                  </button>
                </div>
              </form>

              {/* Registered Editors List */}
              <div className="space-y-3">
                <h4 className="text-sm font-bold text-slate-900">المحررون المسجلون</h4>

                {loadingEditors ? (
                  <div className="p-6 bg-white border border-slate-200 rounded-xl text-center text-xs text-slate-500">
                    جاري تحميل قائمة المحررين...
                  </div>
                ) : editors.length === 0 ? (
                  <div className="p-8 bg-white border border-slate-200 rounded-xl text-center space-y-1.5">
                    <p className="text-sm font-semibold text-slate-800">
                      لا يوجد محررون مسجلون حتى الآن
                    </p>
                    <p className="text-xs text-slate-500">
                      أضف أول محرر من النموذج أعلاه ليتمكن من الدخول برقم سري خاص وتسجيل الحجوزات
                      باسمه.
                    </p>
                  </div>
                ) : (
                  <div className="divide-y divide-slate-200 bg-white border border-slate-200 rounded-xl overflow-hidden">
                    {editors.map((ed) => {
                      const stats = editorStatsMap.get(ed.id) ?? {
                        addedCount: 0,
                        completedCount: 0,
                        collectedAmount: 0,
                      };
                      const isEditing = editingEditorId === ed.id;
                      const isBusy = busyEditorId === ed.id;
                      const isCurrentActor =
                        currentActor?.role === 'editor' && currentActor.editorId === ed.id;
                      const lastLoginFormatted = formatCairoDateTimeArabic(ed.lastLoginAt);

                      return (
                        <div key={ed.id} className="p-4 space-y-3">
                          <div className="flex flex-wrap items-start justify-between gap-3">
                            <div className="space-y-1 min-w-0">
                              <div className="flex flex-wrap items-center gap-2 text-sm">
                                <span className="font-bold text-slate-900">{ed.name}</span>
                                {ed.title && (
                                  <span className="text-xs text-slate-500">· {ed.title}</span>
                                )}
                                <span
                                  className={`text-xs font-semibold ${
                                    ed.isActive ? 'text-teal-800' : 'text-rose-700'
                                  }`}
                                >
                                  · {ed.isActive ? 'نشط' : 'موقوف مؤقتاً'}
                                </span>
                                {isCurrentActor && (
                                  <span className="text-xs font-semibold text-teal-700">
                                    · الحساب الحالي
                                  </span>
                                )}
                              </div>
                              <p className="text-xs text-slate-500 tabular-nums">
                                حجوزات مسجلة: {stats.addedCount} · مكتملة: {stats.completedCount} ·
                                تحصيل:{' '}
                                {stats.collectedAmount.toLocaleString('en-US', {
                                  maximumFractionDigits: 2,
                                })}{' '}
                                ج.م
                              </p>
                              <p className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-600 tabular-nums">
                                <span className="inline-flex items-center gap-1">
                                  <Clock className="w-3.5 h-3.5 text-teal-700 shrink-0" aria-hidden="true" />
                                  <span>آخر دخول:</span>
                                  {lastLoginFormatted ? (
                                    <span className="font-semibold text-slate-900">
                                      {lastLoginFormatted.dateLabel} ·{' '}
                                      <span dir="ltr" className="font-mono">
                                        {lastLoginFormatted.timeLabel}
                                      </span>
                                    </span>
                                  ) : (
                                    <span className="text-slate-400">لم يسجل دخول بعد</span>
                                  )}
                                </span>
                                <span className="text-slate-500">
                                  · مرات الدخول:{' '}
                                  <strong className="text-slate-800">{ed.loginCount ?? 0}</strong>
                                </span>
                              </p>
                            </div>

                            <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() =>
                                  isEditing ? setEditingEditorId(null) : startEditingEditor(ed)
                                }
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors cursor-pointer"
                              >
                                <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                                <span>{isEditing ? 'إغلاق التعديل' : 'تعديل'}</span>
                              </button>

                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => void handleToggleEditorActive(ed)}
                                className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-md border transition-colors cursor-pointer disabled:opacity-60 ${
                                  ed.isActive
                                    ? 'bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100'
                                    : 'bg-teal-50 text-teal-800 border-teal-200 hover:bg-teal-100'
                                }`}
                              >
                                <UserCheck className="w-3.5 h-3.5" aria-hidden="true" />
                                <span>{ed.isActive ? 'تعطيل' : 'تفعيل'}</span>
                              </button>

                              {confirmDeleteEditorId === ed.id ? (
                                <div className="inline-flex items-center gap-1">
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() => void handleDeleteEditor(ed.id)}
                                    className="px-2.5 py-1.5 text-xs font-semibold text-white bg-rose-700 hover:bg-rose-800 rounded-md cursor-pointer"
                                  >
                                    تأكيد الحذف
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteEditorId(null)}
                                    className="px-2 py-1.5 text-xs text-slate-600 hover:text-slate-900 cursor-pointer"
                                  >
                                    تراجع
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => setConfirmDeleteEditorId(ed.id)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-rose-700 bg-rose-50 hover:bg-rose-100 rounded-md transition-colors cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                                  <span>حذف</span>
                                </button>
                              )}
                            </div>
                          </div>

                          {isEditing && (
                            <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg space-y-3">
                              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                                <div className="space-y-1">
                                  <label className="block text-xs font-medium text-slate-700">
                                    اسم المحرر
                                  </label>
                                  <input
                                    type="text"
                                    maxLength={100}
                                    value={editEditorName}
                                    onChange={(e) => setEditEditorName(e.target.value)}
                                    className="w-full bg-white border border-slate-300 rounded-lg px-3 py-1.5 text-xs text-slate-900"
                                  />
                                </div>
                                <div className="space-y-1">
                                  <label className="block text-xs font-medium text-slate-700">
                                    المسمى الوظيفي
                                  </label>
                                  <input
                                    type="text"
                                    maxLength={80}
                                    value={editEditorTitle}
                                    onChange={(e) => setEditEditorTitle(e.target.value)}
                                    placeholder="اختياري"
                                    className="w-full bg-white border border-slate-300 rounded-lg px-3 py-1.5 text-xs text-slate-900"
                                  />
                                </div>
                                <div className="space-y-1">
                                  <label className="block text-xs font-medium text-slate-700">
                                    رقم سري جديد (اتركه فارغاً للإبقاء)
                                  </label>
                                  <div className="relative">
                                    <input
                                      type={showEditEditorPasscode ? 'text' : 'password'}
                                      dir="ltr"
                                      maxLength={128}
                                      value={editEditorPasscode}
                                      onChange={(e) => setEditEditorPasscode(e.target.value)}
                                      placeholder="••••••"
                                      className="w-full text-right bg-white border border-slate-300 rounded-lg pr-3 pl-8 py-1.5 text-xs font-mono text-slate-900"
                                    />
                                    <button
                                      type="button"
                                      onClick={() => setShowEditEditorPasscode((v) => !v)}
                                      aria-label={
                                        showEditEditorPasscode
                                          ? 'إخفاء الرقم السري'
                                          : 'إظهار الرقم السري'
                                      }
                                      className="absolute left-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                                    >
                                      {showEditEditorPasscode ? (
                                        <EyeOff className="w-3.5 h-3.5" aria-hidden="true" />
                                      ) : (
                                        <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                                      )}
                                    </button>
                                  </div>
                                </div>
                              </div>

                              <div className="flex justify-end gap-2">
                                <button
                                  type="button"
                                  onClick={() => setEditingEditorId(null)}
                                  className="px-3 py-1.5 text-xs text-slate-600 hover:text-slate-900 cursor-pointer"
                                >
                                  إلغاء
                                </button>
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => void handleSaveEditorEdit(ed.id)}
                                  className="inline-flex items-center gap-1 px-3.5 py-1.5 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:bg-slate-300 rounded-lg cursor-pointer"
                                >
                                  <Check className="w-3.5 h-3.5" aria-hidden="true" />
                                  <span>{isBusy ? 'جاري الحفظ...' : 'حفظ التعديل'}</span>
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Editor Login History (Date & Time) */}
              <div className="space-y-3 pt-2 border-t border-slate-200">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <CalendarDays className="w-4 h-4 text-teal-700 shrink-0" aria-hidden="true" />
                    <h4 className="text-sm font-bold text-slate-900">
                      سجل دخول المحررين (التاريخ والوقت)
                    </h4>
                    <span className="text-xs text-slate-500 tabular-nums">
                      ({filteredEditorLogins.length})
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {editors.length > 0 && (
                      <select
                        aria-label="تصفية سجل الدخول حسب المحرر"
                        value={loginFilterEditorId}
                        onChange={(e) => setLoginFilterEditorId(e.target.value)}
                        className="bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs text-slate-800"
                      >
                        <option value="all">جميع المحررين</option>
                        {editors.map((ed) => (
                          <option key={ed.id} value={ed.id}>
                            {ed.name}
                          </option>
                        ))}
                      </select>
                    )}

                    <button
                      type="button"
                      disabled={loadingEditors}
                      onClick={() => void fetchEditors()}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
                    >
                      <RefreshCw
                        className={`w-3.5 h-3.5 ${loadingEditors ? 'animate-spin' : ''}`}
                        aria-hidden="true"
                      />
                      <span>تحديث</span>
                    </button>
                  </div>
                </div>

                {loadingEditors ? (
                  <div className="p-5 bg-white border border-slate-200 rounded-xl text-center text-xs text-slate-500">
                    جاري تحميل سجل دخول المحررين...
                  </div>
                ) : filteredEditorLogins.length === 0 ? (
                  <div className="p-6 bg-white border border-slate-200 rounded-xl text-center text-xs text-slate-500">
                    لا توجد عمليات تسجيل دخول مسجلة للمحررين حتى الآن. يتم التسجيل تلقائياً فور
                    دخول أي محرر إلى المنظومة.
                  </div>
                ) : (
                  <div className="bg-white border border-slate-200 rounded-xl overflow-hidden max-h-72 overflow-y-auto">
                    <table className="w-full text-right text-xs">
                      <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 sticky top-0">
                        <tr>
                          <th className="py-2.5 px-3.5 font-semibold">المحرر</th>
                          <th className="py-2.5 px-3.5 font-semibold">تاريخ الدخول</th>
                          <th className="py-2.5 px-3.5 font-semibold">وقت الدخول</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {filteredEditorLogins.map((entry) => {
                          const dt = formatCairoDateTimeArabic(entry.loginAt);
                          return (
                            <tr key={entry.id} className="hover:bg-slate-50/70">
                              <td className="py-2.5 px-3.5">
                                <span className="font-semibold text-slate-900">
                                  {entry.editorName}
                                </span>
                                {entry.editorTitle && (
                                  <span className="text-slate-500 mr-1.5">
                                    ({entry.editorTitle})
                                  </span>
                                )}
                              </td>
                              <td className="py-2.5 px-3.5 text-slate-700 whitespace-nowrap">
                                {dt?.dateLabel ?? entry.loginAt}
                              </td>
                              <td className="py-2.5 px-3.5 font-mono font-semibold text-teal-800 whitespace-nowrap tabular-nums">
                                <span dir="ltr">{dt?.timeLabel ?? '—'}</span>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}

          {activeTab === 'permissions' && canManagePermissions && (
            <div className="space-y-6">
              <div className="flex flex-wrap items-start justify-between gap-3 pb-3 border-b border-slate-200">
                <div className="flex items-start gap-2.5">
                  <div className="p-2 rounded-lg bg-teal-50 text-teal-700 shrink-0">
                    <ShieldCheck className="w-5 h-5" aria-hidden="true" />
                  </div>
                  <div>
                    <h3 className="text-sm sm:text-base font-bold text-slate-900">
                      تحديد الصلاحيات حسب دور كل مستخدم
                    </h3>
                    <p className="text-xs text-slate-600 mt-0.5">
                      تحكم بصلاحيات الطبيب، الحسابات، المخزن، والمحررين وتطبيقها لحظياً على الشاشات والعمليات.
                    </p>
                  </div>
                </div>
                <span className="px-3 py-1 rounded-lg bg-teal-50 border border-teal-200 text-[11px] font-semibold text-teal-900">
                  الإدارة الرئيسية: صلاحيات كاملة دائماً
                </span>
              </div>

              {permissionsError && (
                <div
                  role="alert"
                  className="p-3.5 rounded-lg bg-rose-50 border border-rose-200 text-xs sm:text-sm text-rose-800 font-medium"
                >
                  {permissionsError}
                </div>
              )}

              {permissionsNotice && (
                <div
                  role="status"
                  className="p-3.5 rounded-lg bg-teal-50 border border-teal-200 text-xs sm:text-sm text-teal-900 font-medium"
                >
                  {permissionsNotice}
                </div>
              )}

              {/* Role Selector Cards */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                {USER_PERMISSION_ROLES.filter((item) => item.role !== 'secretary').map((item) => {
                  const active = selectedPermissionRole === item.role;
                  const roleSet = draftPermissions[item.role];
                  const enabledCount = Object.values(roleSet).filter(Boolean).length;
                  const totalCount = Object.keys(roleSet).length;
                  return (
                    <button
                      key={item.role}
                      type="button"
                      onClick={() => setSelectedPermissionRole(item.role)}
                      className={`text-right p-3.5 rounded-xl border transition-colors cursor-pointer ${
                        active
                          ? 'bg-teal-700 text-white border-teal-700 shadow-xs'
                          : 'bg-slate-50 text-slate-900 border-slate-200 hover:border-slate-300 hover:bg-white'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs sm:text-sm font-bold">{item.label}</span>
                        <span
                          className={`text-[11px] font-mono tabular-nums ${
                            active ? 'text-teal-100' : 'text-teal-800'
                          }`}
                        >
                          {enabledCount}/{totalCount}
                        </span>
                      </div>
                      <p
                        className={`text-[11px] mt-1 leading-relaxed ${
                          active ? 'text-teal-100' : 'text-slate-500'
                        }`}
                      >
                        {item.description}
                      </p>
                    </button>
                  );
                })}
              </div>

              {/* Active Role Permissions Matrix */}
              {(() => {
                const activeMeta = USER_PERMISSION_ROLES.find(
                  (r) => r.role === selectedPermissionRole
                )!;
                const activeSet = draftPermissions[selectedPermissionRole];
                const groups: {
                  id: 'appointments' | 'clinic' | 'finance' | 'inventory';
                  title: string;
                }[] = [
                  { id: 'appointments', title: 'المواعيد والحجوزات' },
                  { id: 'clinic', title: 'العيادة والغرف والتقارير' },
                  { id: 'finance', title: 'الحسابات والخزنة والمصروفات' },
                  { id: 'inventory', title: 'المخزون والمستلزمات الطبية' },
                ];

                function togglePermission(key: RolePermissionKey) {
                  setPermissionsNotice('');
                  setPermissionsError('');
                  setPermissionsDirty(true);
                  setDraftPermissions((prev) => {
                    const currSet = { ...prev[selectedPermissionRole] };
                    const nextVal = !currSet[key];
                    currSet[key] = nextVal;
                    if (key === 'manageInventory' && nextVal) {
                      currSet.viewInventory = true;
                    }
                    if (key === 'viewInventory' && !nextVal) {
                      currSet.manageInventory = false;
                    }
                    return {
                      ...prev,
                      [selectedPermissionRole]: currSet,
                    };
                  });
                }

                return (
                  <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 sm:p-5 space-y-5">
                    <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200">
                      <div>
                        <h4 className="text-sm font-bold text-slate-900">
                          صلاحيات: {activeMeta.label}
                        </h4>
                        <p className="text-xs text-slate-500 mt-0.5">{activeMeta.badge}</p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setPermissionsNotice('');
                            setPermissionsDirty(true);
                            setDraftPermissions((prev) => ({
                              ...prev,
                              [selectedPermissionRole]: { ...DEFAULT_ROLE_PERMISSIONS[selectedPermissionRole] },
                            }));
                          }}
                          className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-lg cursor-pointer"
                        >
                          <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>افتراضي هذا الدور</span>
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {groups.map((grp) => {
                        const groupDefs = ROLE_PERMISSION_DEFINITIONS.filter(
                          (d) => d.group === grp.id
                        );
                        return (
                          <div
                            key={grp.id}
                            className="bg-white border border-slate-200 rounded-xl p-4 space-y-3"
                          >
                            <h5 className="text-xs font-bold text-teal-800 pb-2 border-b border-slate-100">
                              {grp.title}
                            </h5>
                            <div className="space-y-2.5">
                              {groupDefs.map((def) => {
                                const checked = Boolean(activeSet[def.key]);
                                return (
                                  <label
                                    key={def.key}
                                    className="flex items-start justify-between gap-3 p-2 rounded-lg hover:bg-slate-50 cursor-pointer"
                                  >
                                    <div className="space-y-0.5">
                                      <span className="block text-xs sm:text-sm font-semibold text-slate-900">
                                        {def.label}
                                      </span>
                                      <span className="block text-[11px] text-slate-500 leading-relaxed">
                                        {def.description}
                                      </span>
                                    </div>
                                    <input
                                      type="checkbox"
                                      checked={checked}
                                      onChange={() => togglePermission(def.key)}
                                      className="mt-1 h-4 w-4 rounded border-slate-300 text-teal-700 focus:ring-teal-700 cursor-pointer shrink-0"
                                    />
                                  </label>
                                );
                              })}
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    <div className="pt-3 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3">
                      <button
                        type="button"
                        onClick={() => {
                          setPermissionsNotice('');
                          setPermissionsDirty(true);
                          setDraftPermissions(cloneRolePermissionsMap(DEFAULT_ROLE_PERMISSIONS));
                        }}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-lg cursor-pointer"
                      >
                        <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>استعادة الصلاحيات الافتراضية لكل الأدوار</span>
                      </button>

                      {onSaveRolePermissions && (
                        <button
                          type="button"
                          disabled={savingPermissions}
                          onClick={async () => {
                            setPermissionsError('');
                            setPermissionsNotice('');
                            setSavingPermissions(true);
                            try {
                              await onSaveRolePermissions(draftPermissions);
                              setPermissionsDirty(false);
                              setPermissionsNotice(
                                'تم حفظ وتفعيل صلاحيات المستخدمين لجميع الأجهزة المتصلة فوراً.'
                              );
                            } catch (err) {
                              setPermissionsError(
                                err instanceof Error ? err.message : 'تعذر حفظ الصلاحيات.'
                              );
                            } finally {
                              setSavingPermissions(false);
                            }
                          }}
                          className="inline-flex items-center gap-1.5 px-5 py-2 text-xs sm:text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:bg-slate-300 rounded-lg transition-colors cursor-pointer"
                        >
                          <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                          <span>
                            {savingPermissions ? 'جاري حفظ الصلاحيات...' : 'حفظ الصلاحيات الآن'}
                          </span>
                        </button>
                      )}
                    </div>
                  </div>
                );
              })()}
            </div>
          )}

          {activeTab === 'account' && (
            <div className="space-y-6">
              {onOpenNetworkModal && (
                <div className="p-4 sm:p-5 bg-teal-50/60 border border-teal-200 rounded-xl flex flex-wrap items-center justify-between gap-4">
                  <div className="flex items-start gap-3">
                    <div className="p-2.5 rounded-lg bg-white border border-teal-200 text-teal-700 shrink-0">
                      <Network className="w-5 h-5" aria-hidden="true" />
                    </div>
                    <div>
                      <h3 className="text-sm font-bold text-slate-900">
                        الشبكة الداخلية وربط أجهزة العيادة
                      </h3>
                      <p className="text-xs text-slate-600 mt-0.5">
                        روابط ورموز QR لربط أجهزة الطبيب والحسابات والمخزن على الشبكة المحلية ({connectedStationsCount} متصل الآن).
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={onOpenNetworkModal}
                    className="inline-flex items-center gap-2 px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <Network className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>فتح الشبكة الداخلية</span>
                  </button>
                </div>
              )}

              <PWAInstallCard showWhenInstalled />

              <div className="p-5 bg-white border border-slate-200 rounded-xl space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200">
                  <div className="flex items-center gap-3">
                    <div className="p-2.5 rounded-lg bg-teal-50 text-teal-700">
                      <ShieldCheck className="w-5 h-5" aria-hidden="true" />
                    </div>
                    <div>
                      <h3 className="text-sm font-bold text-slate-900">
                        حماية البرنامج بالرقم السري والحفظ السحابي الدائم
                      </h3>
                      <p className="text-xs text-slate-600 mt-0.5">
                        الدخول مؤمّن بالرقم السري فقط دون الحاجة لأي حساب بريد إلكتروني.
                      </p>
                    </div>
                  </div>
                  {onLogout && (
                    <button
                      type="button"
                      onClick={onLogout}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-rose-700 bg-rose-50 hover:bg-rose-100 rounded-lg cursor-pointer"
                    >
                      <Lock className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>قفل البرنامج والخروج</span>
                    </button>
                  )}
                </div>

                <div className="p-4 rounded-lg bg-teal-50/70 border border-teal-200 text-xs sm:text-sm text-teal-950 leading-relaxed space-y-1.5">
                  <p className="font-semibold">
                    تم ربط التطبيق بقاعدة البيانات السحابية الدائمة:
                  </p>
                  <p>
                    جميع بيانات المرضى المحجوزة وحالة قفل أو فتح العيادات وإعدادات المركز محفوظة
                    سحابياً بشكل دائم ولا تُمسح عند قفل التطبيق أو إعادة التشغيل أو تحديث التطبيق.
                  </p>
                  <p>
                    يبقى تسجيل الدخول بالرقم السري محفوظاً تلقائياً بعد أول مرة ولا يطلب إعادة
                    الدخول إلا إذا ضغطت على «قفل البرنامج والخروج».
                  </p>
                </div>

                {managedByEnv ? (
                  <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-700">
                    الرقم السري مضبوط عبر إعدادات الأسرار (Secrets) ولا يتم تغييره من داخل الواجهة.
                  </div>
                ) : (
                  onChangePasscode && (
                    <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-4">
                      <div className="flex items-center gap-2">
                        <KeyRound className="w-4 h-4 text-teal-700" aria-hidden="true" />
                        <h4 className="text-xs sm:text-sm font-bold text-slate-900">
                          تغيير الرقم السري للدخول
                        </h4>
                      </div>

                      {passcodeSuccess && (
                        <div
                          role="status"
                          className="p-3 rounded-lg bg-teal-50 border border-teal-200 text-xs font-medium text-teal-900"
                        >
                          {passcodeSuccess}
                        </div>
                      )}

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <div className="space-y-1">
                          <label className="block text-xs font-medium text-slate-700">
                            الرقم السري الحالي
                          </label>
                          <input
                            type="password"
                            dir="ltr"
                            value={currPasscode}
                            onChange={(e) => setCurrPasscode(e.target.value)}
                            placeholder="••••••"
                            className="w-full text-right bg-white border border-slate-300 rounded-lg px-3 py-2 text-sm font-mono"
                          />
                        </div>
                        <div className="space-y-1">
                          <label className="block text-xs font-medium text-slate-700">
                            الرقم السري الجديد
                          </label>
                          <input
                            type="password"
                            dir="ltr"
                            value={nextPasscode}
                            onChange={(e) => setNextPasscode(e.target.value)}
                            placeholder="4 أرقام أو أحرف على الأقل"
                            className="w-full text-right bg-white border border-slate-300 rounded-lg px-3 py-2 text-sm font-mono"
                          />
                        </div>
                        <div className="space-y-1">
                          <label className="block text-xs font-medium text-slate-700">
                            تأكيد الرقم السري الجديد
                          </label>
                          <input
                            type="password"
                            dir="ltr"
                            value={confirmNextPasscode}
                            onChange={(e) => setConfirmNextPasscode(e.target.value)}
                            placeholder="••••••"
                            className="w-full text-right bg-white border border-slate-300 rounded-lg px-3 py-2 text-sm font-mono"
                          />
                        </div>
                      </div>

                      <div className="flex justify-end">
                        <button
                          type="button"
                          disabled={passcodeSaving}
                          onClick={async () => {
                            setErrorMsg('');
                            setPasscodeSuccess('');
                            if (!currPasscode.trim()) {
                              setErrorMsg('يرجى إدخال الرقم السري الحالي.');
                              return;
                            }
                            if (nextPasscode.trim().length < 4) {
                              setErrorMsg('الرقم السري الجديد يجب أن لا يقل عن 4 أرقام أو أحرف.');
                              return;
                            }
                            if (nextPasscode.trim() !== confirmNextPasscode.trim()) {
                              setErrorMsg('الرقم السري الجديد وتأكيده غير متطابقين.');
                              return;
                            }
                            setPasscodeSaving(true);
                            try {
                              await onChangePasscode(currPasscode.trim(), nextPasscode.trim());
                              setCurrPasscode('');
                              setNextPasscode('');
                              setConfirmNextPasscode('');
                              setPasscodeSuccess('تم تحديث الرقم السري وحفظه بنجاح.');
                            } catch (err) {
                              setErrorMsg(
                                err instanceof Error ? err.message : 'تعذر تحديث الرقم السري.'
                              );
                            } finally {
                              setPasscodeSaving(false);
                            }
                          }}
                          className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-teal-700 disabled:bg-slate-300 rounded-lg cursor-pointer"
                        >
                          {passcodeSaving ? 'جاري التحديث...' : 'تحديث الرقم السري'}
                        </button>
                      </div>
                    </div>
                  )
                )}

                {settingsManagedByEnv ? (
                  <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-700">
                    كلمة سر أيقونة الإعدادات مضبوطة عبر إعدادات الأسرار (Secrets) ولا يتم تغييرها من داخل الواجهة.
                  </div>
                ) : (
                  onChangeSettingsPasscode && (
                    <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-4">
                      <div className="flex items-center gap-2">
                        <Lock className="w-4 h-4 text-teal-700" aria-hidden="true" />
                        <h4 className="text-xs sm:text-sm font-bold text-slate-900">
                          تغيير كلمة سر أيقونة الإعدادات
                        </h4>
                      </div>

                      {settingsPassSuccess && (
                        <div
                          role="status"
                          className="p-3 rounded-lg bg-teal-50 border border-teal-200 text-xs font-medium text-teal-900"
                        >
                          {settingsPassSuccess}
                        </div>
                      )}

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        <div className="space-y-1">
                          <label className="block text-xs font-medium text-slate-700">
                            كلمة السر الحالية للإعدادات
                          </label>
                          <input
                            type="password"
                            dir="ltr"
                            value={currSettingsPass}
                            onChange={(e) => setCurrSettingsPass(e.target.value)}
                            placeholder="••••••"
                            className="w-full text-right bg-white border border-slate-300 rounded-lg px-3 py-2 text-sm font-mono"
                          />
                        </div>
                        <div className="space-y-1">
                          <label className="block text-xs font-medium text-slate-700">
                            كلمة السر الجديدة للإعدادات
                          </label>
                          <input
                            type="password"
                            dir="ltr"
                            value={nextSettingsPass}
                            onChange={(e) => setNextSettingsPass(e.target.value)}
                            placeholder="4 أرقام أو أحرف على الأقل"
                            className="w-full text-right bg-white border border-slate-300 rounded-lg px-3 py-2 text-sm font-mono"
                          />
                        </div>
                        <div className="space-y-1">
                          <label className="block text-xs font-medium text-slate-700">
                            تأكيد كلمة السر الجديدة
                          </label>
                          <input
                            type="password"
                            dir="ltr"
                            value={confirmNextSettingsPass}
                            onChange={(e) => setConfirmNextSettingsPass(e.target.value)}
                            placeholder="••••••"
                            className="w-full text-right bg-white border border-slate-300 rounded-lg px-3 py-2 text-sm font-mono"
                          />
                        </div>
                      </div>

                      <div className="flex justify-end">
                        <button
                          type="button"
                          disabled={settingsPassSaving}
                          onClick={async () => {
                            setErrorMsg('');
                            setSettingsPassSuccess('');
                            if (!currSettingsPass.trim()) {
                              setErrorMsg('يرجى إدخال كلمة سر الإعدادات الحالية.');
                              return;
                            }
                            if (nextSettingsPass.trim().length < 4) {
                              setErrorMsg('كلمة سر الإعدادات الجديدة يجب أن لا تقل عن 4 أرقام أو أحرف.');
                              return;
                            }
                            if (nextSettingsPass.trim() !== confirmNextSettingsPass.trim()) {
                              setErrorMsg('كلمة سر الإعدادات الجديدة وتأكيدها غير متطابقتين.');
                              return;
                            }
                            setSettingsPassSaving(true);
                            try {
                              await onChangeSettingsPasscode(
                                currSettingsPass.trim(),
                                nextSettingsPass.trim()
                              );
                              setCurrSettingsPass('');
                              setNextSettingsPass('');
                              setConfirmNextSettingsPass('');
                              setSettingsPassSuccess('تم تحديث كلمة سر أيقونة الإعدادات بنجاح.');
                            } catch (err) {
                              setErrorMsg(
                                err instanceof Error
                                  ? err.message
                                  : 'تعذر تحديث كلمة سر الإعدادات.'
                              );
                            } finally {
                              setSettingsPassSaving(false);
                            }
                          }}
                          className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-teal-700 disabled:bg-slate-300 rounded-lg cursor-pointer"
                        >
                          {settingsPassSaving ? 'جاري التحديث...' : 'تحديث كلمة سر الإعدادات'}
                        </button>
                      </div>
                    </div>
                  )
                )}
                {/* Independent Passcodes for Doctor, Accounting, and Inventory */}
                <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Users className="w-4 h-4 text-teal-700" aria-hidden="true" />
                      <div>
                        <h4 className="text-xs sm:text-sm font-bold text-slate-900">
                          أرقام سرية مختلفة لأجهزة العيادة (الطبيب · المعمل · الحسابات · المخزن)
                        </h4>
                        <p className="text-[11px] text-slate-600 mt-0.5">
                          عيّن كلمة سر مستقلة ومختلفة لكل محطة بحيث يدخل كل مستخدم إلى شاشته فقط دون الوصول لباقي المحطات أو الإعدادات.
                        </p>
                      </div>
                    </div>
                  </div>

                  {stationPasscodeError && (
                    <div
                      role="alert"
                      className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs font-medium text-rose-900"
                    >
                      {stationPasscodeError}
                    </div>
                  )}

                  {stationPasscodeNotice && (
                    <div
                      role="status"
                      className="p-3 rounded-lg bg-teal-50 border border-teal-200 text-xs font-medium text-teal-900"
                    >
                      {stationPasscodeNotice}
                    </div>
                  )}

                  {loadingStationPasscodes ? (
                    <div className="p-4 bg-white border border-slate-200 rounded-lg text-xs text-slate-500">
                      جاري تحميل حالة الأرقام السرية للمحطات...
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {STATION_PASSCODE_META.map((item) => {
                        const info = stationPasscodes?.[item.role];
                        const isConfigured = Boolean(info?.configured);
                        const isByEnv = Boolean(info?.managedByEnv);
                        const isBusy = busyStationRole === item.role;
                        const showPass = stationShowPass[item.role];

                        return (
                          <div
                            key={item.role}
                            className="p-3.5 bg-white border border-slate-200 rounded-lg space-y-2.5"
                          >
                            <div className="flex flex-wrap items-start justify-between gap-2">
                              <div>
                                <p className="text-xs sm:text-sm font-bold text-slate-900">
                                  {item.title}
                                </p>
                                <p className="text-[11px] text-slate-500 mt-0.5">{item.subtitle}</p>
                              </div>
                              <span
                                className={`text-[11px] font-semibold ${
                                  isConfigured ? 'text-teal-800' : 'text-amber-800'
                                }`}
                              >
                                {isByEnv
                                  ? 'مضبوط عبر الأسرار (Secrets)'
                                  : isConfigured
                                  ? 'مُعيّن برقم سري مستقل'
                                  : 'غير مُعيّن (يستخدم رقم الإدارة مؤقتاً)'}
                              </span>
                            </div>

                            {!isByEnv && (
                              <div className="flex flex-wrap items-center gap-2">
                                <div className="relative flex-1 min-w-[200px]">
                                  <input
                                    type={showPass ? 'text' : 'password'}
                                    dir="ltr"
                                    name={`station-passcode-${item.role}`}
                                    autoComplete="new-password"
                                    value={stationInputs[item.role]}
                                    onChange={(e) =>
                                      setStationInputs((prev) => ({
                                        ...prev,
                                        [item.role]: e.target.value,
                                      }))
                                    }
                                    onKeyDown={(e) => {
                                      if (e.key === 'Enter') {
                                        e.preventDefault();
                                        void handleSaveStationPasscode(item.role);
                                      }
                                    }}
                                    placeholder={
                                      isConfigured
                                        ? 'أدخل رقم سري جديد للتغيير (4 أحرف/أرقام فأكثر)'
                                        : 'أدخل الرقم السري لهذه المحطة (4 أحرف/أرقام فأكثر)'
                                    }
                                    aria-label={item.title}
                                    className="w-full text-right bg-slate-50 border border-slate-300 rounded-lg pr-3 pl-9 py-2 text-xs sm:text-sm font-mono focus:outline-none focus:border-teal-700"
                                  />
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setStationShowPass((prev) => ({
                                        ...prev,
                                        [item.role]: !prev[item.role],
                                      }))
                                    }
                                    aria-label={showPass ? 'إخفاء الرقم السري' : 'إظهار الرقم السري'}
                                    className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                                  >
                                    {showPass ? (
                                      <EyeOff className="w-4 h-4" aria-hidden="true" />
                                    ) : (
                                      <Eye className="w-4 h-4" aria-hidden="true" />
                                    )}
                                  </button>
                                </div>

                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => void handleSaveStationPasscode(item.role)}
                                  className="px-3.5 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:bg-slate-300 rounded-lg cursor-pointer whitespace-nowrap"
                                >
                                  {isBusy
                                    ? 'جاري الحفظ...'
                                    : isConfigured
                                    ? 'تحديث الرقم السري'
                                    : 'حفظ الرقم السري'}
                                </button>

                                {isConfigured && (
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() => void handleClearStationPasscode(item.role)}
                                    className="px-3 py-2 text-xs font-medium text-rose-700 bg-rose-50 hover:bg-rose-100 rounded-lg cursor-pointer whitespace-nowrap"
                                  >
                                    إلغاء الرقم الخاص
                                  </button>
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {activeTab === 'updates' && (
            <div className="space-y-6">
              {renderUpdateAlertCard()}
              <SystemUpdatesTab
                authToken={authToken}
                settingsToken={settingsToken}
                appUpdates={appUpdates}
                onBroadcastRefresh={onBroadcastRefresh}
                onSessionExpired={onSessionExpired}
                onSettingsExpired={onSettingsExpired}
              />
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-slate-200 bg-slate-50 flex items-center justify-end gap-3 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-sm font-medium text-slate-700 hover:text-slate-900 cursor-pointer"
          >
            إلغاء
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={handleSaveAll}
            className="px-6 py-2.5 text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:bg-slate-300 rounded-lg transition-colors cursor-pointer"
          >
            {saving ? 'جاري الحفظ...' : 'حفظ التغييرات'}
          </button>
        </div>
      </div>
    </div>
  );
}
