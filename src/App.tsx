import { useCallback, useEffect, useRef, useState } from 'react';
import { AlertTriangle, ArrowRight, BellRing, CheckCircle2, Sparkles, X } from 'lucide-react';
import { AccountingStationView } from './components/AccountingStationView.tsx';
import { AppLoginScreen } from './components/AppLoginScreen.tsx';
import { BookingBarcodeTicket } from './components/BookingBarcodeTicket.tsx';
import { BookingStudio } from './components/BookingStudio.tsx';
import { BookingsManager } from './components/BookingsManager.tsx';
import { ClinicLinkModal } from './components/ClinicLinkModal.tsx';
import { ComplaintInquirySection } from './components/ComplaintInquirySection.tsx';
import { ComplaintsAdminInbox } from './components/ComplaintsAdminInbox.tsx';
import { DashboardHomeView } from './components/DashboardHomeView.tsx';
import { DashboardSidebar, type DashboardPageId } from './components/DashboardSidebar.tsx';
import { DashboardTopBar } from './components/DashboardTopBar.tsx';
import { DoctorStationView } from './components/DoctorStationView.tsx';
import { FacilitiesSection } from './components/FacilitiesSection.tsx';
import { InventorySection } from './components/InventorySection.tsx';
import { NetworkStationsModal } from './components/NetworkStationsModal.tsx';
import { NoticeMessagesModal } from './components/NoticeMessagesModal.tsx';
import { OfflineIndicator } from './components/PWAInstallBanner.tsx';
import { PhoneCancelSection } from './components/PhoneCancelSection.tsx';
import { PhoneLookupSection } from './components/PhoneLookupSection.tsx';
import { PublicBookingPortal } from './components/PublicBookingPortal.tsx';
import { RoomPatientModal } from './components/RoomPatientModal.tsx';
import { RoomReportModal } from './components/RoomReportModal.tsx';
import { RoomsSection } from './components/RoomsSection.tsx';
import { SettingsModal } from './components/SettingsModal.tsx';
import { SettingsPasscodeModal } from './components/SettingsPasscodeModal.tsx';
import { StationAccessGate } from './components/StationAccessGate.tsx';
import {
  WorkspaceModulesView,
  type WorkspaceModuleMode,
} from './components/WorkspaceModulesView.tsx';
import {
  DEFAULT_BOOKING_NOTICES,
  DEFAULT_CENTER_LOGO,
  DEFAULT_CLINICS,
  DEFAULT_SETTINGS,
  DEFAULT_UPDATE_ALERT_MESSAGE,
} from './data/clinics.ts';
import { DEFAULT_ROOMS } from './data/rooms.ts';
import { useAppUpdates } from './hooks/useAppUpdates.ts';
import {
  createBookingInFirestore,
  sanitizeLogoUrl,
  subscribeToBookingsFromFirestore,
  subscribeToConfigFromFirestore,
  subscribeToInquiriesFromFirestore,
  subscribeToInventoryFromFirestore,
  subscribeToRolePermissionsFromFirestore,
  subscribeToTreasuryFromFirestore,
  subscribeToWorkspaceRecordsFromFirestore,
} from './services/clinicFirestore.ts';
import type {
  AppSettings,
  AuthActor,
  Booking,
  BookingNotice,
  BookingStatus,
  CalledPatientEvent,
  Clinic,
  ConnectedStationInfo,
  CreateBookingPayload,
  CreateInventoryItemPayload,
  CreateTreasuryEntryPayload,
  CreateWorkspaceRecordPayload,
  Inquiry,
  InquiryStatus,
  InventoryItem,
  PublicStationConfiguredMap,
  ReceptionVisitStage,
  RolePermissionsMap,
  Room,
  StationRole,
  TreasuryEntry,
  TreasuryPaymentMethod,
  UpdateWorkspaceRecordPayload,
  WorkspaceRecord,
} from './types.ts';
import { formatIsoDateArabic } from './utils/dates.ts';
import {
  DEFAULT_ROLE_PERMISSIONS,
  hasActorPermission,
  sanitizeRolePermissionsMap,
} from './utils/permissions.ts';
import { delayMs, parseJsonResponseSafe } from './utils/safeFetch.ts';

const SYNC_CHANNEL_NAME = 'shifa-clinic-sync';
const PUBLIC_BRANDING_CACHE_KEY = 'shifa_public_branding_v1';

interface CachedPublicBranding {
  centerName: string;
  hotline: string;
  logoUrl: string;
}

function readCachedPublicBranding(): CachedPublicBranding | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(PUBLIC_BRANDING_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<CachedPublicBranding>;
    if (!parsed || typeof parsed.centerName !== 'string' || !parsed.centerName.trim()) {
      return null;
    }
    return {
      centerName: parsed.centerName.trim(),
      hotline:
        typeof parsed.hotline === 'string' && parsed.hotline.trim()
          ? parsed.hotline.trim()
          : DEFAULT_SETTINGS.hotline,
      logoUrl: sanitizeLogoUrl(parsed.logoUrl),
    };
  } catch {
    return null;
  }
}

function writeCachedPublicBranding(next: AppSettings): void {
  if (typeof window === 'undefined') return;
  try {
    const payload: CachedPublicBranding = {
      centerName: next.centerName,
      hotline: next.hotline,
      logoUrl: sanitizeLogoUrl(next.logoUrl),
    };
    window.localStorage.setItem(PUBLIC_BRANDING_CACHE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage quota or private mode failures
  }
}

function getOrCreateTabClientId(): string {
  if (typeof window === 'undefined') return 'server';
  try {
    const existing = window.sessionStorage.getItem('clinic-station-client-id');
    if (existing) return existing;
    const generated = `dev-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
    window.sessionStorage.setItem('clinic-station-client-id', generated);
    return generated;
  } catch {
    return `dev-${Date.now().toString(36)}`;
  }
}

function playPatientCallChime() {
  if (typeof window === 'undefined') return;
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(660, ctx.currentTime);
    osc.frequency.setValueAtTime(880, ctx.currentTime + 0.14);
    gain.gain.setValueAtTime(0.08, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.45);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.46);
  } catch {
    // Ignore audio context autoplay restrictions
  }
}

function getDefaultPageForStation(station: StationRole): DashboardPageId {
  if (station === 'doctor') return 'doctor-station';
  if (station === 'lab') return 'lab-orders';
  if (station === 'accounting') return 'accounting-station';
  if (station === 'inventory') return 'inventory';
  if (station === 'secretary') return 'booking';
  return 'home';
}

function detectPublicPortalMode() {
  if (typeof window === 'undefined') {
    return {
      isPublic: false,
      isLoginRoute: false,
      clinicParam: null,
      visitParam: null,
      refParam: null,
      stationParam: null as StationRole | null,
    };
  }
  const params = new URLSearchParams(window.location.search);
  const clinicParam = params.get('clinic');
  const visitParam = params.get('visit');
  const refParam = params.get('ref');
  const rawStation = params.get('station');
  const stationParam: StationRole | null =
    rawStation === 'secretary' ||
    rawStation === 'doctor' ||
    rawStation === 'lab' ||
    rawStation === 'accounting' ||
    rawStation === 'inventory' ||
    rawStation === 'admin'
      ? rawStation
      : null;
  const normalizedPath = window.location.pathname.toLowerCase().replace(/\/+$/, '');
  const isLoginRoute = normalizedPath === '/dashboard/login';
  const isPublic =
    !isLoginRoute &&
    (window.location.pathname.startsWith('/book') ||
      params.get('mode') === 'book' ||
      Boolean(clinicParam) ||
      Boolean(refParam));

  return { isPublic, isLoginRoute, clinicParam, visitParam, refParam, stationParam };
}

export default function App() {
  const [{ isPublic, clinicParam, visitParam, refParam, stationParam }] = useState(() =>
    detectPublicPortalMode()
  );

  const [cachedPublicBranding] = useState<CachedPublicBranding | null>(() =>
    readCachedPublicBranding()
  );
  const [publicConfigSettled, setPublicConfigSettled] = useState<boolean>(
    () => !isPublic || Boolean(readCachedPublicBranding())
  );
  const [clinics, setClinics] = useState<Clinic[]>(DEFAULT_CLINICS);
  const [settings, setSettings] = useState<AppSettings>(() =>
    cachedPublicBranding
      ? {
          ...DEFAULT_SETTINGS,
          centerName: cachedPublicBranding.centerName,
          hotline: cachedPublicBranding.hotline,
          logoUrl: cachedPublicBranding.logoUrl,
        }
      : DEFAULT_SETTINGS
  );
  const [rooms, setRooms] = useState<Room[]>(DEFAULT_ROOMS);
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [inquiries, setInquiries] = useState<Inquiry[]>([]);
  const [inventoryItems, setInventoryItems] = useState<InventoryItem[]>([]);
  const [loadingInventory, setLoadingInventory] = useState(false);
  const [treasuryEntries, setTreasuryEntries] = useState<TreasuryEntry[]>([]);
  const [workspaceRecords, setWorkspaceRecords] = useState<WorkspaceRecord[]>([]);
  const [loadingWorkspaceRecords, setLoadingWorkspaceRecords] = useState(false);
  const [rolePermissions, setRolePermissions] = useState<RolePermissionsMap>(
    DEFAULT_ROLE_PERMISSIONS
  );
  const [loadingBookings, setLoadingBookings] = useState(!isPublic);
  const [bookingsError, setBookingsError] = useState('');

  const [selectedClinicId, setSelectedClinicId] = useState<string>(DEFAULT_CLINICS[0].id);
  const [selectedVisitType, setSelectedVisitType] = useState<string>(
    DEFAULT_SETTINGS.visitTypes[0].label
  );
  const [ticketBooking, setTicketBooking] = useState<Booking | null>(null);
  const [showSettings, setShowSettings] = useState(false);
  const [showSettingsLockModal, setShowSettingsLockModal] = useState(false);
  const [settingsConfigured, setSettingsConfigured] = useState(false);
  const [settingsToken, setSettingsToken] = useState<string | null>(null);
  const [settingsManagedByEnv, setSettingsManagedByEnv] = useState(false);

  const [checkingSession, setCheckingSession] = useState(!isPublic);
  const [authConfigured, setAuthConfigured] = useState(true);
  const [stationConfigured, setStationConfigured] = useState<PublicStationConfiguredMap>({
    secretary: false,
    doctor: false,
    lab: false,
    accounting: false,
    inventory: false,
  });
  const [isAppAuthenticated, setIsAppAuthenticated] = useState(false);
  const [authToken, setAuthToken] = useState<string | null>(null);
  const [currentActor, setCurrentActor] = useState<AuthActor | null>(null);
  const [managedByEnv, setManagedByEnv] = useState(false);

  const [showPublicPortalLinkModal, setShowPublicPortalLinkModal] = useState(false);
  const [showNetworkModal, setShowNetworkModal] = useState(false);
  const [showNoticesModal, setShowNoticesModal] = useState(false);
  const [togglingBookingLock, setTogglingBookingLock] = useState(false);
  const [activePage, setActivePage] = useState<DashboardPageId>(() =>
    stationParam ? getDefaultPageForStation(stationParam) : 'home'
  );
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [selectedRoomId, setSelectedRoomId] = useState<string | null>(null);
  const [reportRoomId, setReportRoomId] = useState<string | null>(null);
  const [syncNotice, setSyncNotice] = useState('');
  const [connectedStations, setConnectedStations] = useState<ConnectedStationInfo[]>([]);
  const [latestCalledPatient, setLatestCalledPatient] = useState<CalledPatientEvent | null>(null);
  const [dismissedCallId, setDismissedCallId] = useState<string | null>(null);
  const [recentDataUpdate, setRecentDataUpdate] = useState<{
    id: string;
    summary: string;
    at: string;
  } | null>(null);
  const [dismissedDataUpdateId, setDismissedDataUpdateId] = useState<string | null>(null);
  const markDataUpdated = useCallback((summary: string) => {
    setRecentDataUpdate({
      id: `upd-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      summary,
      at: new Date().toISOString(),
    });
  }, []);

  const clientIdRef = useRef<string>(getOrCreateTabClientId());
  const wsRef = useRef<WebSocket | null>(null);
  const sseConnectedRef = useRef(false);
  const lastFullSyncAtRef = useRef(0);
  const syncInFlightRef = useRef(false);
  const knownBookingIdsRef = useRef<Set<string>>(new Set());
  const bookingsSnapshotReadyRef = useRef(false);
  const knownInquiryIdsRef = useRef<Set<string>>(new Set());
  const inquiriesSnapshotReadyRef = useRef(false);

  const activeStationRole: StationRole = !currentActor
    ? 'admin'
    : currentActor.role === 'editor'
    ? 'admin'
    : currentActor.stationLocked && currentActor.stationRole
    ? currentActor.stationRole
    : currentActor.stationRole ?? 'admin';

  const canViewAppointments = hasActorPermission(
    currentActor,
    'viewAppointments',
    rolePermissions
  );
  const canCreateBooking = hasActorPermission(currentActor, 'createBooking', rolePermissions);
  const canCallPatient = hasActorPermission(currentActor, 'callPatient', rolePermissions);
  const canManageRooms = hasActorPermission(currentActor, 'manageRooms', rolePermissions);
  const canViewAccounting = hasActorPermission(currentActor, 'viewAccounting', rolePermissions);
  const canManageTreasury = hasActorPermission(currentActor, 'manageTreasury', rolePermissions);
  const canAccessAccountingPage = canViewAccounting || canManageTreasury;
  const canViewInventory = hasActorPermission(currentActor, 'viewInventory', rolePermissions);
  const canManageInventory = hasActorPermission(currentActor, 'manageInventory', rolePermissions);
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
    !isEditorActor && (isFullAdminActor || (canCallPatient && activeStationRole === 'doctor'));
  const canOpenLabStation =
    !isEditorActor && (isFullAdminActor || activeStationRole === 'lab');
  const canOpenAccountingStation =
    !isEditorActor &&
    (isFullAdminActor || (canAccessAccountingPage && activeStationRole === 'accounting'));
  const canOpenInventoryStation =
    !isEditorActor && (isFullAdminActor || (canViewInventory && activeStationRole === 'inventory'));

  const notifySync = useCallback((message: string) => {
    setSyncNotice(message);
    window.setTimeout(() => {
      setSyncNotice((prev) => (prev === message ? '' : prev));
    }, 3200);
  }, []);

  const broadcastUpdate = useCallback(() => {
    try {
      const ch = new BroadcastChannel(SYNC_CHANNEL_NAME);
      ch.postMessage({ type: 'refresh', ts: Date.now() });
      ch.close();
    } catch {
      // BroadcastChannel unavailable in older contexts
    }
  }, []);

  useEffect(() => {
    const iconHref = settings.logoUrl || DEFAULT_CENTER_LOGO;
    const link = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
    if (link && link.getAttribute('href') !== iconHref) {
      link.setAttribute('href', iconHref);
    }
  }, [settings.logoUrl]);

  const applyConfigData = useCallback(
    (data: { clinics?: Clinic[]; settings?: AppSettings; rooms?: Room[] }) => {
      if (data?.clinics?.length) {
        setClinics(data.clinics);
        setSelectedClinicId((prev) => {
          if (clinicParam && data.clinics!.some((c) => c.id === clinicParam && !c.isClosed)) {
            return clinicParam;
          }
          const valid = data.clinics!.find((c) => c.id === prev && !c.isClosed);
          if (valid) return prev;
          const firstOpen = data.clinics!.find((c) => !c.isClosed) ?? data.clinics![0];
          return firstOpen?.id ?? prev;
        });
      }
      if (data?.settings) {
        writeCachedPublicBranding(data.settings);
        setSettings((prev) =>
          JSON.stringify(prev) === JSON.stringify(data.settings) ? prev : data.settings!
        );
        setPublicConfigSettled(true);
        if (data.settings.updateAlertEnabled === false) {
          setRecentDataUpdate(null);
        }
        setSelectedVisitType((prev) => {
          const enabled = data.settings!.visitTypes.filter((v) => v.enabled);
          if (visitParam && enabled.some((v) => v.label === visitParam)) {
            return visitParam;
          }
          if (enabled.some((v) => v.label === prev)) return prev;
          return enabled[0]?.label ?? prev;
        });
      }
      if (Array.isArray(data?.rooms) && data.rooms.length > 0) {
        setRooms(data.rooms);
      }
    },
    [clinicParam, visitParam]
  );

  const fetchConfig = useCallback(async () => {
    try {
      const res = await fetch('/api/config', {
        cache: 'no-store',
        credentials: 'same-origin',
        headers: authToken ? { Authorization: `Bearer ${authToken}` } : {},
      });
      const parsed = await parseJsonResponseSafe<{
        clinics?: Clinic[];
        settings?: AppSettings;
        rooms?: Room[];
      }>(res);
      if (!parsed.ok || !parsed.data) return;
      applyConfigData(parsed.data);
    } catch {
      // Keep current state if offline
    } finally {
      setPublicConfigSettled(true);
    }
  }, [applyConfigData, authToken]);

  const fetchBookings = useCallback(
    async (silent = false) => {
      if (isPublic || !isAppAuthenticated) return;
      if (!silent) setLoadingBookings(true);
      setBookingsError('');
      try {
        const res = await fetch('/api/bookings', {
          cache: 'no-store',
          credentials: 'same-origin',
          headers: authToken ? { Authorization: `Bearer ${authToken}` } : {},
        });
        if (res.status === 401) {
          setIsAppAuthenticated(false);
          setAuthToken(null);
          setCurrentActor(null);
          setShowSettings(false);
          return;
        }
        const parsed = await parseJsonResponseSafe<{ bookings?: Booking[]; error?: string }>(
          res,
          'تعذر تحميل سجل الحجوزات.'
        );
        if (!parsed.ok || !parsed.data) {
          if (parsed.isRateLimited && silent) return;
          throw new Error(parsed.errorMessage || 'تعذر تحميل سجل الحجوزات.');
        }
        const nextBookings = parsed.data.bookings ?? [];
        for (const b of nextBookings) {
          knownBookingIdsRef.current.add(b.id);
        }
        bookingsSnapshotReadyRef.current = true;
        setBookings(nextBookings);
      } catch (err) {
        if (!silent) {
          setBookingsError(err instanceof Error ? err.message : 'حدث خطأ أثناء تحميل المواعيد.');
        }
      } finally {
        if (!silent) setLoadingBookings(false);
      }
    },
    [isPublic, isAppAuthenticated, authToken]
  );

  const fetchInquiries = useCallback(async () => {
    if (isPublic || !isAppAuthenticated) return;
    try {
      const res = await fetch('/api/inquiries', {
        cache: 'no-store',
        credentials: 'same-origin',
        headers: authToken ? { Authorization: `Bearer ${authToken}` } : {},
      });
      const parsed = await parseJsonResponseSafe<{ inquiries?: Inquiry[] }>(res);
      if (!parsed.ok || !parsed.data) return;
      const nextInquiries = parsed.data.inquiries ?? [];
      for (const item of nextInquiries) {
        knownInquiryIdsRef.current.add(item.id);
      }
      inquiriesSnapshotReadyRef.current = true;
      setInquiries(nextInquiries);
    } catch {
      // Keep current inquiries list on transient failure
    }
  }, [isPublic, isAppAuthenticated, authToken]);

  const fetchRolePermissions = useCallback(async () => {
    if (isPublic || !isAppAuthenticated) return;
    try {
      const res = await fetch('/api/permissions', {
        cache: 'no-store',
        credentials: 'same-origin',
        headers: authToken ? { Authorization: `Bearer ${authToken}` } : {},
      });
      const parsed = await parseJsonResponseSafe<{ rolePermissions?: RolePermissionsMap }>(res);
      if (!parsed.ok || !parsed.data) return;
      if (parsed.data.rolePermissions) {
        setRolePermissions(sanitizeRolePermissionsMap(parsed.data.rolePermissions));
      }
    } catch {
      // Keep current permissions map on transient network errors
    }
  }, [isPublic, isAppAuthenticated, authToken]);

  const refreshSystemSnapshot = useCallback(async () => {
    await Promise.all([fetchConfig(), fetchRolePermissions()]);
  }, [fetchConfig, fetchRolePermissions]);

  const appUpdates = useAppUpdates(refreshSystemSnapshot);

  const fetchInventory = useCallback(
    async (silent = false) => {
      if (isPublic || !isAppAuthenticated || !canOpenInventoryStation) return;
      if (!silent) setLoadingInventory(true);
      try {
        const res = await fetch('/api/inventory', {
          cache: 'no-store',
          credentials: 'same-origin',
          headers: authToken ? { Authorization: `Bearer ${authToken}` } : {},
        });
        const parsed = await parseJsonResponseSafe<{ items?: InventoryItem[] }>(res);
        if (!parsed.ok || !parsed.data) return;
        if (Array.isArray(parsed.data.items)) {
          setInventoryItems(parsed.data.items);
        }
      } catch {
        // Keep current inventory list on transient network errors
      } finally {
        if (!silent) setLoadingInventory(false);
      }
    },
    [isPublic, isAppAuthenticated, canOpenInventoryStation, authToken]
  );

  const fetchTreasury = useCallback(async () => {
    if (isPublic || !isAppAuthenticated || !canOpenAccountingStation || !canManageTreasury) return;
    try {
      const res = await fetch('/api/treasury', {
        cache: 'no-store',
        credentials: 'same-origin',
        headers: authToken ? { Authorization: `Bearer ${authToken}` } : {},
      });
      const parsed = await parseJsonResponseSafe<{ entries?: TreasuryEntry[] }>(res);
      if (!parsed.ok || !parsed.data) return;
      if (Array.isArray(parsed.data.entries)) {
        setTreasuryEntries(parsed.data.entries);
      }
    } catch {
      // Keep current treasury list on transient network errors
    }
  }, [isPublic, isAppAuthenticated, canOpenAccountingStation, canManageTreasury, authToken]);

  const fetchWorkspaceRecords = useCallback(
    async (silent = false) => {
      if (isPublic || !isAppAuthenticated) return;
      if (!silent) setLoadingWorkspaceRecords(true);
      try {
        const res = await fetch('/api/workspace-records', {
          cache: 'no-store',
          credentials: 'same-origin',
          headers: authToken ? { Authorization: `Bearer ${authToken}` } : {},
        });
        const parsed = await parseJsonResponseSafe<{ records?: WorkspaceRecord[] }>(res);
        if (!parsed.ok || !parsed.data) return;
        if (Array.isArray(parsed.data.records)) {
          setWorkspaceRecords(parsed.data.records);
        }
      } catch {
        // Keep current workspace records on transient failure
      } finally {
        if (!silent) setLoadingWorkspaceRecords(false);
      }
    },
    [isPublic, isAppAuthenticated, authToken]
  );

  const syncAllData = useCallback(
    async (force = false) => {
      if (syncInFlightRef.current) return;
      const now = Date.now();
      if (!force && now - lastFullSyncAtRef.current < 30_000) return;
      syncInFlightRef.current = true;
      lastFullSyncAtRef.current = now;
      try {
        await fetchConfig();
        if (!isPublic && isAppAuthenticated) {
          await Promise.all([
            fetchBookings(true),
            fetchInquiries(),
            fetchRolePermissions(),
            fetchInventory(true),
            fetchTreasury(),
            fetchWorkspaceRecords(true),
          ]);
        }
      } finally {
        syncInFlightRef.current = false;
      }
    },
    [
      fetchConfig,
      fetchBookings,
      fetchInquiries,
      fetchRolePermissions,
      fetchInventory,
      fetchTreasury,
      fetchWorkspaceRecords,
      isPublic,
      isAppAuthenticated,
    ]
  );

  useEffect(() => {
    if (isPublic) {
      setCheckingSession(false);
      return;
    }
    let active = true;
    fetch('/api/auth/status', { cache: 'no-store', credentials: 'same-origin' })
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null)
      .then(
          (appData: {
            configured?: boolean;
            authenticated?: boolean;
            managedByEnv?: boolean;
            stationConfigured?: PublicStationConfiguredMap;
            actor?: AuthActor | null;
            rolePermissions?: RolePermissionsMap;
          } | null) => {
            if (!active) return;
            if (appData) {
              setAuthConfigured(appData.configured !== false);
              if (appData.stationConfigured) {
                setStationConfigured(appData.stationConfigured);
              }
              if (appData.rolePermissions) {
                setRolePermissions(sanitizeRolePermissionsMap(appData.rolePermissions));
              }
              if (appData.authenticated) {
                const resolvedActor = appData.actor ?? { role: 'admin', name: 'الإدارة' };
                const targetStation: StationRole =
                  resolvedActor.role === 'editor'
                    ? 'admin'
                    : resolvedActor.stationLocked && resolvedActor.stationRole
                    ? resolvedActor.stationRole
                    : resolvedActor.stationRole ?? 'admin';
                setIsAppAuthenticated(true);
                setCurrentActor({ ...resolvedActor, stationRole: targetStation });
                setActivePage(getDefaultPageForStation(targetStation));
              } else {
                setCurrentActor(null);
              }
              setManagedByEnv(Boolean(appData.managedByEnv));
            }
          }
      )
      .finally(() => {
        if (active) setCheckingSession(false);
      });

    const handlePageShow = (event: PageTransitionEvent) => {
      if (event.persisted) {
        setIsAppAuthenticated(false);
        setAuthToken(null);
        setCurrentActor(null);
        setShowSettings(false);
        setShowSettingsLockModal(false);
        setSettingsToken(null);
      }
    };
    window.addEventListener('pageshow', handlePageShow);

    return () => {
      active = false;
      window.removeEventListener('pageshow', handlePageShow);
    };
  }, [isPublic]);

  useEffect(() => {
    if (!isPublic || publicConfigSettled) return;
    const timer = window.setTimeout(() => setPublicConfigSettled(true), 1200);
    return () => window.clearTimeout(timer);
  }, [isPublic, publicConfigSettled]);

  useEffect(() => {
    void fetchConfig();
    if (!isPublic && isAppAuthenticated) {
      void fetchBookings();
      void fetchInquiries();
      void fetchRolePermissions();
      void fetchInventory();
      void fetchTreasury();
      void fetchWorkspaceRecords();
    }
  }, [
    fetchConfig,
    fetchBookings,
    fetchInquiries,
    fetchRolePermissions,
    fetchInventory,
    fetchTreasury,
    fetchWorkspaceRecords,
    isPublic,
    isAppAuthenticated,
  ]);

  useEffect(() => {
    if (
      isPublic ||
      !isAppAuthenticated ||
      activePage !== 'accounting-station'
    ) {
      return;
    }
    void fetchBookings(true);
    void fetchTreasury();
    void fetchWorkspaceRecords();
  }, [
    isPublic,
    isAppAuthenticated,
    activePage,
    fetchBookings,
    fetchTreasury,
    fetchWorkspaceRecords,
  ]);

  useEffect(() => {
    const canListenRooms = !isPublic && isAppAuthenticated;
    const unsubscribe = subscribeToConfigFromFirestore(
      (nextClinics) => applyConfigData({ clinics: nextClinics }),
      (nextSettings) => applyConfigData({ settings: nextSettings }),
      canListenRooms ? (nextRooms) => applyConfigData({ rooms: nextRooms }) : undefined
    );
    return unsubscribe;
  }, [applyConfigData, isPublic, isAppAuthenticated]);

  useEffect(() => {
    if (isPublic || !isAppAuthenticated) return;

    const unsubBookings = subscribeToBookingsFromFirestore(
      (list) => {
        if (!bookingsSnapshotReadyRef.current) {
          bookingsSnapshotReadyRef.current = true;
          for (const b of list) {
            knownBookingIdsRef.current.add(b.id);
          }
        } else {
          const added = list.filter((b) => !knownBookingIdsRef.current.has(b.id));
          for (const b of list) {
            knownBookingIdsRef.current.add(b.id);
          }
          if (added.length === 1) {
            const msg = `تم تسجيل حجز جديد: ${added[0].patientName} (${added[0].clinicName})`;
            notifySync(msg);
            markDataUpdated(msg);
          } else if (added.length > 1) {
            const msg = `تم تسجيل ${added.length} حجوزات جديدة`;
            notifySync(msg);
            markDataUpdated(msg);
          }
        }
        setBookings(list);
        setLoadingBookings(false);
        setBookingsError('');
      },
      () => {
        // Fallback SSE and polling continue if Firestore listener fails transiently
      }
    );

    const unsubInquiries = subscribeToInquiriesFromFirestore(
      (list) => {
        if (!inquiriesSnapshotReadyRef.current) {
          inquiriesSnapshotReadyRef.current = true;
          for (const item of list) {
            knownInquiryIdsRef.current.add(item.id);
          }
        } else {
          const added = list.filter((item) => !knownInquiryIdsRef.current.has(item.id));
          for (const item of list) {
            knownInquiryIdsRef.current.add(item.id);
          }
          if (added.length === 1) {
            notifySync(
              `تم استلام ${added[0].type === 'complaint' ? 'شكوى' : 'استفسار'}: ${added[0].subject}`
            );
          } else if (added.length > 1) {
            notifySync(`تم استلام ${added.length} شكاوى أو استفسارات جديدة`);
          }
        }
        setInquiries(list);
      },
      () => {
        // Fallback SSE and polling continue if Firestore listener fails transiently
      }
    );

    const unsubPermissions = subscribeToRolePermissionsFromFirestore(
      (nextPermissions) => {
        setRolePermissions(nextPermissions);
      },
      () => {
        // Fallback SSE and polling continue if Firestore listener fails transiently
      }
    );

    let unsubInventory = () => {};
    if (canOpenInventoryStation) {
      unsubInventory = subscribeToInventoryFromFirestore(
        (list) => {
          setInventoryItems(list);
          setLoadingInventory(false);
        },
        () => {
          // Fallback SSE and polling continue if Firestore listener fails transiently
        }
      );
    } else {
      setInventoryItems([]);
    }

    let unsubTreasury = () => {};
    if (canOpenAccountingStation && canManageTreasury) {
      unsubTreasury = subscribeToTreasuryFromFirestore(
        (list) => {
          setTreasuryEntries(list);
        },
        () => {
          // Fallback SSE and polling continue if Firestore listener fails transiently
        }
      );
    } else {
      setTreasuryEntries([]);
    }

    const unsubWorkspaceRecords = subscribeToWorkspaceRecordsFromFirestore(
      (list) => {
        setWorkspaceRecords(list);
        setLoadingWorkspaceRecords(false);
      },
      () => {
        // Fallback SSE and polling continue if Firestore listener fails transiently
      }
    );

    return () => {
      unsubBookings();
      unsubInquiries();
      unsubPermissions();
      unsubInventory();
      unsubTreasury();
      unsubWorkspaceRecords();
    };
  }, [
    isPublic,
    isAppAuthenticated,
    canOpenInventoryStation,
    canOpenAccountingStation,
    canManageTreasury,
    notifySync,
    markDataUpdated,
  ]);

  useEffect(() => {
    if (isPublic || !isAppAuthenticated || !currentActor) return;
    const isPageAllowed = (() => {
      switch (activePage) {
        case 'home':
        case 'doctor-station':
        case 'accounting-station':
        case 'inventory':
        case 'doctors':
        case 'employees':
        case 'medications':
        case 'lab-orders':
          return true;
        case 'booking':
          return canCreateBooking;
        case 'rooms':
          return canManageRooms;
        case 'complaints':
          return canManageComplaints;
        case 'reports':
          return canViewReports;
        case 'appointments':
        case 'patients':
        case 'phone-lookup':
          return canViewAppointments;
        case 'phone-cancel':
          return canCancelBooking;
        default:
          return true;
      }
    })();

    if (!isPageAllowed) {
      setActivePage('home');
    }
  }, [
    isPublic,
    isAppAuthenticated,
    currentActor,
    activePage,
    canCallPatient,
    canAccessAccountingPage,
    canViewInventory,
    canCreateBooking,
    canManageRooms,
    canManageComplaints,
    canViewReports,
    canViewAppointments,
    canCancelBooking,
  ]);

  const handleRealtimeEvent = useCallback(
    (eventName: string, parsed: Record<string, unknown>) => {
      if (eventName === 'station:welcome') {
        if (Array.isArray(parsed.stations)) {
          setConnectedStations(parsed.stations as ConnectedStationInfo[]);
        }
        if (parsed.latestCalledPatient) {
          setLatestCalledPatient(parsed.latestCalledPatient as CalledPatientEvent);
        }
        return;
      }

      if (eventName === 'stations:updated') {
        if (Array.isArray(parsed.stations)) {
          setConnectedStations(parsed.stations as ConnectedStationInfo[]);
        }
        return;
      }

      if (eventName === 'patient:called') {
        const call = parsed.call as CalledPatientEvent | undefined;
        if (!call) return;
        setLatestCalledPatient(call);
        setDismissedCallId(null);
        playPatientCallChime();
        notifySync(`نداء من ${call.clinicName}: المريض ${call.patientName}`);
        return;
      }

      if (eventName === 'booking:created') {
        const incoming = parsed.booking as Booking | undefined;
        if (!incoming) return;
        const alreadyKnown = knownBookingIdsRef.current.has(incoming.id);
        knownBookingIdsRef.current.add(incoming.id);
        setBookings((prev) => {
          if (prev.some((b) => b.id === incoming.id)) return prev;
          return [incoming, ...prev];
        });
        if (!alreadyKnown) {
          const msg = `تم تسجيل حجز جديد: ${incoming.patientName} (${incoming.clinicName})`;
          notifySync(msg);
          markDataUpdated(msg);
        }
        return;
      }

      if (eventName === 'booking:updated') {
        const incoming = parsed.booking as Booking | undefined;
        if (!incoming) return;
        knownBookingIdsRef.current.add(incoming.id);
        setBookings((prev) => {
          const exists = prev.some((b) => b.id === incoming.id);
          return exists
            ? prev.map((b) => (b.id === incoming.id ? incoming : b))
            : [incoming, ...prev];
        });
        markDataUpdated(`تم تحديث بيانات حجز: ${incoming.patientName}`);
        return;
      }

      if (eventName === 'booking:deleted') {
        const id = typeof parsed.id === 'string' ? parsed.id : '';
        if (!id) return;
        setBookings((prev) => prev.filter((b) => b.id !== id));
        markDataUpdated('تم حذف حجز من السجل');
        return;
      }

      if (eventName === 'bookings:cleared') {
        knownBookingIdsRef.current.clear();
        setBookings([]);
        markDataUpdated('تم مسح سجل الحجوزات');
        return;
      }

      if (eventName === 'config:updated') {
        const incomingConfig = parsed as { clinics?: Clinic[]; settings?: AppSettings; rooms?: Room[] };
        applyConfigData(incomingConfig);
        if (incomingConfig.settings?.updateAlertEnabled !== false) {
          markDataUpdated('تم تحديث إعدادات وبنود المركز والغرف');
        }
        return;
      }

      if (eventName === 'inquiry:created') {
        const incoming = parsed.inquiry as Inquiry | undefined;
        if (!incoming) return;
        const alreadyKnown = knownInquiryIdsRef.current.has(incoming.id);
        knownInquiryIdsRef.current.add(incoming.id);
        setInquiries((prev) =>
          prev.some((i) => i.id === incoming.id) ? prev : [incoming, ...prev]
        );
        if (!alreadyKnown) {
          notifySync(
            `تم استلام ${incoming.type === 'complaint' ? 'شكوى' : 'استفسار'}: ${incoming.subject}`
          );
        }
        return;
      }

      if (eventName === 'inquiry:updated') {
        const incoming = parsed.inquiry as Inquiry | undefined;
        if (!incoming) return;
        knownInquiryIdsRef.current.add(incoming.id);
        setInquiries((prev) =>
          prev.some((i) => i.id === incoming.id)
            ? prev.map((i) => (i.id === incoming.id ? incoming : i))
            : [incoming, ...prev]
        );
        return;
      }

      if (eventName === 'inquiry:deleted') {
        const id = typeof parsed.id === 'string' ? parsed.id : '';
        if (!id) return;
        setInquiries((prev) => prev.filter((i) => i.id !== id));
        return;
      }

      if (eventName === 'permissions:updated') {
        if (parsed.rolePermissions) {
          setRolePermissions(sanitizeRolePermissionsMap(parsed.rolePermissions));
          notifySync('تم تحديث مصفوفة الصلاحيات في العيادة');
          markDataUpdated('تم تحديث مصفوفة الصلاحيات في العيادة');
        }
        return;
      }

      if (eventName === 'inventory:created' || eventName === 'inventory:updated') {
        const incoming = parsed.item as InventoryItem | undefined;
        if (!incoming) return;
        setInventoryItems((prev) => {
          const exists = prev.some((item) => item.id === incoming.id);
          return exists
            ? prev.map((item) => (item.id === incoming.id ? incoming : item))
            : [incoming, ...prev];
        });
        return;
      }

      if (eventName === 'inventory:deleted') {
        const id = typeof parsed.id === 'string' ? parsed.id : '';
        if (!id) return;
        setInventoryItems((prev) => prev.filter((item) => item.id !== id));
        return;
      }

      if (eventName === 'treasury:created') {
        const incoming = parsed.entry as TreasuryEntry | undefined;
        if (!incoming) return;
        setTreasuryEntries((prev) =>
          prev.some((entry) => entry.id === incoming.id) ? prev : [incoming, ...prev]
        );
        return;
      }

      if (eventName === 'treasury:deleted') {
        const id = typeof parsed.id === 'string' ? parsed.id : '';
        if (!id) return;
        setTreasuryEntries((prev) => prev.filter((entry) => entry.id !== id));
        return;
      }

      if (eventName === 'workspace:records-updated') {
        const action = typeof parsed.action === 'string' ? parsed.action : '';
        if (action === 'deleted') {
          const id = typeof parsed.id === 'string' ? parsed.id : '';
          if (id) {
            setWorkspaceRecords((prev) => prev.filter((r) => r.id !== id));
            markDataUpdated('تم تحديث سجلات الأقسام والمعمل');
          }
          return;
        }
        const incoming = parsed.record as WorkspaceRecord | undefined;
        if (!incoming) return;
        setWorkspaceRecords((prev) => {
          const exists = prev.some((r) => r.id === incoming.id);
          return exists
            ? prev.map((r) => (r.id === incoming.id ? incoming : r))
            : [incoming, ...prev];
        });
        markDataUpdated('تم تحديث سجلات الأقسام والمعمل');
        return;
      }

      if (eventName === 'system:update-available') {
        appUpdates.markRemoteUpdateAvailable();
        const msg =
          typeof parsed.message === 'string' && parsed.message.trim()
            ? parsed.message.trim()
            : 'يتوفر تحديث جديد للنظام';
        notifySync(msg);
      }
    },
    [applyConfigData, appUpdates, notifySync, markDataUpdated]
  );

  // Real-time WebSocket connection for LAN multi-device station sync & presence
  useEffect(() => {
    if (isPublic || !isAppAuthenticated || typeof WebSocket === 'undefined') return;

    let cancelled = false;
    let reconnectTimer: number | null = null;
    let pingTimer: number | null = null;
    let reconnectAttempts = 0;

    function connectWs() {
      if (cancelled) return;
      const wsProto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const params = new URLSearchParams({
        clientId: clientIdRef.current,
        station: activeStationRole,
      });
      if (authToken) params.set('token', authToken);
      const ws = new WebSocket(`${wsProto}//${window.location.host}/ws/clinic?${params.toString()}`);
      wsRef.current = ws;
      const openedAtRef = { ts: 0 };

      ws.onopen = () => {
        openedAtRef.ts = Date.now();
        reconnectAttempts = 0;
        if (pingTimer !== null) window.clearInterval(pingTimer);
        pingTimer = window.setInterval(() => {
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ type: 'ping' }));
          }
        }, 25_000);
      };

      ws.onmessage = (msgEvent) => {
        try {
          const payload = JSON.parse(String(msgEvent.data)) as {
            event?: string;
            data?: Record<string, unknown>;
          };
          if (payload.event && payload.data) {
            handleRealtimeEvent(payload.event, payload.data);
          }
        } catch {
          // Ignore malformed WS message
        }
      };

      ws.onclose = () => {
        if (wsRef.current === ws) wsRef.current = null;
        if (pingTimer !== null) {
          window.clearInterval(pingTimer);
          pingTimer = null;
        }
        if (!cancelled) {
          reconnectAttempts += 1;
          const backoffMs = Math.min(60_000, 3000 * Math.pow(2, Math.min(reconnectAttempts - 1, 4)));
          reconnectTimer = window.setTimeout(connectWs, backoffMs);
        }
      };
    }

    connectWs();

    return () => {
      cancelled = true;
      if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
      if (pingTimer !== null) window.clearInterval(pingTimer);
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
    };
  }, [isPublic, isAppAuthenticated, authToken, activeStationRole, handleRealtimeEvent]);

  // SSE fallback stream (also works through proxies without WS upgrades)
  useEffect(() => {
    if (isPublic || !isAppAuthenticated || typeof EventSource === 'undefined') {
      sseConnectedRef.current = false;
      return;
    }

    let hasOpenedBefore = false;
    const streamParams = new URLSearchParams({
      clientId: clientIdRef.current,
      station: activeStationRole,
    });
    if (authToken) streamParams.set('token', authToken);
    const stream = new EventSource(`/api/bookings/stream?${streamParams.toString()}`, {
      withCredentials: true,
    });

    stream.onopen = () => {
      sseConnectedRef.current = true;
      if (hasOpenedBefore) {
        void syncAllData(false);
      }
      hasOpenedBefore = true;
    };

    stream.onerror = () => {
      sseConnectedRef.current = false;
    };

    const sseEvents = [
      'booking:created',
      'booking:updated',
      'booking:deleted',
      'bookings:cleared',
      'config:updated',
      'inquiry:created',
      'inquiry:updated',
      'inquiry:deleted',
      'permissions:updated',
      'inventory:created',
      'inventory:updated',
      'inventory:deleted',
      'treasury:created',
      'treasury:deleted',
      'workspace:records-updated',
      'stations:updated',
      'patient:called',
      'system:update-available',
    ] as const;

    for (const eventName of sseEvents) {
      stream.addEventListener(eventName, (event) => {
        try {
          const parsed = JSON.parse((event as MessageEvent).data) as Record<string, unknown>;
          handleRealtimeEvent(eventName, parsed);
        } catch {
          // Ignore malformed event payload
        }
      });
    }

    return () => {
      sseConnectedRef.current = false;
      stream.close();
    };
  }, [isPublic, isAppAuthenticated, authToken, activeStationRole, syncAllData, handleRealtimeEvent]);

  useEffect(() => {
    let channel: BroadcastChannel | null = null;
    try {
      channel = new BroadcastChannel(SYNC_CHANNEL_NAME);
      channel.onmessage = () => {
        void syncAllData(false);
      };
    } catch {
      // Ignore if BroadcastChannel unsupported
    }

    const handleSyncNow = () => {
      if (document.visibilityState === 'visible') {
        void syncAllData(false);
      }
    };
    document.addEventListener('visibilitychange', handleSyncNow);
    window.addEventListener('focus', handleSyncNow);

    const pollId =
      !isPublic && isAppAuthenticated
        ? window.setInterval(() => {
            if (document.visibilityState !== 'visible') return;
            const hasRealtimeTransport =
              sseConnectedRef.current || wsRef.current?.readyState === WebSocket.OPEN;
            if (!hasRealtimeTransport) {
              void syncAllData(false);
            }
          }, 90_000)
        : null;

    return () => {
      channel?.close();
      document.removeEventListener('visibilitychange', handleSyncNow);
      window.removeEventListener('focus', handleSyncNow);
      if (pollId !== null) window.clearInterval(pollId);
    };
  }, [syncAllData, isPublic, isAppAuthenticated]);

  // Isolated Patient Booking View (/book, ?mode=book, ?clinic=..., ?ref=...)
  if (isPublic) {
    if (!publicConfigSettled) {
      return (
        <div className="min-h-screen flex items-center justify-center bg-white text-slate-500">
          <div className="w-8 h-8 border-2 border-[#00B5AD] border-t-transparent rounded-full animate-spin" />
        </div>
      );
    }
    return (
      <PublicBookingPortal
        clinics={clinics}
        settings={settings}
        initialClinicId={
          clinicParam && clinics.some((c) => c.id === clinicParam && !c.isClosed)
            ? clinicParam
            : selectedClinicId
        }
        initialVisitType={
          visitParam && settings.visitTypes.some((v) => v.enabled && v.label === visitParam)
            ? visitParam
            : selectedVisitType
        }
        initialRefCode={refParam}
        onBookingCreated={() => broadcastUpdate()}
      />
    );
  }

  if (checkingSession) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 text-slate-700">
        <div className="text-center space-y-2.5">
          <div className="w-8 h-8 border-2 border-teal-700 border-t-transparent rounded-full animate-spin mx-auto" />
          <p className="text-sm font-medium">جاري التحقق من جلسة الدخول...</p>
        </div>
      </div>
    );
  }

  // Exterior App Login Gate (Passcode only, no Gmail)
  if (!isAppAuthenticated) {
    return (
      <AppLoginScreen
        centerName={settings.centerName}
        logoUrl={settings.logoUrl}
        configured={authConfigured}
        initialStation={stationParam ?? 'admin'}
        stationConfigured={stationConfigured}
        onAuthenticated={(token, envManaged, actor) => {
          const resolvedActor = actor ?? { role: 'admin', name: 'الإدارة' };
          const targetStation: StationRole =
            resolvedActor.role === 'editor'
              ? 'admin'
              : resolvedActor.stationLocked && resolvedActor.stationRole
              ? resolvedActor.stationRole
              : resolvedActor.stationRole ?? 'admin';
          setAuthConfigured(true);
          setIsAppAuthenticated(true);
          setAuthToken(token);
          setCurrentActor({ ...resolvedActor, stationRole: targetStation });
          setActivePage(getDefaultPageForStation(targetStation));
          setManagedByEnv(envManaged);
        }}
      />
    );
  }

  function handleSelectPage(page: DashboardPageId) {
    setActivePage(page);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function handleOpenHome() {
    handleSelectPage('home');
  }

  function handleOpenBooking() {
    handleSelectPage('booking');
  }

  function handleOpenAppointments() {
    handleSelectPage('appointments');
  }

  function handleOpenRooms() {
    handleSelectPage('rooms');
  }

  function handleOpenComplaints() {
    handleSelectPage('complaints');
  }

  function handleJumpToPhoneLookup() {
    handleSelectPage('phone-lookup');
  }

  function handleJumpToPhoneCancel() {
    handleSelectPage('phone-cancel');
  }

  async function handleCallPatient(booking: Booking): Promise<void> {
    const res = await fetch('/api/stations/call-patient', {
      method: 'POST',
      credentials: 'same-origin',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
        ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
      },
      body: JSON.stringify({ bookingId: booking.id }),
    });
    const data = (await res.json()) as { call?: CalledPatientEvent; error?: string };
    if (!res.ok || !data.call) {
      throw new Error(data.error || 'تعذر إرسال نداء المريض.');
    }
    setLatestCalledPatient(data.call);
    setDismissedCallId(null);
  }

  async function handleSwitchStation(nextRole: StationRole): Promise<void> {
    const res = await fetch('/api/stations/switch', {
      method: 'POST',
      credentials: 'same-origin',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
        ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
      },
      body: JSON.stringify({
        stationRole: nextRole,
        clientId: clientIdRef.current,
      }),
    });
    const data = (await res.json()) as { token?: string; actor?: AuthActor; error?: string };
    if (res.ok && data.actor) {
      if (data.token) setAuthToken(data.token);
      setCurrentActor(data.actor);
      setActivePage(getDefaultPageForStation(nextRole));
      if (wsRef.current?.readyState === WebSocket.OPEN) {
        wsRef.current.send(
          JSON.stringify({ type: 'station:update', stationRole: nextRole })
        );
      }
      notifySync(
        nextRole === 'doctor'
          ? 'تم تحويل هذا الجهاز إلى شاشة الطبيب'
          : nextRole === 'lab'
          ? 'تم تحويل هذا الجهاز إلى شاشة المعمل'
          : nextRole === 'accounting'
          ? 'تم تحويل هذا الجهاز إلى شاشة الحسابات'
          : nextRole === 'inventory'
          ? 'تم تحويل هذا الجهاز إلى شاشة المخزن'
          : nextRole === 'secretary'
          ? 'تم تحويل هذا الجهاز إلى جهاز السكرتيرة'
          : 'تم تحويل هذا الجهاز إلى وضع الإدارة الشامل'
      );
    }
  }

  async function handleCreateBooking(payload: CreateBookingPayload): Promise<Booking> {
    const submitOnce = async () => {
      const res = await fetch('/api/bookings', {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
          ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
        },
        body: JSON.stringify({ ...payload, bookingSource: 'staff_app' }),
      });
      return parseJsonResponseSafe<{ booking?: Booking; error?: string }>(res, 'تعذر حفظ الحجز.');
    };

    let result = await submitOnce();
    if (result.isRateLimited && !result.data?.error) {
      await delayMs(1000);
      result = await submitOnce();
    }

    let created: Booking;
    if (result.isRateLimited && !result.data?.error) {
      created = await createBookingInFirestore(payload, {
        id: currentActor?.editorId || 'admin',
        name: currentActor?.name || 'الإدارة',
        role: currentActor?.role === 'editor' ? 'editor' : 'admin',
      });
    } else if (!result.ok || !result.data?.booking) {
      throw new Error(result.errorMessage || 'تعذر حفظ الحجز.');
    } else {
      created = result.data.booking;
    }

    knownBookingIdsRef.current.add(created.id);
    setBookings((prev) => (prev.some((b) => b.id === created.id) ? prev : [created, ...prev]));
    broadcastUpdate();
    notifySync('تم حفظ الحجز سحابياً وظهوره فوراً في السجل');
    markDataUpdated(`تم تسجيل حجز جديد: ${created.patientName}`);
    return created;
  }

  async function handleUpdateBooking(
    id: string,
    updates: {
      status?: BookingStatus;
      receptionStage?: ReceptionVisitStage;
      date?: string;
      timeSlot?: string;
      paidAmount?: number;
      discountAmount?: number;
      paymentNotes?: string;
      paymentMethod?: TreasuryPaymentMethod;
    }
  ): Promise<void> {
    const res = await fetch(`/api/bookings/${id}`, {
      method: 'PATCH',
      credentials: 'same-origin',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
        ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
      },
      body: JSON.stringify(updates),
    });
    const parsed = await parseJsonResponseSafe<{
      booking?: Booking;
      treasuryEntry?: TreasuryEntry | null;
      error?: string;
    }>(res, 'تعذر تحديث الحجز.');
    if (res.status === 401) {
      setIsAppAuthenticated(false);
      setAuthToken(null);
      setShowSettings(false);
      throw new Error(parsed.errorMessage || 'انتهت الجلسة. يرجى إدخال الرقم السري مجدداً.');
    }
    if (!parsed.ok || !parsed.data?.booking) {
      throw new Error(parsed.errorMessage || 'تعذر تحديث الحجز.');
    }
    const updated = parsed.data.booking;
    setBookings((prev) => prev.map((b) => (b.id === updated.id ? updated : b)));
    const createdTreasury = parsed.data.treasuryEntry;
    if (createdTreasury) {
      setTreasuryEntries((prev) =>
        prev.some((entry) => entry.id === createdTreasury.id)
          ? prev
          : [createdTreasury, ...prev]
      );
    }
    broadcastUpdate();
    const syncMessage =
      typeof updates.paidAmount === 'number' || typeof updates.discountAmount === 'number'
        ? createdTreasury
          ? 'تم تأكيد التحصيل وترحيل القيمة إلى الخزنة تلقائياً'
          : 'تم تأكيد الدفع والخصم من الحسابات ومزامنة التحديث تلقائياً'
        : updates.status === 'completed'
        ? 'تم إتمام الكشف وترحيل المريض إلى تقارير المرضى'
        : updates.receptionStage
        ? 'تم تحديث مرحلة المريض في الاستقبال'
        : 'تم تحديث بيانات الموعد ومزامنة السجل';
    notifySync(syncMessage);
    markDataUpdated(syncMessage);
  }

  async function handleDeleteBooking(id: string): Promise<void> {
    const res = await fetch(`/api/bookings/${id}`, {
      method: 'DELETE',
      credentials: 'same-origin',
      headers: {
        'X-Requested-With': 'XMLHttpRequest',
        ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
      },
    });
    if (res.status === 401) {
      setIsAppAuthenticated(false);
      setAuthToken(null);
      setShowSettings(false);
      throw new Error('انتهت الجلسة. يرجى إدخال الرقم السري مجدداً.');
    }
    if (!res.ok) {
      const parsed = await parseJsonResponseSafe<{ error?: string }>(res, 'تعذر حذف الحجز.');
      throw new Error(parsed.errorMessage || 'تعذر حذف الحجز.');
    }
    setBookings((prev) => prev.filter((b) => b.id !== id));
    broadcastUpdate();
    notifySync('تم حذف السجل وتحديث المواعيد');
  }

  async function handleUpdateInquiry(
    id: string,
    updates: { status?: InquiryStatus; adminReply?: string }
  ): Promise<void> {
    const res = await fetch(`/api/inquiries/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      credentials: 'same-origin',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
        ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
      },
      body: JSON.stringify(updates),
    });
    const data = (await res.json()) as { inquiry?: Inquiry; error?: string };
    if (!res.ok || !data.inquiry) {
      throw new Error(data.error || 'تعذر تحديث الشكوى أو الاستفسار.');
    }
    const updated = data.inquiry;
    setInquiries((prev) => prev.map((i) => (i.id === updated.id ? updated : i)));
    notifySync('تم حفظ رد الإدارة وتحديث حالة الطلب');
  }

  async function handleDeleteInquiry(id: string): Promise<void> {
    const res = await fetch(`/api/inquiries/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      credentials: 'same-origin',
      headers: {
        'X-Requested-With': 'XMLHttpRequest',
        ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
      },
    });
    if (!res.ok) {
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      throw new Error(data.error || 'تعذر حذف الشكوى أو الاستفسار.');
    }
    setInquiries((prev) => prev.filter((i) => i.id !== id));
    notifySync('تم حذف الشكوى أو الاستفسار');
  }

  async function handleOpenSettings() {
    setSettingsToken(null);
    setShowSettings(false);
    try {
      const res = await fetch('/api/settings-auth/status', {
        cache: 'no-store',
        credentials: 'same-origin',
        headers: authToken ? { Authorization: `Bearer ${authToken}` } : {},
      });
      if (res.status === 401) {
        setIsAppAuthenticated(false);
        setAuthToken(null);
        return;
      }
      if (res.ok) {
        const data = (await res.json()) as { configured?: boolean; managedByEnv?: boolean };
        setSettingsConfigured(Boolean(data.configured));
        setSettingsManagedByEnv(Boolean(data.managedByEnv));
      }
    } catch {
      // Allow opening modal with last known configuration state
    }
    setShowSettingsLockModal(true);
  }

  async function handleLockApp() {
    try {
      await fetch('/api/auth/logout', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'X-Requested-With': 'XMLHttpRequest' },
      });
    } catch {
      // Clear local state regardless of transient network error
    } finally {
      setIsAppAuthenticated(false);
      setAuthToken(null);
      setCurrentActor(null);
      bookingsSnapshotReadyRef.current = false;
      knownBookingIdsRef.current.clear();
      inquiriesSnapshotReadyRef.current = false;
      knownInquiryIdsRef.current.clear();
      setBookings([]);
      setInquiries([]);
      setInventoryItems([]);
      setTreasuryEntries([]);
      setRolePermissions(DEFAULT_ROLE_PERMISSIONS);
      setTicketBooking(null);
      setSelectedRoomId(null);
      setReportRoomId(null);
      setShowSettings(false);
      setShowSettingsLockModal(false);
      setSettingsToken(null);
    }
  }

  async function handleSaveRolePermissions(nextRolePermissions: RolePermissionsMap) {
    const res = await fetch('/api/permissions', {
      method: 'PUT',
      credentials: 'same-origin',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
        ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
        ...(settingsToken ? { 'X-Settings-Token': settingsToken } : {}),
      },
      body: JSON.stringify({ rolePermissions: nextRolePermissions }),
    });
    const data = (await res.json()) as {
      rolePermissions?: RolePermissionsMap;
      error?: string;
    };
    if (res.status === 401) {
      setIsAppAuthenticated(false);
      setAuthToken(null);
      setShowSettings(false);
      setSettingsToken(null);
      throw new Error(data.error || 'انتهت الجلسة. يرجى إدخال الرقم السري مجدداً.');
    }
    if (res.status === 403) {
      if (data.error?.includes('الإعدادات')) {
        setShowSettings(false);
        setSettingsToken(null);
        setShowSettingsLockModal(true);
      }
      throw new Error(data.error || 'تعديل صلاحيات المستخدمين غير متاح لهذا الحساب.');
    }
    if (!res.ok || !data.rolePermissions) {
      throw new Error(data.error || 'تعذر حفظ صلاحيات المستخدمين.');
    }
    setRolePermissions(sanitizeRolePermissionsMap(data.rolePermissions));
    broadcastUpdate();
    notifySync('تم حفظ صلاحيات المستخدمين وتطبيقها فوراً على كل الأجهزة');
    markDataUpdated('تم تحديث صلاحيات المستخدمين في المركز');
  }

  async function handleCreateInventoryItem(
    payload: CreateInventoryItemPayload
  ): Promise<InventoryItem> {
    const res = await fetch('/api/inventory', {
      method: 'POST',
      credentials: 'same-origin',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
        ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
      },
      body: JSON.stringify(payload),
    });
    const data = (await res.json()) as { item?: InventoryItem; error?: string };
    if (res.status === 401) {
      setIsAppAuthenticated(false);
      setAuthToken(null);
      throw new Error(data.error || 'انتهت الجلسة. يرجى إدخال الرقم السري مجدداً.');
    }
    if (!res.ok || !data.item) {
      throw new Error(data.error || 'تعذر إضافة الصنف إلى المخزون.');
    }
    const created = data.item;
    setInventoryItems((prev) =>
      prev.some((item) => item.id === created.id) ? prev : [created, ...prev]
    );
    broadcastUpdate();
    notifySync(`تمت إضافة "${created.name}" إلى المخزون الطبي`);
    return created;
  }

  async function handleUpdateInventoryItem(
    id: string,
    payload: Partial<CreateInventoryItemPayload> & { lastMovementNote?: string }
  ): Promise<InventoryItem> {
    const res = await fetch(`/api/inventory/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      credentials: 'same-origin',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
        ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
      },
      body: JSON.stringify(payload),
    });
    const data = (await res.json()) as { item?: InventoryItem; error?: string };
    if (res.status === 401) {
      setIsAppAuthenticated(false);
      setAuthToken(null);
      throw new Error(data.error || 'انتهت الجلسة. يرجى إدخال الرقم السري مجدداً.');
    }
    if (!res.ok || !data.item) {
      throw new Error(data.error || 'تعذر تحديث بيانات الصنف.');
    }
    const updated = data.item;
    setInventoryItems((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
    broadcastUpdate();
    notifySync(`تم تحديث بيانات "${updated.name}" في المخزون`);
    return updated;
  }

  async function handleAdjustInventoryStock(
    id: string,
    delta: number,
    note?: string
  ): Promise<InventoryItem> {
    const res = await fetch(`/api/inventory/${encodeURIComponent(id)}/adjust`, {
      method: 'POST',
      credentials: 'same-origin',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
        ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
      },
      body: JSON.stringify({ delta, note }),
    });
    const data = (await res.json()) as { item?: InventoryItem; error?: string };
    if (res.status === 401) {
      setIsAppAuthenticated(false);
      setAuthToken(null);
      throw new Error(data.error || 'انتهت الجلسة. يرجى إدخال الرقم السري مجدداً.');
    }
    if (!res.ok || !data.item) {
      throw new Error(data.error || 'تعذر تسجيل حركة المخزون.');
    }
    const updated = data.item;
    setInventoryItems((prev) => prev.map((item) => (item.id === updated.id ? updated : item)));
    broadcastUpdate();
    notifySync(
      `${delta >= 0 ? 'وارد' : 'صرف'} مخزون: ${updated.name} (الرصيد: ${updated.quantity} ${updated.unit})`
    );
    return updated;
  }

  async function handleDeleteInventoryItem(id: string): Promise<void> {
    const res = await fetch(`/api/inventory/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      credentials: 'same-origin',
      headers: {
        'X-Requested-With': 'XMLHttpRequest',
        ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
      },
    });
    if (res.status === 401) {
      setIsAppAuthenticated(false);
      setAuthToken(null);
      throw new Error('انتهت الجلسة. يرجى إدخال الرقم السري مجدداً.');
    }
    if (!res.ok) {
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      throw new Error(data.error || 'تعذر حذف الصنف من المخزون.');
    }
    setInventoryItems((prev) => prev.filter((item) => item.id !== id));
    broadcastUpdate();
    notifySync('تم حذف الصنف من المخزون الطبي');
  }

  async function handleCreateTreasuryEntry(
    payload: CreateTreasuryEntryPayload
  ): Promise<TreasuryEntry> {
    const res = await fetch('/api/treasury', {
      method: 'POST',
      credentials: 'same-origin',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
        ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
      },
      body: JSON.stringify(payload),
    });
    const data = (await res.json()) as { entry?: TreasuryEntry; error?: string };
    if (res.status === 401) {
      setIsAppAuthenticated(false);
      setAuthToken(null);
      throw new Error(data.error || 'انتهت الجلسة. يرجى إدخال الرقم السري مجدداً.');
    }
    if (!res.ok || !data.entry) {
      throw new Error(data.error || 'تعذر تسجيل الحركة المالية في الخزنة.');
    }
    const created = data.entry;
    setTreasuryEntries((prev) =>
      prev.some((entry) => entry.id === created.id) ? prev : [created, ...prev]
    );
    broadcastUpdate();
    notifySync(
      created.type === 'expense'
        ? `تم تسجيل مصروف بقيمة ${created.amount} ج.م`
        : `تم تسجيل توريد للخزنة بقيمة ${created.amount} ج.م`
    );
    return created;
  }

  async function handleDeleteTreasuryEntry(id: string): Promise<void> {
    const res = await fetch(`/api/treasury/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      credentials: 'same-origin',
      headers: {
        'X-Requested-With': 'XMLHttpRequest',
        ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
      },
    });
    if (res.status === 401) {
      setIsAppAuthenticated(false);
      setAuthToken(null);
      throw new Error('انتهت الجلسة. يرجى إدخال الرقم السري مجدداً.');
    }
    if (!res.ok) {
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      throw new Error(data.error || 'تعذر حذف القيد المالي.');
    }
    setTreasuryEntries((prev) => prev.filter((entry) => entry.id !== id));
    broadcastUpdate();
    notifySync('تم حذف القيد من سجل الخزنة');
  }

  async function handleSaveConfig(
    nextClinics: Clinic[],
    nextSettings: AppSettings,
    nextRooms?: Room[]
  ) {
    const res = await fetch('/api/config', {
      method: 'PUT',
      credentials: 'same-origin',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
        ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
        ...(settingsToken ? { 'X-Settings-Token': settingsToken } : {}),
      },
      body: JSON.stringify({
        clinics: nextClinics,
        settings: nextSettings,
        ...(Array.isArray(nextRooms) ? { rooms: nextRooms } : {}),
      }),
    });
    const data = (await res.json()) as {
      clinics?: Clinic[];
      settings?: AppSettings;
      rooms?: Room[];
      error?: string;
    };
    if (res.status === 401) {
      setIsAppAuthenticated(false);
      setAuthToken(null);
      setShowSettings(false);
      setSettingsToken(null);
      throw new Error(data.error || 'انتهت الجلسة. يرجى إدخال الرقم السري مجدداً.');
    }
    if (res.status === 403) {
      setShowSettings(false);
      setSettingsToken(null);
      setShowSettingsLockModal(true);
      throw new Error(data.error || 'انتهت صلاحية قفل الإعدادات. يرجى إدخال كلمة سر الإعدادات مجدداً.');
    }
    if (!res.ok || !data.clinics || !data.settings) {
      throw new Error(data.error || 'تعذر حفظ الإعدادات.');
    }
    applyConfigData({ clinics: data.clinics, settings: data.settings, rooms: data.rooms });
    broadcastUpdate();
    notifySync('تم حفظ البنود الجديدة سحابياً وتحديث التطبيق تلقائياً');
    markDataUpdated('تم تحديث إعدادات وبنود المركز والعيادات');
  }

  async function handleToggleUpdateAlert(
    enabled: boolean,
    message?: string,
    autoOnData?: boolean
  ) {
    const res = await fetch('/api/update-alert', {
      method: 'PUT',
      credentials: 'same-origin',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
        ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
        ...(settingsToken ? { 'X-Settings-Token': settingsToken } : {}),
      },
      body: JSON.stringify({
        enabled,
        ...(typeof message === 'string' ? { message } : {}),
        ...(typeof autoOnData === 'boolean' ? { autoOnData } : {}),
      }),
    });
    const data = (await res.json()) as {
      clinics?: Clinic[];
      settings?: AppSettings;
      error?: string;
    };
    if (res.status === 401) {
      setIsAppAuthenticated(false);
      setAuthToken(null);
      setShowSettings(false);
      setSettingsToken(null);
      throw new Error(data.error || 'انتهت الجلسة. يرجى إدخال الرقم السري مجدداً.');
    }
    if (res.status === 403) {
      setShowSettings(false);
      setSettingsToken(null);
      setShowSettingsLockModal(true);
      throw new Error(data.error || 'انتهت صلاحية قفل الإعدادات. يرجى إدخال كلمة سر الإعدادات مجدداً.');
    }
    if (!res.ok || !data.settings) {
      throw new Error(data.error || 'تعذر تحديث حالة رسالة تنبيه التحديث.');
    }
    applyConfigData({ clinics: data.clinics, settings: data.settings });
    broadcastUpdate();
    if (!enabled) {
      setRecentDataUpdate(null);
    }
    notifySync(
      enabled
        ? 'تم إظهار رسالة تنبيه التحديث للموظفين في الصفحة الرئيسية'
        : 'تم إخفاء رسالة تنبيه التحديث بعد انتهاء التحديث'
    );
  }

  async function handleToggleRoomState(
    roomId: string,
    patch: { isLocked?: boolean; isBooked?: boolean }
  ) {
    const res = await fetch(`/api/rooms/${encodeURIComponent(roomId)}`, {
      method: 'PATCH',
      credentials: 'same-origin',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
        ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
        ...(settingsToken ? { 'X-Settings-Token': settingsToken } : {}),
      },
      body: JSON.stringify(patch),
    });
    const data = (await res.json()) as {
      room?: Room;
      clinics?: Clinic[];
      settings?: AppSettings;
      rooms?: Room[];
      error?: string;
    };
    if (res.status === 401) {
      setIsAppAuthenticated(false);
      setAuthToken(null);
      setShowSettings(false);
      setSettingsToken(null);
      throw new Error(data.error || 'انتهت الجلسة. يرجى إدخال الرقم السري مجدداً.');
    }
    if (res.status === 403) {
      setShowSettings(false);
      setSettingsToken(null);
      setShowSettingsLockModal(true);
      throw new Error(data.error || 'يرجى إدخال كلمة سر الإعدادات أولاً.');
    }
    if (!res.ok || !data.rooms) {
      throw new Error(data.error || 'تعذر تحديث حالة الغرفة.');
    }
    applyConfigData({ clinics: data.clinics, settings: data.settings, rooms: data.rooms });
    broadcastUpdate();
    const roomMsg = `تم تحديث حالة الغرفة ${data.room?.roomNumber ?? ''} بنجاح`;
    notifySync(roomMsg);
    markDataUpdated(roomMsg);
  }

  async function handleResetRoomsDefaults(): Promise<Room[]> {
    const res = await fetch('/api/rooms/reset', {
      method: 'POST',
      credentials: 'same-origin',
      headers: {
        'X-Requested-With': 'XMLHttpRequest',
        ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
        ...(settingsToken ? { 'X-Settings-Token': settingsToken } : {}),
      },
    });
    const data = (await res.json()) as {
      clinics?: Clinic[];
      settings?: AppSettings;
      rooms?: Room[];
      error?: string;
    };
    if (res.status === 401) {
      setIsAppAuthenticated(false);
      setAuthToken(null);
      setShowSettings(false);
      setSettingsToken(null);
      throw new Error(data.error || 'انتهت الجلسة. يرجى إدخال الرقم السري مجدداً.');
    }
    if (res.status === 403) {
      setShowSettings(false);
      setSettingsToken(null);
      setShowSettingsLockModal(true);
      throw new Error(data.error || 'يرجى إدخال كلمة سر الإعدادات أولاً.');
    }
    if (!res.ok || !data.rooms) {
      throw new Error(data.error || 'تعذر استعادة الغرف الافتراضية.');
    }
    applyConfigData({ clinics: data.clinics, settings: data.settings, rooms: data.rooms });
    broadcastUpdate();
    notifySync('تمت استعادة الغرف الافتراضية (100 - 140) بنجاح');
    return data.rooms;
  }

  async function handleSaveRoomPatient(
    roomId: string,
    payload: {
      patientName: string;
      patientAge: number;
      diagnosis: string;
      address: string;
      patientPhone: string;
      nationalId: string;
      treatingDoctor?: string;
      profession?: string;
      doctorPhone?: string;
    }
  ) {
    const res = await fetch(`/api/rooms/${encodeURIComponent(roomId)}/patient`, {
      method: 'PATCH',
      credentials: 'same-origin',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
        ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
      },
      body: JSON.stringify(payload),
    });
    const data = (await res.json()) as {
      room?: Room;
      clinics?: Clinic[];
      settings?: AppSettings;
      rooms?: Room[];
      error?: string;
    };
    if (res.status === 401) {
      setIsAppAuthenticated(false);
      setAuthToken(null);
      setSelectedRoomId(null);
      setReportRoomId(null);
      setShowSettings(false);
      setSettingsToken(null);
      throw new Error(data.error || 'انتهت الجلسة. يرجى إدخال الرقم السري مجدداً.');
    }
    if (!res.ok || !data.rooms) {
      throw new Error(data.error || 'تعذر حفظ بيانات المريض بالغرفة.');
    }
    applyConfigData({ clinics: data.clinics, settings: data.settings, rooms: data.rooms });
    broadcastUpdate();
    notifySync(`تم تسجيل بيانات المريض في غرفة رقم ${data.room?.roomNumber ?? ''} — بانتظار تأكيد الدفع من الحسابات`);
    markDataUpdated(`تم تحديث حجز الغرفة رقم ${data.room?.roomNumber ?? ''}`);
  }

  async function handleCollectRoomPayment(
    roomId: string,
    payload: {
      collectedAmount?: number;
      discountAmount?: number;
      paymentMethod: TreasuryPaymentMethod;
      notes?: string;
    }
  ): Promise<{ room?: Room; treasuryEntry?: TreasuryEntry }> {
    const res = await fetch(`/api/rooms/${encodeURIComponent(roomId)}/collect`, {
      method: 'POST',
      credentials: 'same-origin',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
        ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
      },
      body: JSON.stringify(payload),
    });
    const parsed = await parseJsonResponseSafe<{
      room?: Room;
      clinics?: Clinic[];
      settings?: AppSettings;
      rooms?: Room[];
      treasuryEntry?: TreasuryEntry | null;
      error?: string;
    }>(res, 'تعذر تأكيد دفع الغرفة وترحيله للخزنة.');
    if (res.status === 401) {
      setIsAppAuthenticated(false);
      setAuthToken(null);
      throw new Error('انتهت الجلسة. يرجى إدخال الرقم السري مجدداً.');
    }
    if (!parsed.ok || !parsed.data?.rooms) {
      throw new Error(parsed.errorMessage || 'تعذر تأكيد دفع الغرفة وترحيله للخزنة.');
    }
    applyConfigData({
      clinics: parsed.data.clinics,
      settings: parsed.data.settings,
      rooms: parsed.data.rooms,
    });
    if (parsed.data.treasuryEntry) {
      const createdEntry = parsed.data.treasuryEntry;
      setTreasuryEntries((prev) =>
        prev.some((entry) => entry.id === createdEntry.id) ? prev : [createdEntry, ...prev]
      );
    }
    broadcastUpdate();
    notifySync(
      `تم تحديث الدفع والخصم من الحسابات لغرفة ${parsed.data.room?.roomNumber ?? ''}`
    );
    return {
      room: parsed.data.room,
      ...(parsed.data.treasuryEntry ? { treasuryEntry: parsed.data.treasuryEntry } : {}),
    };
  }

  async function handleCreateWorkspaceRecord(
    payload: CreateWorkspaceRecordPayload
  ): Promise<WorkspaceRecord> {
    const res = await fetch('/api/workspace-records', {
      method: 'POST',
      credentials: 'same-origin',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
        ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
      },
      body: JSON.stringify(payload),
    });
    const parsed = await parseJsonResponseSafe<{
      record?: WorkspaceRecord;
      error?: string;
    }>(res, 'تعذر إضافة السجل الجديد.');
    if (res.status === 401) {
      setIsAppAuthenticated(false);
      setAuthToken(null);
      throw new Error('انتهت الجلسة. يرجى إدخال الرقم السري مجدداً.');
    }
    if (!parsed.ok || !parsed.data?.record) {
      throw new Error(parsed.errorMessage || 'تعذر إضافة السجل الجديد.');
    }
    const created = parsed.data.record;
    setWorkspaceRecords((prev) =>
      prev.some((r) => r.id === created.id) ? prev : [created, ...prev]
    );
    broadcastUpdate();
    return created;
  }

  async function handleUpdateWorkspaceRecord(
    id: string,
    payload: UpdateWorkspaceRecordPayload
  ): Promise<WorkspaceRecord> {
    const res = await fetch(`/api/workspace-records/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      credentials: 'same-origin',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
        ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
      },
      body: JSON.stringify(payload),
    });
    const parsed = await parseJsonResponseSafe<{
      record?: WorkspaceRecord;
      error?: string;
    }>(res, 'تعذر تحديث السجل.');
    if (res.status === 401) {
      setIsAppAuthenticated(false);
      setAuthToken(null);
      throw new Error('انتهت الجلسة. يرجى إدخال الرقم السري مجدداً.');
    }
    if (!parsed.ok || !parsed.data?.record) {
      throw new Error(parsed.errorMessage || 'تعذر تحديث السجل.');
    }
    const updated = parsed.data.record;
    setWorkspaceRecords((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
    broadcastUpdate();
    return updated;
  }

  async function handleDeliverLabOrder(
    id: string
  ): Promise<{ record: WorkspaceRecord }> {
    const res = await fetch(`/api/workspace-records/${encodeURIComponent(id)}/deliver`, {
      method: 'POST',
      credentials: 'same-origin',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
        ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
      },
      body: JSON.stringify({}),
    });
    const parsed = await parseJsonResponseSafe<{
      record?: WorkspaceRecord;
      error?: string;
    }>(res, 'تعذر تسليم نتيجة التحليل.');
    if (res.status === 401) {
      setIsAppAuthenticated(false);
      setAuthToken(null);
      throw new Error('انتهت الجلسة. يرجى إدخال الرقم السري مجدداً.');
    }
    if (!parsed.ok || !parsed.data?.record) {
      throw new Error(parsed.errorMessage || 'تعذر تسليم نتيجة التحليل.');
    }
    const updatedRecord = parsed.data.record;
    setWorkspaceRecords((prev) => prev.map((r) => (r.id === updatedRecord.id ? updatedRecord : r)));
    notifySync('تم تسليم نتيجة التحليل بنجاح');
    broadcastUpdate();
    return { record: updatedRecord };
  }

  async function handleDeleteWorkspaceRecord(id: string): Promise<void> {
    const res = await fetch(`/api/workspace-records/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      credentials: 'same-origin',
      headers: {
        'X-Requested-With': 'XMLHttpRequest',
        ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
      },
    });
    if (res.status === 401) {
      setIsAppAuthenticated(false);
      setAuthToken(null);
      throw new Error('انتهت الجلسة. يرجى إدخال الرقم السري مجدداً.');
    }
    if (!res.ok) {
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      throw new Error(data.error || 'تعذر حذف السجل.');
    }
    setWorkspaceRecords((prev) => prev.filter((r) => r.id !== id));
    broadcastUpdate();
  }

  async function handleCollectWorkspaceDue(
    id: string,
    payload: {
      collectedAmount?: number;
      discountAmount?: number;
      paymentMethod: TreasuryPaymentMethod;
      notes?: string;
    }
  ): Promise<{ record: WorkspaceRecord; treasuryEntry?: TreasuryEntry }> {
    const res = await fetch(`/api/workspace-records/${encodeURIComponent(id)}/collect`, {
      method: 'POST',
      credentials: 'same-origin',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
        ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
      },
      body: JSON.stringify(payload),
    });
    const parsed = await parseJsonResponseSafe<{
      record?: WorkspaceRecord;
      treasuryEntry?: TreasuryEntry | null;
      error?: string;
    }>(res, 'تعذر تحصيل المبلغ وترحيله للخزنة.');
    if (res.status === 401) {
      setIsAppAuthenticated(false);
      setAuthToken(null);
      throw new Error('انتهت الجلسة. يرجى إدخال الرقم السري مجدداً.');
    }
    if (!parsed.ok || !parsed.data?.record) {
      throw new Error(parsed.errorMessage || 'تعذر تحصيل المبلغ وترحيله للخزنة.');
    }
    const updatedRecord = parsed.data.record;
    setWorkspaceRecords((prev) => prev.map((r) => (r.id === updatedRecord.id ? updatedRecord : r)));
    if (parsed.data.treasuryEntry) {
      const createdEntry = parsed.data.treasuryEntry;
      setTreasuryEntries((prev) =>
        prev.some((entry) => entry.id === createdEntry.id) ? prev : [createdEntry, ...prev]
      );
    }
    broadcastUpdate();
    notifySync('تم تحديث التحصيل والخصم للمعمل وترحيل حركة الخزنة');
    return {
      record: updatedRecord,
      ...(parsed.data.treasuryEntry ? { treasuryEntry: parsed.data.treasuryEntry } : {}),
    };
  }

  async function handleClearRoomPatient(roomId: string) {
    const res = await fetch(`/api/rooms/${encodeURIComponent(roomId)}/patient`, {
      method: 'DELETE',
      credentials: 'same-origin',
      headers: {
        'X-Requested-With': 'XMLHttpRequest',
        ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
      },
    });
    const data = (await res.json()) as {
      room?: Room;
      clinics?: Clinic[];
      settings?: AppSettings;
      rooms?: Room[];
      error?: string;
    };
    if (res.status === 401) {
      setIsAppAuthenticated(false);
      setAuthToken(null);
      setSelectedRoomId(null);
      setReportRoomId(null);
      setShowSettings(false);
      setSettingsToken(null);
      throw new Error(data.error || 'انتهت الجلسة. يرجى إدخال الرقم السري مجدداً.');
    }
    if (!res.ok || !data.rooms) {
      throw new Error(data.error || 'تعذر إخلاء بيانات الغرفة.');
    }
    applyConfigData({ clinics: data.clinics, settings: data.settings, rooms: data.rooms });
    broadcastUpdate();
    const clearMsg = `تم إخلاء غرفة رقم ${data.room?.roomNumber ?? ''} بنجاح`;
    notifySync(clearMsg);
    markDataUpdated(clearMsg);
  }

  async function handleSaveNotices(nextNotices: BookingNotice[]) {
    const res = await fetch('/api/notices', {
      method: 'PUT',
      credentials: 'same-origin',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
        ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
      },
      body: JSON.stringify({ bookingNotices: nextNotices }),
    });
    const data = (await res.json()) as { clinics?: Clinic[]; settings?: AppSettings; error?: string };
    if (res.status === 401) {
      setIsAppAuthenticated(false);
      setAuthToken(null);
      setShowNoticesModal(false);
      throw new Error(data.error || 'انتهت الجلسة. يرجى إدخال الرقم السري مجدداً.');
    }
    if (!res.ok || !data.settings) {
      throw new Error(data.error || 'تعذر حفظ رسائل التنويه.');
    }
    applyConfigData({ clinics: data.clinics, settings: data.settings });
    broadcastUpdate();
    notifySync('تم تحديث رسائل التنويه على صفحة الحجز فوراً');
    markDataUpdated('تم تحديث رسائل التنويه على صفحة الحجز');
  }

  async function handleToggleBookingLock(explicitLocked?: boolean) {
    const nextLocked =
      typeof explicitLocked === 'boolean' ? explicitLocked : !settings.bookingPageLocked;
    setTogglingBookingLock(true);
    try {
      const res = await fetch('/api/booking-lock', {
        method: 'PUT',
        credentials: 'same-origin',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
          ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
        },
        body: JSON.stringify({ locked: nextLocked }),
      });
      const data = (await res.json()) as {
        clinics?: Clinic[];
        settings?: AppSettings;
        error?: string;
      };
      if (res.status === 401) {
        setIsAppAuthenticated(false);
        setAuthToken(null);
        return;
      }
      if (!res.ok || !data.settings) {
        notifySync(data.error || 'تعذر تغيير حالة قفل صفحة الحجز.');
        return;
      }
      applyConfigData({ clinics: data.clinics, settings: data.settings });
      broadcastUpdate();
      const lockMsg = nextLocked
        ? 'تم قفل صفحة الحجز مؤقتاً لأعمال الصيانة والتحديث'
        : 'تم فتح صفحة الحجز واستئناف استقبال الحجوزات';
      notifySync(lockMsg);
      markDataUpdated(lockMsg);
    } finally {
      setTogglingBookingLock(false);
    }
  }

  async function handleToggleClinicLock(clinicId: string, isClosed: boolean) {
    const res = await fetch(`/api/clinics/${encodeURIComponent(clinicId)}/lock`, {
      method: 'PATCH',
      credentials: 'same-origin',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
        ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
        ...(settingsToken ? { 'X-Settings-Token': settingsToken } : {}),
      },
      body: JSON.stringify({ isClosed }),
    });
    const data = (await res.json()) as {
      clinic?: Clinic;
      clinics?: Clinic[];
      settings?: AppSettings;
      error?: string;
    };
    if (res.status === 401) {
      setIsAppAuthenticated(false);
      setAuthToken(null);
      setShowSettings(false);
      setSettingsToken(null);
      throw new Error(data.error || 'انتهت الجلسة. يرجى إدخال الرقم السري مجدداً.');
    }
    if (res.status === 403) {
      setShowSettings(false);
      setSettingsToken(null);
      setShowSettingsLockModal(true);
      throw new Error(data.error || 'يرجى إدخال كلمة سر الإعدادات أولاً.');
    }
    if (!res.ok || !data.clinics || !data.settings) {
      throw new Error(data.error || 'تعذر حفظ حالة قفل العيادة.');
    }
    applyConfigData({ clinics: data.clinics, settings: data.settings });
    broadcastUpdate();
    const clinicLockMsg = `تم حفظ حالة ${data.clinic?.name ?? 'العيادة'}: ${isClosed ? 'مغلقة' : 'مفتوحة للحجز'}`;
    notifySync(clinicLockMsg);
    markDataUpdated(clinicLockMsg);
  }

  async function handleResetDefaults() {
    const res = await fetch('/api/config/reset', {
      method: 'POST',
      credentials: 'same-origin',
      headers: {
        'X-Requested-With': 'XMLHttpRequest',
        ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
        ...(settingsToken ? { 'X-Settings-Token': settingsToken } : {}),
      },
    });
    if (res.status === 401) {
      setIsAppAuthenticated(false);
      setAuthToken(null);
      setShowSettings(false);
      setSettingsToken(null);
      throw new Error('انتهت الجلسة. يرجى إدخال الرقم السري مجدداً.');
    }
    if (res.status === 403) {
      setShowSettings(false);
      setSettingsToken(null);
      setShowSettingsLockModal(true);
      throw new Error('يرجى إدخال كلمة سر الإعدادات أولاً.');
    }
    if (!res.ok) {
      throw new Error('تعذر استعادة الإعدادات الافتراضية.');
    }
    const data = (await res.json()) as { clinics?: Clinic[]; settings?: AppSettings };
    applyConfigData(data);
    broadcastUpdate();
    notifySync('تمت استعادة الإعدادات الافتراضية وتحديث التطبيق');
  }

  async function handleClearAllBookings() {
    const res = await fetch('/api/bookings', {
      method: 'DELETE',
      credentials: 'same-origin',
      headers: {
        'X-Requested-With': 'XMLHttpRequest',
        ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
        ...(settingsToken ? { 'X-Settings-Token': settingsToken } : {}),
      },
    });
    if (res.status === 401) {
      setIsAppAuthenticated(false);
      setAuthToken(null);
      setShowSettings(false);
      setSettingsToken(null);
      throw new Error('انتهت الجلسة. يرجى إدخال الرقم السري مجدداً.');
    }
    if (res.status === 403) {
      setShowSettings(false);
      setSettingsToken(null);
      setShowSettingsLockModal(true);
      throw new Error('يرجى إدخال كلمة سر الإعدادات أولاً.');
    }
    if (!res.ok) {
      throw new Error('تعذر مسح سجل الحجوزات.');
    }
    setTicketBooking(null);
    setBookings([]);
    broadcastUpdate();
    notifySync('تم مسح سجل الحجوزات والبدء من جديد');
  }

  async function handleChangePasscode(currentPasscode: string, newPasscode: string) {
    const res = await fetch('/api/auth/change-passcode', {
      method: 'POST',
      credentials: 'same-origin',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
        ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
        ...(settingsToken ? { 'X-Settings-Token': settingsToken } : {}),
      },
      body: JSON.stringify({ currentPasscode, newPasscode }),
    });
    const data = (await res.json()) as { token?: string; error?: string };
    if (!res.ok) {
      throw new Error(data.error || 'تعذر تحديث الرقم السري.');
    }
    if (data.token) {
      setAuthToken(data.token);
    }
    notifySync('تم تحديث الرقم السري بنجاح');
  }

  async function handleChangeSettingsPasscode(currentPasscode: string, newPasscode: string) {
    const res = await fetch('/api/settings-auth/change', {
      method: 'POST',
      credentials: 'same-origin',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
        ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
        ...(settingsToken ? { 'X-Settings-Token': settingsToken } : {}),
      },
      body: JSON.stringify({ currentPasscode, newPasscode }),
    });
    const data = (await res.json()) as { settingsToken?: string; error?: string };
    if (!res.ok) {
      throw new Error(data.error || 'تعذر تحديث كلمة سر الإعدادات.');
    }
    if (data.settingsToken) {
      setSettingsToken(data.settingsToken);
    }
    notifySync('تم تحديث كلمة سر أيقونة الإعدادات بنجاح');
  }

  async function handleBroadcastRefresh(message?: string) {
    const res = await fetch('/api/system/broadcast-refresh', {
      method: 'POST',
      credentials: 'same-origin',
      headers: {
        'Content-Type': 'application/json',
        'X-Requested-With': 'XMLHttpRequest',
        ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
        ...(settingsToken ? { 'X-Settings-Token': settingsToken } : {}),
      },
      body: JSON.stringify(message ? { message } : {}),
    });
    const data = (await res.json()) as { error?: string; code?: string };
    if (!res.ok) {
      if (res.status === 401) {
        setShowSettings(false);
        setSettingsToken(null);
        setIsAppAuthenticated(false);
        setAuthToken(null);
        setCurrentActor(null);
      } else if (res.status === 403 && data.code === 'SETTINGS_AUTH_REQUIRED') {
        setShowSettings(false);
        setSettingsToken(null);
        setShowSettingsLockModal(true);
      }
      throw new Error(data.error || 'تعذر إرسال إشعار التحديث للأجهزة.');
    }
    notifySync('تم إرسال إشعار التحديث لجميع أجهزة العيادة');
  }

  const openInquiriesCount = inquiries.filter((i) => i.status === 'open').length;
  const pendingLabOrdersCount = workspaceRecords.filter(
    (r) => r.kind === 'lab_order' && (r.status === 'pending' || !r.status)
  ).length;
  const catalogMedications = workspaceRecords.filter((r) => r.kind === 'medication');
  const workspaceModulePages: readonly WorkspaceModuleMode[] = [
    'patients',
    'doctors',
    'employees',
    'medications',
    'lab-orders',
  ];
  const isWorkspaceModulePage = (
    page: DashboardPageId
  ): page is WorkspaceModuleMode =>
    workspaceModulePages.includes(page as WorkspaceModuleMode);
  const selectedRoom = selectedRoomId ? rooms.find((r) => r.id === selectedRoomId) ?? null : null;
  const reportRoom = reportRoomId ? rooms.find((r) => r.id === reportRoomId) ?? null : null;

  return (
    <div className="min-h-screen flex bg-[#0F3A34] text-slate-900">
      <DashboardSidebar
        centerName={settings.centerName}
        logoUrl={settings.logoUrl}
        currentActor={currentActor}
        rolePermissions={rolePermissions}
        stationRole={activeStationRole}
        stationLocked={Boolean(currentActor?.stationLocked)}
        activePage={activePage}
        openInquiriesCount={openInquiriesCount}
        pendingLabOrdersCount={pendingLabOrdersCount}
        mobileOpen={mobileSidebarOpen}
        onCloseMobile={() => setMobileSidebarOpen(false)}
        onSelectPage={handleSelectPage}
        onOpenSettings={() => void handleOpenSettings()}
        onLockApp={handleLockApp}
      />

      <div className="flex-1 min-w-0 flex flex-col min-h-screen bg-[#F4F7F6]">
        <DashboardTopBar
          centerName={settings.centerName}
          currentActor={currentActor}
          stationRole={activeStationRole}
          stationLocked={Boolean(currentActor?.stationLocked)}
          bookingPageLocked={Boolean(settings.bookingPageLocked)}
          togglingBookingLock={togglingBookingLock}
          canCreateBooking={canCreateBooking}
          activePage={activePage}
          bookings={bookings}
          onSelectPage={handleSelectPage}
          onSelectBookingTicket={(b) => setTicketBooking(b)}
          onToggleMobileMenu={() => setMobileSidebarOpen(true)}
          onToggleBookingLock={() => void handleToggleBookingLock()}
          onOpenNotices={() => setShowNoticesModal(true)}
          onOpenPublicLink={() => setShowPublicPortalLinkModal(true)}
          onJumpToBooking={handleOpenBooking}
        />

        {settings.updateAlertEnabled && activePage !== 'home' && (
          <div
            role="alert"
            aria-live="assertive"
            className="no-print-chrome mx-2 sm:mx-4 lg:ml-5 lg:mr-0 mb-2.5 rounded-xl bg-amber-50 text-amber-950 border border-amber-300 shadow-sm"
          >
            <div className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs sm:text-sm">
              <div className="flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" aria-hidden="true" />
                <span>
                  <strong className="font-bold">تنبيه تحديث البرنامج:</strong>{' '}
                  {settings.updateAlertMessage?.trim() || DEFAULT_UPDATE_ALERT_MESSAGE}
                </span>
              </div>
              <button
                type="button"
                onClick={() => {
                  void syncAllData(true);
                  notifySync('تم تحديث ومزامنة البيانات بنجاح');
                }}
                className="px-3 py-1 text-xs font-bold text-white bg-amber-700 hover:bg-amber-800 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
              >
                تحديث البيانات الآن
              </button>
            </div>
          </div>
        )}

        {appUpdates.updateAvailable && (
          <div
            role="status"
            className="no-print-chrome mx-2 sm:mx-4 lg:ml-5 lg:mr-0 mb-2.5 rounded-xl bg-amber-50 text-amber-950 border border-amber-300 shadow-sm"
          >
            <div className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs sm:text-sm">
              <div className="flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-amber-700 shrink-0" aria-hidden="true" />
                <span>
                  <strong className="font-bold">يتوفر تحديث جديد للبرنامج:</strong> يمكنك تطبيق
                  التحديث الآن للحصول على أحدث المزايا والتحسينات.
                </span>
              </div>
              <button
                type="button"
                onClick={() => void appUpdates.applyUpdateNow()}
                className="px-3.5 py-1.5 text-xs font-bold text-white bg-amber-700 hover:bg-amber-800 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
              >
                تطبيق التحديث الآن
              </button>
            </div>
          </div>
        )}

        {latestCalledPatient &&
          dismissedCallId !== latestCalledPatient.id &&
          activeStationRole !== 'accounting' && (
            <div
              role="alert"
              className="no-print-chrome mx-2 sm:mx-4 lg:ml-5 lg:mr-0 mb-2.5 rounded-xl bg-[#073652] text-white border border-sky-400/30"
            >
              <div className="px-4 py-2 flex items-center justify-between gap-3 text-xs sm:text-sm">
                <div className="flex items-center gap-2.5">
                  <BellRing className="w-4 h-4 text-sky-300 shrink-0" aria-hidden="true" />
                  <span>
                    <strong className="font-bold">نداء مريض من {latestCalledPatient.clinicName}:</strong>{' '}
                    {latestCalledPatient.patientName}
                    {typeof latestCalledPatient.queueNumber === 'number'
                      ? ` (دور #${latestCalledPatient.queueNumber})`
                      : ''}
                    <span className="text-sky-200 font-mono mr-2">
                      [{latestCalledPatient.referenceCode}]
                    </span>
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setDismissedCallId(latestCalledPatient.id)}
                  aria-label="إخفاء التنبيه"
                  className="p-1 text-sky-200 hover:text-white rounded cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

        {syncNotice && (
          <div
            role="status"
            aria-live="polite"
            className="no-print-chrome fixed bottom-5 left-5 z-40 bg-slate-900 text-white px-4 py-3 rounded-xl shadow-lg border border-slate-700 flex items-center gap-2.5 text-xs sm:text-sm font-medium"
          >
            <CheckCircle2 className="w-4 h-4 text-sky-400 shrink-0" aria-hidden="true" />
            <span>{syncNotice}</span>
          </div>
        )}

        {/* Workspace Content Container */}
        <div className="flex-1 bg-[#F4F7F6] overflow-x-hidden flex flex-col">
          <main className="flex-1">
            {activePage === 'doctor-station' ? (
              canOpenDoctorStation ? (
                <DoctorStationView
                  clinics={clinics}
                  bookings={bookings}
                  centerName={settings.centerName}
                  hotline={settings.hotline}
                  logoUrl={settings.logoUrl}
                  catalogMedications={catalogMedications}
                  latestCalledPatient={latestCalledPatient}
                  onCallPatient={handleCallPatient}
                  onUpdateBooking={handleUpdateBooking}
                />
              ) : (
                <StationAccessGate
                  stationTitle="شاشة الطبيب والانتظار"
                  requiredStationLabel="الطبيب"
                  isEditor={isEditorActor}
                  currentStationLabel={
                    currentActor?.role === 'editor'
                      ? `الاستقبال: ${currentActor.name}`
                      : activeStationRole === 'lab'
                      ? 'المعمل'
                      : activeStationRole === 'accounting'
                      ? 'الحسابات'
                      : activeStationRole === 'inventory'
                      ? 'المخزن'
                      : activeStationRole === 'secretary'
                      ? 'السكرتيرة'
                      : 'الإدارة'
                  }
                  onSwitchFromLogin={() => void handleLockApp()}
                  onBackHome={handleOpenHome}
                />
              )
            ) : activePage === 'accounting-station' ? (
              canOpenAccountingStation ? (
                <AccountingStationView
                  clinics={clinics}
                  bookings={bookings}
                  rooms={rooms}
                  centerName={settings.centerName}
                  hotline={settings.hotline}
                  logoUrl={settings.logoUrl}
                  treasuryEntries={treasuryEntries}
                  workspaceRecords={workspaceRecords}
                  canCollectPayments={canViewAccounting}
                  canManageTreasury={canManageTreasury}
                  onUpdateBooking={handleUpdateBooking}
                  onCreateTreasuryEntry={handleCreateTreasuryEntry}
                  onDeleteTreasuryEntry={handleDeleteTreasuryEntry}
                  onCollectWorkspaceDue={handleCollectWorkspaceDue}
                  onCollectRoomPayment={handleCollectRoomPayment}
                />
              ) : (
                <StationAccessGate
                  stationTitle="الحسابات والخزنة"
                  requiredStationLabel="الحسابات"
                  isEditor={isEditorActor}
                  currentStationLabel={
                    currentActor?.role === 'editor'
                      ? `الاستقبال: ${currentActor.name}`
                      : activeStationRole === 'doctor'
                      ? 'الطبيب'
                      : activeStationRole === 'lab'
                      ? 'المعمل'
                      : activeStationRole === 'inventory'
                      ? 'المخزن'
                      : activeStationRole === 'secretary'
                      ? 'السكرتيرة'
                      : 'الإدارة'
                  }
                  onSwitchFromLogin={() => void handleLockApp()}
                  onBackHome={handleOpenHome}
                />
              )
            ) : activePage === 'inventory' ? (
              canOpenInventoryStation ? (
                <InventorySection
                  items={inventoryItems}
                  loading={loadingInventory}
                  canManage={canManageInventory}
                  onCreateItem={handleCreateInventoryItem}
                  onUpdateItem={handleUpdateInventoryItem}
                  onAdjustStock={handleAdjustInventoryStock}
                  onDeleteItem={handleDeleteInventoryItem}
                />
              ) : (
                <StationAccessGate
                  stationTitle="المخزون والمستلزمات"
                  requiredStationLabel="المخزن"
                  isEditor={isEditorActor}
                  currentStationLabel={
                    currentActor?.role === 'editor'
                      ? `الاستقبال: ${currentActor.name}`
                      : activeStationRole === 'doctor'
                      ? 'الطبيب'
                      : activeStationRole === 'lab'
                      ? 'المعمل'
                      : activeStationRole === 'accounting'
                      ? 'الحسابات'
                      : activeStationRole === 'secretary'
                      ? 'السكرتيرة'
                      : 'الإدارة'
                  }
                  onSwitchFromLogin={() => void handleLockApp()}
                  onBackHome={handleOpenHome}
                />
              )
            ) : activePage === 'complaints' && canManageComplaints ? (
              <>
                <div className="bg-white border-b border-slate-200">
                  <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-4 flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h1 className="font-display text-lg sm:text-xl font-bold text-slate-900">
                        الشكاوى والاستفسارات
                      </h1>
                      <p className="text-xs text-slate-500">
                        متابعة الرد على الشكاوى والاستفسارات — تقديم الشكاوى والاستفسارات متاح من صفحة
                        الحجز فقط
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={handleOpenHome}
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-[#0B3B3C] bg-teal-50 hover:bg-teal-100 border border-teal-200 rounded-lg transition-colors cursor-pointer"
                    >
                      <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>العودة إلى الرئيسية</span>
                    </button>
                  </div>
                </div>

                <ComplaintInquirySection
                  mode="track-only"
                  clinics={clinics}
                  hotline={settings.hotline}
                />

                <ComplaintsAdminInbox
                  inquiries={inquiries}
                  onUpdateInquiry={handleUpdateInquiry}
                  onDeleteInquiry={handleDeleteInquiry}
                />
              </>
            ) : activePage === 'booking' && canCreateBooking ? (
                <BookingStudio
                  clinics={clinics}
                  settings={settings}
                  bookings={bookings}
                  selectedClinicId={selectedClinicId}
                  visitType={selectedVisitType}
                  currentActor={currentActor}
                  onChangeClinic={setSelectedClinicId}
                  onChangeVisitType={setSelectedVisitType}
                  onCreateBooking={handleCreateBooking}
                  onUpdateBooking={handleUpdateBooking}
                  onJumpToAppointments={handleOpenAppointments}
                  onToggleBookingLock={(locked) => handleToggleBookingLock(locked)}
                />
              ) : activePage === 'phone-lookup' && canViewAppointments ? (
                <PhoneLookupSection
                  clinics={clinics}
                  centerName={settings.centerName}
                  logoUrl={settings.logoUrl}
                />
            ) : activePage === 'phone-cancel' && canCancelBooking ? (
              <PhoneCancelSection
                onBookingCancelled={() => {
                  void fetchBookings(true);
                  broadcastUpdate();
                  notifySync('تم إلغاء الكشف وتحديث سجل الحجوزات');
                }}
              />
            ) : activePage === 'rooms' && canManageRooms ? (
              <>
                <RoomsSection
                  rooms={rooms}
                  onOpenRoom={(room) => setSelectedRoomId(room.id)}
                  onOpenReport={(room) => setReportRoomId(room.id)}
                />
                <FacilitiesSection />
              </>
            ) : activePage === 'lab-orders' && !canOpenLabStation ? (
              <StationAccessGate
                stationTitle="المعمل وطلبات التحاليل"
                requiredStationLabel="المعمل"
                isEditor={isEditorActor}
                currentStationLabel={
                  currentActor?.role === 'editor'
                    ? `الاستقبال: ${currentActor.name}`
                    : activeStationRole === 'doctor'
                    ? 'الطبيب'
                    : activeStationRole === 'accounting'
                    ? 'الحسابات'
                    : activeStationRole === 'inventory'
                    ? 'المخزن'
                    : activeStationRole === 'secretary'
                    ? 'السكرتيرة'
                    : 'الإدارة'
                }
                onSwitchFromLogin={() => void handleLockApp()}
                onBackHome={handleOpenHome}
              />
            ) : isWorkspaceModulePage(activePage) ? (
              <WorkspaceModulesView
                mode={activePage}
                records={workspaceRecords}
                clinics={clinics}
                bookings={bookings}
                rooms={rooms}
                centerName={settings.centerName}
                hotline={settings.hotline}
                loading={loadingWorkspaceRecords}
                onCreateRecord={handleCreateWorkspaceRecord}
                onUpdateRecord={handleUpdateWorkspaceRecord}
                onDeleteRecord={handleDeleteWorkspaceRecord}
                onCollectDue={handleCollectWorkspaceDue}
                onDeliverLabOrder={handleDeliverLabOrder}
                onJumpToBooking={canCreateBooking ? handleOpenBooking : undefined}
              />
            ) : (activePage === 'appointments' && canViewAppointments) ||
              (activePage === 'reports' && canViewReports) ? (
              <BookingsManager
                clinics={clinics}
                settings={settings}
                bookings={bookings}
                currentActor={currentActor}
                initialViewMode={activePage === 'reports' ? 'reports' : 'list'}
                loading={loadingBookings}
                error={bookingsError}
                onRetry={() => void fetchBookings()}
                onUpdateBooking={handleUpdateBooking}
                onDeleteBooking={handleDeleteBooking}
                onAddNewClick={handleOpenBooking}
                ticketBooking={ticketBooking}
                onOpenTicket={(b) => setTicketBooking(b)}
                onCloseTicket={() => setTicketBooking(null)}
              />
            ) : (
              <DashboardHomeView
                clinics={clinics}
                bookings={bookings}
                rooms={rooms}
                loading={loadingBookings}
                currentActor={currentActor}
                rolePermissions={rolePermissions}
                stationRole={activeStationRole}
                stationLocked={Boolean(currentActor?.stationLocked)}
                latestCalledPatient={latestCalledPatient}
                pendingLabOrdersCount={pendingLabOrdersCount}
                openInquiriesCount={openInquiriesCount}
                updateAlertEnabled={Boolean(settings.updateAlertEnabled)}
                updateAlertMessage={settings.updateAlertMessage}
                updateAlertUpdatedAt={settings.updateAlertUpdatedAt}
                recentDataUpdate={
                  settings.updateAlertAutoOnData !== false &&
                  recentDataUpdate &&
                  recentDataUpdate.id !== dismissedDataUpdateId
                    ? recentDataUpdate
                    : null
                }
                onRefreshDataNow={async () => {
                  await syncAllData(true);
                  notifySync('تم تحديث ومزامنة البيانات بنجاح');
                }}
                onDismissDataUpdate={() => {
                  if (recentDataUpdate) {
                    setDismissedDataUpdateId(recentDataUpdate.id);
                  }
                }}
                onStartBooking={handleOpenBooking}
                onOpenAppointments={handleOpenAppointments}
                onOpenPatients={() => handleSelectPage('patients')}
                onOpenAccounting={() => handleSelectPage('accounting-station')}
                onOpenLabOrders={() => handleSelectPage('lab-orders')}
                onOpenComplaints={handleOpenComplaints}
                onOpenRooms={handleOpenRooms}
                onOpenPublicLink={() => setShowPublicPortalLinkModal(true)}
                onOpenTicket={(b) => setTicketBooking(b)}
                onUpdateBooking={handleUpdateBooking}
                onCallPatient={canOpenDoctorStation ? handleCallPatient : undefined}
              />
            )}
          </main>
        </div>

        {/* Minimal Outer Footer Strip */}
        <footer className="no-print-chrome bg-[#0F3A34] px-4 sm:px-6 py-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-emerald-100/80">
          <div className="flex flex-wrap items-center gap-3">
            <span>{settings.centerName}</span>
            <span aria-hidden="true" className="text-white/25">
              ·
            </span>
            <span className="tabular-nums">هاتف الاستعلامات: {settings.hotline}</span>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            {(canViewAppointments || canCancelBooking || canManageComplaints) && (
              <>
                {canViewAppointments &&
                  activeStationRole !== 'doctor' &&
                  activeStationRole !== 'lab' &&
                  activeStationRole !== 'accounting' &&
                  activeStationRole !== 'inventory' && (
                    <button
                      type="button"
                      onClick={handleJumpToPhoneLookup}
                      className="hover:text-white transition-colors cursor-pointer"
                    >
                      الاستعلام
                    </button>
                  )}
                {canCancelBooking && (
                  <button
                    type="button"
                    onClick={handleJumpToPhoneCancel}
                    className="hover:text-rose-200 transition-colors cursor-pointer"
                  >
                    إلغاء الكشف
                  </button>
                )}
                {canManageComplaints && (
                  <button
                    type="button"
                    onClick={handleOpenComplaints}
                    className="hover:text-white transition-colors cursor-pointer"
                  >
                    الشكاوى والاستفسارات
                  </button>
                )}
                <span aria-hidden="true" className="text-white/25">
                  |
                </span>
              </>
            )}
            <span>مسئول تكنولوجيا المعلومات: م . محمد راشد</span>
            <span dir="ltr" className="font-mono text-[#5EEAD4] tabular-nums">
              01284833995 - 01018883648
            </span>
          </div>
        </footer>
      </div>

      {/* Global Ticket Modal when opened from Dashboard Home */}
      {ticketBooking && activePage !== 'appointments' && activePage !== 'reports' && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="home-ticket-modal-title"
          className="fixed inset-0 z-50 bg-slate-950/55 flex items-center justify-center p-4 overflow-y-auto"
        >
          <div className="bg-white border border-slate-200 rounded-2xl max-w-2xl w-full p-6 space-y-5 my-8 shadow-2xl">
            <div className="flex items-start justify-between gap-4 pb-3 border-b border-slate-200">
              <div>
                <h3
                  id="home-ticket-modal-title"
                  className="font-display text-lg font-bold text-slate-900"
                >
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
                onClick={() => setTicketBooking(null)}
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
            </dl>

            <BookingBarcodeTicket
              booking={ticketBooking}
              centerName={settings.centerName}
              logoUrl={settings.logoUrl}
            />
          </div>
        </div>
      )}

      {showSettingsLockModal && (
        <SettingsPasscodeModal
          centerName={settings.centerName}
          logoUrl={settings.logoUrl}
          configured={settingsConfigured}
          authToken={authToken}
          onUnlocked={(token, envManaged) => {
            setSettingsConfigured(true);
            setSettingsToken(token);
            setSettingsManagedByEnv(envManaged);
            setShowSettingsLockModal(false);
            setShowSettings(true);
          }}
          onSessionExpired={() => {
            setShowSettingsLockModal(false);
            setSettingsToken(null);
            setIsAppAuthenticated(false);
            setAuthToken(null);
            setCurrentActor(null);
          }}
          onClose={() => {
            setShowSettingsLockModal(false);
            setSettingsToken(null);
          }}
        />
      )}

      {showSettings && settingsToken && (
        <SettingsModal
          clinics={clinics}
          settings={settings}
          rooms={rooms}
          bookingsCount={bookings.length}
          bookings={bookings}
          authToken={authToken}
          settingsToken={settingsToken}
          currentActor={currentActor}
          managedByEnv={managedByEnv}
          settingsManagedByEnv={settingsManagedByEnv}
          onSaveConfig={handleSaveConfig}
          onToggleUpdateAlert={handleToggleUpdateAlert}
          onToggleClinicLock={handleToggleClinicLock}
          onToggleRoomState={handleToggleRoomState}
          onResetDefaults={handleResetDefaults}
          onResetRoomsDefaults={handleResetRoomsDefaults}
          onClearAllBookings={handleClearAllBookings}
          onChangePasscode={handleChangePasscode}
          onChangeSettingsPasscode={handleChangeSettingsPasscode}
          onStationPasscodesChanged={setStationConfigured}
          rolePermissions={rolePermissions}
          onSaveRolePermissions={handleSaveRolePermissions}
          connectedStationsCount={connectedStations.length}
          onOpenNetworkModal={() => setShowNetworkModal(true)}
          appUpdates={appUpdates}
          onBroadcastRefresh={handleBroadcastRefresh}
          onSessionExpired={() => {
            setShowSettings(false);
            setSettingsToken(null);
            setIsAppAuthenticated(false);
            setAuthToken(null);
            setCurrentActor(null);
          }}
          onSettingsExpired={() => {
            setShowSettings(false);
            setSettingsToken(null);
            setShowSettingsLockModal(true);
          }}
          onLogout={handleLockApp}
          onClose={() => {
            setShowSettings(false);
            setSettingsToken(null);
          }}
        />
      )}

      {showNoticesModal && (
        <NoticeMessagesModal
          notices={settings.bookingNotices ?? DEFAULT_BOOKING_NOTICES}
          onSaveNotices={handleSaveNotices}
          onClose={() => setShowNoticesModal(false)}
        />
      )}

      {showPublicPortalLinkModal && (
        <ClinicLinkModal onClose={() => setShowPublicPortalLinkModal(false)} />
      )}

      {showNetworkModal && (
        <NetworkStationsModal
          authToken={authToken}
          currentStation={activeStationRole}
          stationLocked={Boolean(currentActor?.stationLocked)}
          connectedStations={connectedStations}
          onSwitchStation={handleSwitchStation}
          onStationsSynced={setConnectedStations}
          onClose={() => setShowNetworkModal(false)}
        />
      )}

      {selectedRoom && (
        <RoomPatientModal
          key={selectedRoom.id}
          room={selectedRoom}
          onSavePatient={handleSaveRoomPatient}
          onClearPatient={handleClearRoomPatient}
          onOpenReport={(room) => setReportRoomId(room.id)}
          onClose={() => setSelectedRoomId(null)}
        />
      )}

      {reportRoom && (
        <RoomReportModal
          room={reportRoom}
          centerName={settings.centerName}
          hotline={settings.hotline}
          onClose={() => setReportRoomId(null)}
        />
      )}

      <OfflineIndicator />
    </div>
  );
}
