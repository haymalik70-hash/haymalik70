import crypto from 'crypto';
import express from 'express';
import fs from 'fs';
import http from 'http';
import os from 'os';
import path from 'path';
import { WebSocketServer, WebSocket } from 'ws';
import { APP_RELEASE_DATE, APP_VERSION, SYSTEM_RELEASES } from './src/data/releases.ts';
import {
  adjustInventoryQuantityInFirestore,
  autoCancelExpiredBookingsInFirestore,
  bootstrapClinicDefaultsIfEmpty,
  cancelBookingByPhoneInFirestore,
  clearAllBookingsInFirestore,
  clearRoomPatientInFirestore,
  collectRoomPaymentInFirestore,
  confirmBookingByPhoneInFirestore,
  createBookingInFirestore,
  createEditorInFirestore,
  createInquiryInFirestore,
  createInventoryItemInFirestore,
  createSystemRequirementInFirestore,
  createTreasuryEntryInFirestore,
  createWorkspaceRecordInFirestore,
  deleteBookingInFirestore,
  deleteEditorInFirestore,
  deleteInquiryInFirestore,
  deleteInventoryItemInFirestore,
  deleteStationAuthFromFirestore,
  deleteSystemRequirementInFirestore,
  deleteTreasuryEntryInFirestore,
  deleteWorkspaceRecordInFirestore,
  fetchAllBookingsFromFirestore,
  fetchAllEditorsFromFirestore,
  fetchAllInquiriesFromFirestore,
  fetchAllInventoryFromFirestore,
  fetchAllSystemRequirementsFromFirestore,
  fetchAllTreasuryEntriesFromFirestore,
  fetchAllWorkspaceRecordsFromFirestore,
  fetchBookingByIdFromFirestore,
  fetchBookingByRefFromFirestore,
  fetchBookingsByPhoneFromFirestore,
  fetchDailyBookedCountFromFirestore,
  fetchDailySlotAvailabilityFromFirestore,
  fetchEditorLoginsFromFirestore,
  fetchWorkspaceRecordByIdFromFirestore,
  lookupInquiryByRefAndPhoneFromFirestore,
  readAdminAuthFromFirestore,
  readConfigFromFirestore,
  readRolePermissionsFromFirestore,
  readSettingsAuthFromFirestore,
  readStationAuthFromFirestore,
  recordEditorLoginInFirestore,
  rescheduleBookingByPhoneInFirestore,
  resetDefaultsInFirestore,
  resetRoomsDefaultsInFirestore,
  saveAdminAuthInFirestore,
  saveBookingNoticesInFirestore,
  saveBookingPageLockInFirestore,
  saveConfigInFirestore,
  saveRolePermissionsInFirestore,
  saveRoomPatientInFirestore,
  saveRoomsInFirestore,
  saveSettingsAuthInFirestore,
  saveStationAuthInFirestore,
  saveUpdateAlertInFirestore,
  toggleClinicLockInFirestore,
  toPublicEditor,
  updateBookingInFirestore,
  updateEditorInFirestore,
  updateInquiryInFirestore,
  updateInventoryItemInFirestore,
  updateRoomInFirestore,
  updateSystemRequirementInFirestore,
  updateWorkspaceRecordInFirestore,
  type BookingAttributionActor,
  type StationAuthDocKey,
  type StoredAdminAuthDoc,
  type StoredEditorDoc,
} from './src/services/clinicFirestore.ts';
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
  CreateInquiryPayload,
  CreateInventoryItemPayload,
  CreateSystemRequirementPayload,
  CreateTreasuryEntryPayload,
  CreateWorkspaceRecordPayload,
  Inquiry,
  InquiryStatus,
  NetworkAddressInfo,
  PublicEditorOption,
  PublicStationConfiguredMap,
  ReceptionVisitStage,
  RolePermissionKey,
  RolePermissionsMap,
  Room,
  StationPasscodeRole,
  StationPasscodeStatusMap,
  StationRole,
  TreasuryPaymentMethod,
  UpdateSystemRequirementPayload,
  UpdateWorkspaceRecordPayload,
  WorkspaceRecordKind,
} from './src/types.ts';
import { getCairoTodayIso, resolveNextQueueNumber } from './src/utils/dates.ts';
import {
  DEFAULT_ROLE_PERMISSIONS,
  hasActorPermission,
  sanitizeRolePermissionsMap,
} from './src/utils/permissions.ts';

function resolveStandaloneAppUrl(): string {
  const raw =
    (process.env.CUSTOM_LOGIN_URL ?? '').trim() ||
    (process.env.PUBLIC_APP_URL ?? '').trim() ||
    (process.env.APP_URL ?? '').trim();
  if (!raw) return '';
  try {
    const parsed = new URL(raw);
    if (parsed.hostname.startsWith('ais-dev-')) {
      parsed.hostname = `ais-pre-${parsed.hostname.slice('ais-dev-'.length)}`;
    }
    return parsed.toString().replace(/\/+$/, '');
  } catch {
    return raw.replace(/\/+$/, '');
  }
}

const PORT = Number(process.env.PORT) || 3000;
const DEFAULT_CUSTOM_LOGIN_URL = resolveStandaloneAppUrl();
const DATA_DIR = path.resolve(process.cwd(), 'data');
const SESSION_SECRET_FILE = path.join(DATA_DIR, '.session-secret');

function getOrCreateSessionSigningKey(): string {
  const envSecret = (process.env.SESSION_SECRET ?? '').trim();
  if (envSecret) return envSecret;
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    if (fs.existsSync(SESSION_SECRET_FILE)) {
      const stored = fs.readFileSync(SESSION_SECRET_FILE, 'utf-8').trim();
      if (stored.length >= 32) return stored;
    }
    const generated = crypto.randomBytes(32).toString('hex');
    fs.writeFileSync(SESSION_SECRET_FILE, generated, { encoding: 'utf-8', mode: 0o600 });
    return generated;
  } catch {
    return crypto.randomBytes(32).toString('hex');
  }
}

const SESSION_SIGNING_KEY = getOrCreateSessionSigningKey();
const SERVER_BUILD_ID = `${APP_VERSION}-${Date.now().toString(36)}`;
const TOKEN_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours in-memory shift token
const SETTINGS_TOKEN_TTL_MS = 2 * 60 * 60 * 1000; // 2 hours per settings unlock
const APP_SESSION_COOKIE = 'clinic_app_session';
const loginFailures = new Map<string, { count: number; resetAt: number }>();
const settingsLoginFailures = new Map<string, { count: number; resetAt: number }>();
const inquiryRateLimit = new Map<string, { count: number; resetAt: number }>();
const cancelByPhoneRateLimit = new Map<string, { count: number; resetAt: number }>();
const lookupRateLimit = new Map<string, { count: number; resetAt: number }>();
const publicBookingRateLimit = new Map<string, { count: number; resetAt: number }>();

function checkAndIncrementRateLimit(
  store: Map<string, { count: number; resetAt: number }>,
  key: string,
  maxRequests: number,
  windowMs: number
): boolean {
  const now = Date.now();
  if (store.size > 2000) {
    for (const [entryKey, entryVal] of store) {
      if (entryVal.resetAt <= now) {
        store.delete(entryKey);
      }
    }
  }
  const existing = store.get(key);
  if (existing && existing.resetAt > now) {
    if (existing.count >= maxRequests) {
      return false;
    }
    store.set(key, { count: existing.count + 1, resetAt: existing.resetAt });
    return true;
  }
  store.set(key, { count: 1, resetAt: now + windowMs });
  return true;
}

let cachedAdminAuth: StoredAdminAuthDoc | null = null;
let cachedSettingsAuth: StoredAdminAuthDoc | null = null;
let cachedEditors: StoredEditorDoc[] | null = null;
let cachedRolePermissions: RolePermissionsMap | null = null;
const requestAuthSessions = new WeakMap<express.Request, { viaCookie: boolean; actor: AuthActor }>();

async function getCachedRolePermissions(forceRefresh = false): Promise<RolePermissionsMap> {
  if (!forceRefresh && cachedRolePermissions) {
    return cachedRolePermissions;
  }
  try {
    const loaded = await readRolePermissionsFromFirestore();
    cachedRolePermissions = loaded;
    return loaded;
  } catch {
    return cachedRolePermissions ?? DEFAULT_ROLE_PERMISSIONS;
  }
}

function safeEqualStrings(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf-8');
  const bufB = Buffer.from(b, 'utf-8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function hashPasscodeScrypt(passcode: string, salt: string): string {
  return crypto.scryptSync(passcode, salt, 64).toString('hex');
}

function hasEnvAdminPasscode(): boolean {
  return Boolean((process.env.ADMIN_PASSWORD ?? '').trim());
}

function hasEnvSettingsPasscode(): boolean {
  return Boolean((process.env.SETTINGS_PASSWORD ?? '').trim());
}

async function getStoredAdminAuth(): Promise<StoredAdminAuthDoc | null> {
  if (cachedAdminAuth) return cachedAdminAuth;
  try {
    const docData = await readAdminAuthFromFirestore();
    if (docData) {
      cachedAdminAuth = docData;
    }
    return docData;
  } catch {
    return null;
  }
}

async function getStoredSettingsAuth(): Promise<StoredAdminAuthDoc | null> {
  if (cachedSettingsAuth) return cachedSettingsAuth;
  try {
    const docData = await readSettingsAuthFromFirestore();
    if (docData) {
      cachedSettingsAuth = docData;
    }
    return docData;
  } catch {
    return null;
  }
}

async function isAdminPasscodeConfigured(): Promise<boolean> {
  if (hasEnvAdminPasscode()) return true;
  const stored = await getStoredAdminAuth();
  return stored !== null;
}

async function isSettingsPasscodeConfigured(): Promise<boolean> {
  if (hasEnvSettingsPasscode()) return true;
  const stored = await getStoredSettingsAuth();
  return stored !== null;
}

async function verifyAdminPasscode(passcode: string): Promise<boolean> {
  const envPass = (process.env.ADMIN_PASSWORD ?? '').trim();
  if (envPass) {
    const salt = crypto.randomBytes(16).toString('hex');
    const givenHash = hashPasscodeScrypt(passcode, salt);
    const envHash = hashPasscodeScrypt(envPass, salt);
    return safeEqualStrings(givenHash, envHash);
  }
  const stored = await getStoredAdminAuth();
  if (!stored) return false;
  const computedHash = hashPasscodeScrypt(passcode, stored.salt);
  return safeEqualStrings(computedHash, stored.passwordHash);
}

async function verifySettingsPasscode(passcode: string): Promise<boolean> {
  const envPass = (process.env.SETTINGS_PASSWORD ?? '').trim();
  if (envPass) {
    const salt = crypto.randomBytes(16).toString('hex');
    const givenHash = hashPasscodeScrypt(passcode, salt);
    const envHash = hashPasscodeScrypt(envPass, salt);
    return safeEqualStrings(givenHash, envHash);
  }
  const stored = await getStoredSettingsAuth();
  if (!stored) return false;
  const computedHash = hashPasscodeScrypt(passcode, stored.salt);
  return safeEqualStrings(computedHash, stored.passwordHash);
}

const STATION_PASSCODE_ROLES: StationPasscodeRole[] = [
  'secretary',
  'doctor',
  'lab',
  'accounting',
  'inventory',
];
const cachedStationAuth: Partial<Record<StationPasscodeRole, StoredAdminAuthDoc | null>> = {};

function getEnvStationPasscode(role: StationPasscodeRole): string {
  if (role === 'secretary') return (process.env.SECRETARY_PASSWORD ?? '').trim();
  if (role === 'doctor') return (process.env.DOCTOR_PASSWORD ?? '').trim();
  if (role === 'lab') return (process.env.LAB_PASSWORD ?? '').trim();
  if (role === 'inventory') return (process.env.INVENTORY_PASSWORD ?? '').trim();
  return (process.env.ACCOUNTING_PASSWORD ?? '').trim();
}

function hasEnvStationPasscode(role: StationPasscodeRole): boolean {
  return Boolean(getEnvStationPasscode(role));
}

async function getStoredStationAuth(
  role: StationPasscodeRole,
  forceRefresh = false
): Promise<StoredAdminAuthDoc | null> {
  if (!forceRefresh && cachedStationAuth[role] !== undefined) {
    return cachedStationAuth[role] ?? null;
  }
  try {
    const docData = await readStationAuthFromFirestore(role as StationAuthDocKey);
    cachedStationAuth[role] = docData;
    return docData;
  } catch {
    return cachedStationAuth[role] ?? null;
  }
}

async function isStationPasscodeConfigured(role: StationPasscodeRole): Promise<boolean> {
  if (hasEnvStationPasscode(role)) return true;
  const stored = await getStoredStationAuth(role);
  return stored !== null;
}

async function verifyStationPasscode(
  role: StationPasscodeRole,
  passcode: string
): Promise<boolean> {
  const envPass = getEnvStationPasscode(role);
  if (envPass) {
    const salt = crypto.randomBytes(16).toString('hex');
    const givenHash = hashPasscodeScrypt(passcode, salt);
    const envHash = hashPasscodeScrypt(envPass, salt);
    return safeEqualStrings(givenHash, envHash);
  }
  const stored = await getStoredStationAuth(role);
  if (!stored) return false;
  const computedHash = hashPasscodeScrypt(passcode, stored.salt);
  return safeEqualStrings(computedHash, stored.passwordHash);
}

async function getPublicStationConfiguredMap(): Promise<PublicStationConfiguredMap> {
  const [secretary, doctor, lab, accounting, inventory] = await Promise.all([
    isStationPasscodeConfigured('secretary'),
    isStationPasscodeConfigured('doctor'),
    isStationPasscodeConfigured('lab'),
    isStationPasscodeConfigured('accounting'),
    isStationPasscodeConfigured('inventory'),
  ]);
  return { secretary, doctor, lab, accounting, inventory };
}

async function getStationPasscodeStatusMap(): Promise<StationPasscodeStatusMap> {
  const [secDoc, docDoc, labDoc, accDoc, invDoc] = await Promise.all([
    getStoredStationAuth('secretary', true),
    getStoredStationAuth('doctor', true),
    getStoredStationAuth('lab', true),
    getStoredStationAuth('accounting', true),
    getStoredStationAuth('inventory', true),
  ]);
  const buildEntry = (role: StationPasscodeRole, docData: StoredAdminAuthDoc | null) => {
    const byEnv = hasEnvStationPasscode(role);
    return {
      configured: byEnv || docData !== null,
      managedByEnv: byEnv,
      ...(docData?.updatedAt ? { updatedAt: docData.updatedAt } : {}),
    };
  };
  return {
    secretary: buildEntry('secretary', secDoc),
    doctor: buildEntry('doctor', docDoc),
    lab: buildEntry('lab', labDoc),
    accounting: buildEntry('accounting', accDoc),
    inventory: buildEntry('inventory', invDoc),
  };
}

function isStationPasscodeRole(raw: unknown): raw is StationPasscodeRole {
  return (
    raw === 'secretary' ||
    raw === 'doctor' ||
    raw === 'lab' ||
    raw === 'accounting' ||
    raw === 'inventory'
  );
}

async function getStoredEditors(forceRefresh = false): Promise<StoredEditorDoc[]> {
  if (!forceRefresh && cachedEditors) return cachedEditors;
  try {
    const list = await fetchAllEditorsFromFirestore();
    cachedEditors = list;
    return list;
  } catch {
    return cachedEditors ?? [];
  }
}

const DEFAULT_ADMIN_ACTOR: AuthActor = { role: 'admin', name: 'الإدارة' };

function normalizeStationRole(raw: unknown): StationRole {
  if (
    raw === 'secretary' ||
    raw === 'doctor' ||
    raw === 'lab' ||
    raw === 'accounting' ||
    raw === 'inventory' ||
    raw === 'admin'
  ) {
    return raw;
  }
  return 'admin';
}

function getStationRoleLabel(role: StationRole): string {
  switch (role) {
    case 'secretary':
      return 'جهاز السكرتيرة';
    case 'doctor':
      return 'جهاز الطبيب';
    case 'lab':
      return 'جهاز المعمل';
    case 'accounting':
      return 'جهاز الحسابات';
    case 'inventory':
      return 'جهاز المخزن';
    default:
      return 'جهاز الإدارة';
  }
}

function extractCleanClientIp(req: http.IncomingMessage): string {
  const fwd = req.headers['x-forwarded-for'];
  const raw =
    typeof fwd === 'string' && fwd.trim()
      ? fwd.split(',')[0].trim()
      : req.socket.remoteAddress || 'unknown';
  if (raw === '::1') return '127.0.0.1';
  if (raw.startsWith('::ffff:')) return raw.slice(7);
  return raw;
}

function getLocalNetworkUrls(): NetworkAddressInfo[] {
  const interfaces = os.networkInterfaces();
  const urls: NetworkAddressInfo[] = [];
  const seen = new Set<string>();

  for (const [interfaceName, entries] of Object.entries(interfaces)) {
    if (!entries) continue;
    for (const entry of entries) {
      if (entry.family !== 'IPv4' || entry.internal) continue;
      if (seen.has(entry.address)) continue;
      seen.add(entry.address);
      urls.push({
        interfaceName,
        address: entry.address,
        url: `http://${entry.address}:${PORT}`,
      });
    }
  }

  urls.sort((a, b) => {
    const score = (ip: string) =>
      ip.startsWith('192.168.') ? 0 : ip.startsWith('10.') ? 1 : ip.startsWith('172.') ? 2 : 3;
    return score(a.address) - score(b.address);
  });

  return urls;
}

function createSignedRoleToken(
  role: 'passcode_admin' | 'settings_admin',
  ttlMs: number,
  actor?: AuthActor
): string {
  const payloadObj: Record<string, unknown> = { role, exp: Date.now() + ttlMs };
  if (actor) {
    payloadObj.actorRole = actor.role;
    payloadObj.actorName = actor.name;
    if (actor.editorId) payloadObj.editorId = actor.editorId;
    if (actor.title) payloadObj.title = actor.title;
    if (actor.loginAt) payloadObj.loginAt = actor.loginAt;
    if (actor.stationRole) payloadObj.stationRole = actor.stationRole;
    if (actor.stationLocked) payloadObj.stationLocked = true;
  }
  const payload = Buffer.from(JSON.stringify(payloadObj), 'utf-8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', SESSION_SIGNING_KEY)
    .update(payload)
    .digest('base64url');
  return `${payload}.${sig}`;
}

function createSessionToken(actor: AuthActor = DEFAULT_ADMIN_ACTOR): string {
  return createSignedRoleToken('passcode_admin', TOKEN_TTL_MS, actor);
}

function createSettingsToken(): string {
  return createSignedRoleToken('settings_admin', SETTINGS_TOKEN_TTL_MS);
}

function parseVerifiedRoleToken(
  token: string,
  expectedRole: 'passcode_admin' | 'settings_admin'
): { actor: AuthActor } | null {
  const dotIdx = token.indexOf('.');
  if (dotIdx <= 0) return null;

  const payloadB64 = token.slice(0, dotIdx);
  const sigB64 = token.slice(dotIdx + 1);
  const expectedSig = crypto
    .createHmac('sha256', SESSION_SIGNING_KEY)
    .update(payloadB64)
    .digest('base64url');

  if (!safeEqualStrings(sigB64, expectedSig)) return null;

  try {
    const parsed = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf-8')) as {
      role?: string;
      exp?: number;
      actorRole?: string;
      actorName?: string;
      editorId?: string;
      title?: string;
      loginAt?: string;
      stationRole?: string;
      stationLocked?: boolean;
    };
    if (parsed.role !== expectedRole || typeof parsed.exp !== 'number' || Date.now() > parsed.exp) {
      return null;
    }
    const stationRole =
      parsed.stationRole === 'secretary' ||
      parsed.stationRole === 'doctor' ||
      parsed.stationRole === 'lab' ||
      parsed.stationRole === 'accounting' ||
      parsed.stationRole === 'inventory' ||
      parsed.stationRole === 'admin'
        ? parsed.stationRole
        : undefined;
    const stationLocked = Boolean(parsed.stationLocked) && Boolean(stationRole && stationRole !== 'admin');
    const actor: AuthActor =
      parsed.actorRole === 'editor' && typeof parsed.editorId === 'string' && parsed.editorId
        ? {
            role: 'editor',
            editorId: parsed.editorId,
            name:
              typeof parsed.actorName === 'string' && parsed.actorName.trim()
                ? parsed.actorName.trim()
                : 'محرر',
            title:
              typeof parsed.title === 'string' && parsed.title.trim()
                ? parsed.title.trim()
                : undefined,
            loginAt:
              typeof parsed.loginAt === 'string' && parsed.loginAt.trim()
                ? parsed.loginAt.trim()
                : undefined,
            ...(stationRole ? { stationRole } : {}),
            ...(stationLocked ? { stationLocked: true } : {}),
          }
        : {
            role: 'admin',
            name:
              typeof parsed.actorName === 'string' && parsed.actorName.trim()
                ? parsed.actorName.trim()
                : DEFAULT_ADMIN_ACTOR.name,
            ...(stationRole ? { stationRole } : {}),
            ...(stationLocked ? { stationLocked: true } : {}),
          };
    return { actor };
  } catch {
    return null;
  }
}

function verifyRoleTokenString(token: string, expectedRole: 'passcode_admin' | 'settings_admin'): boolean {
  return Boolean(parseVerifiedRoleToken(token, expectedRole));
}

function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const result: Record<string, string> = {};
  if (!cookieHeader) return result;
  for (const part of cookieHeader.split(';')) {
    const eqIdx = part.indexOf('=');
    if (eqIdx <= 0) continue;
    const key = part.slice(0, eqIdx).trim();
    const val = part.slice(eqIdx + 1).trim();
    if (key) {
      try {
        result[key] = decodeURIComponent(val);
      } catch {
        result[key] = val;
      }
    }
  }
  return result;
}

function isHttpsRequest(req: express.Request): boolean {
  const forwardedProto =
    typeof req.headers['x-forwarded-proto'] === 'string'
      ? req.headers['x-forwarded-proto'].split(',')[0].trim()
      : '';
  return req.secure || forwardedProto === 'https';
}

function setSessionCookie(req: express.Request, res: express.Response, _token: string): void {
  // Sessions are bound strictly to in-memory Bearer tokens so closing the app or browser always locks and requires the passcode again.
  clearSessionCookie(req, res);
}

function clearSessionCookie(req: express.Request, res: express.Response): void {
  const securityFlags = isHttpsRequest(req)
    ? 'HttpOnly; Secure; SameSite=None; Partitioned'
    : 'HttpOnly; SameSite=Lax';
  res.append(
    'Set-Cookie',
    `${APP_SESSION_COOKIE}=; Path=/; Max-Age=0; Expires=Thu, 01 Jan 1970 00:00:00 GMT; ${securityFlags}`
  );
}

function hasValidCsrfCheck(req: express.Request): boolean {
  if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') {
    return true;
  }
  if (req.headers['x-requested-with'] === 'XMLHttpRequest') {
    return true;
  }
  const origin = req.headers.origin;
  const expectedHost = (
    (typeof req.headers['x-forwarded-host'] === 'string'
      ? req.headers['x-forwarded-host'].split(',')[0]
      : req.headers.host) ?? ''
  ).trim();
  if (origin && expectedHost) {
    try {
      return new URL(origin).host === expectedHost;
    } catch {
      return false;
    }
  }
  return false;
}

async function resolveAuthenticatedSession(
  req: express.Request
): Promise<{ viaCookie: boolean; actor: AuthActor } | null> {
  let rawToken = '';
  const viaCookie = false;

  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    rawToken = authHeader.slice(7).trim();
  } else if (
    req.method === 'GET' &&
    req.path === '/api/bookings/stream' &&
    typeof req.query?.token === 'string' &&
    req.query.token.trim().length > 0
  ) {
    rawToken = req.query.token.trim();
  }

  if (!rawToken) return null;
  const parsed = parseVerifiedRoleToken(rawToken, 'passcode_admin');
  if (!parsed) return null;

  if (parsed.actor.role === 'editor') {
    const editors = await getStoredEditors();
    const editor = editors.find((e) => e.id === parsed.actor.editorId);
    if (!editor || !editor.isActive) {
      return null;
    }
    return {
      viaCookie,
      actor: {
        role: 'editor',
        editorId: editor.id,
        name: editor.name,
        title: editor.title,
        ...(parsed.actor.loginAt || editor.lastLoginAt
          ? { loginAt: parsed.actor.loginAt ?? editor.lastLoginAt }
          : {}),
        ...(parsed.actor.stationRole ? { stationRole: parsed.actor.stationRole } : {}),
      },
    };
  }

  return { viaCookie, actor: parsed.actor };
}

async function requireAdminAuth(
  req: express.Request,
  res: express.Response,
  next: express.NextFunction
) {
  const verified = await resolveAuthenticatedSession(req);
  if (!verified) {
    return res.status(401).json({
      error: 'يجب إدخال الرقم السري أولاً للوصول إلى إدارة العيادات.',
    });
  }
  if (verified.viaCookie && !hasValidCsrfCheck(req)) {
    return res.status(403).json({
      error: 'تعذر التحقق من مصدر الطلب. يرجى إعادة المحاولة.',
    });
  }
  requestAuthSessions.set(req, verified);
  return next();
}

function requireSettingsAuth(
  req: express.Request,
  res: express.Response,
  next: express.NextFunction
) {
  const session = requestAuthSessions.get(req);
  if (session?.actor.stationLocked) {
    return res.status(403).json({
      error: 'صلاحيات الإعدادات وإدارة كلمات السر متاحة لحساب الإدارة فقط.',
    });
  }
  const headerToken = req.headers['x-settings-token'];
  const token = typeof headerToken === 'string' ? headerToken.trim() : '';
  if (!token || !verifyRoleTokenString(token, 'settings_admin')) {
    return res.status(403).json({
      error: 'يجب إدخال كلمة سر أيقونة الإعدادات أولاً لتعديل هذه البيانات.',
      code: 'SETTINGS_AUTH_REQUIRED',
    });
  }
  return next();
}

function requirePermission(permission: RolePermissionKey, deniedMessage: string) {
  return async (req: express.Request, res: express.Response, next: express.NextFunction) => {
    const session = requestAuthSessions.get(req);
    if (!session) {
      return res.status(401).json({
        error: 'يجب إدخال الرقم السري أولاً للمتابعة.',
      });
    }
    const permissions = await getCachedRolePermissions();
    if (!hasActorPermission(session.actor, permission, permissions)) {
      return res.status(403).json({
        error: deniedMessage,
      });
    }
    return next();
  };
}

function toPublicBooking(booking: Booking) {
  const {
    paidAmount: _p,
    paymentNotes: _pn,
    completedAt: _ca,
    nationalId: _nid,
    address: _addr,
    medicalHistory: _mh,
    createdById: _cbi,
    createdByName: _cbn,
    createdByRole: _cbr,
    updatedById: _ubi,
    updatedByName: _ubn,
    completedById: _compId,
    completedByName: _compName,
    ...publicBooking
  } = booking;
  return publicBooking;
}

function toPublicInquiry(inquiry: Inquiry) {
  const {
    senderPhone: _sp,
    createdById: _cbi,
    createdByName: _cbn,
    repliedById: _rbi,
    repliedByName: _rbn,
    ...publicInquiry
  } = inquiry;
  return publicInquiry;
}

function extractSafeErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof Error) {
    if (err.message.startsWith('{') && err.message.includes('operationType')) {
      return fallback;
    }
    return err.message || fallback;
  }
  return fallback;
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', true);
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    res.setHeader('X-Permitted-Cross-Domain-Policies', 'none');
    next();
  });
  app.use('/api', (_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
    res.setHeader('Pragma', 'no-cache');
    next();
  });
  app.use(express.json({ limit: '1mb' }));
  const httpServer = http.createServer(app);
  const wss = new WebSocketServer({ server: httpServer, path: '/ws/clinic' });

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  // Warm up Firestore defaults in the background so port 3000 binds immediately
  void bootstrapClinicDefaultsIfEmpty().catch((err) => {
    console.error('Initial Firestore bootstrap failed (will retry on request):', err);
  });

  const adminStreamClients = new Set<express.Response>();
  const publicStreamClients = new Set<express.Response>();
  const connectedStations = new Map<string, ConnectedStationInfo>();
  const wsClients = new Map<WebSocket, string>();
  let latestCalledPatient: CalledPatientEvent | null = null;

  function writeSseEvent(clients: Set<express.Response>, event: string, data: unknown) {
    const payload = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
    for (const client of clients) {
      try {
        client.write(payload);
      } catch {
        clients.delete(client);
      }
    }
  }

  function writeWsEvent(event: string, data: unknown) {
    const message = JSON.stringify({ event, data });
    for (const [ws] of wsClients) {
      if (ws.readyState === WebSocket.OPEN) {
        try {
          ws.send(message);
        } catch {
          wsClients.delete(ws);
        }
      } else if (ws.readyState === WebSocket.CLOSED || ws.readyState === WebSocket.CLOSING) {
        wsClients.delete(ws);
      }
    }
  }

  function broadcastAdminEvent(event: string, data: unknown) {
    writeSseEvent(adminStreamClients, event, data);
    writeWsEvent(event, data);
  }

  function broadcastStationsList() {
    broadcastAdminEvent('stations:updated', {
      stations: Array.from(connectedStations.values()),
    });
  }

  wss.on('connection', async (ws, req) => {
    try {
      const reqUrl = new URL(req.url || '/ws/clinic', 'http://localhost');
      const queryToken = reqUrl.searchParams.get('token')?.trim() ?? '';
      const rawToken = queryToken;
      const parsed = rawToken ? parseVerifiedRoleToken(rawToken, 'passcode_admin') : null;
      if (!parsed) {
        ws.close(4001, 'Unauthorized');
        return;
      }

      let resolvedActor = parsed.actor;
      if (resolvedActor.role === 'editor') {
        const editors = await getStoredEditors();
        const editor = editors.find((e) => e.id === resolvedActor.editorId);
        if (!editor || !editor.isActive) {
          ws.close(4001, 'Unauthorized');
          return;
        }
        resolvedActor = {
          ...resolvedActor,
          name: editor.name,
          title: editor.title,
        };
      }

      const rawClientId = reqUrl.searchParams.get('clientId')?.trim() || '';
      const connectionId =
        rawClientId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64) ||
        `ws-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const stationRole =
        resolvedActor.stationLocked && resolvedActor.stationRole
          ? resolvedActor.stationRole
          : normalizeStationRole(
              reqUrl.searchParams.get('station') || resolvedActor.stationRole || 'admin'
            );
      const deviceName = reqUrl.searchParams.get('device')?.trim().slice(0, 80) || undefined;
      const clinicId = reqUrl.searchParams.get('clinicId')?.trim().slice(0, 80) || undefined;
      const nowIso = new Date().toISOString();

      connectedStations.set(connectionId, {
        connectionId,
        stationRole,
        stationLabel: getStationRoleLabel(stationRole),
        actorName: resolvedActor.name,
        ...(deviceName ? { deviceName } : {}),
        ...(clinicId ? { clinicId } : {}),
        ip: extractCleanClientIp(req),
        connectedAt: connectedStations.get(connectionId)?.connectedAt ?? nowIso,
        lastSeenAt: nowIso,
        transport: 'websocket',
      });
      wsClients.set(ws, connectionId);

      ws.send(
        JSON.stringify({
          event: 'station:welcome',
          data: {
            connectionId,
            stations: Array.from(connectedStations.values()),
            latestCalledPatient,
          },
        })
      );
      broadcastStationsList();

      ws.on('message', (raw) => {
        try {
          const msg = JSON.parse(String(raw)) as {
            type?: string;
            stationRole?: string;
            deviceName?: string;
            clinicId?: string;
          };
          const current = connectedStations.get(connectionId);
          if (!current) return;
          if (msg.type === 'ping') {
            current.lastSeenAt = new Date().toISOString();
            if (ws.readyState === WebSocket.OPEN) {
              ws.send(JSON.stringify({ event: 'pong', data: { ts: Date.now() } }));
            }
            return;
          }
          if (msg.type === 'station:update') {
            const nextRole =
              !resolvedActor.stationLocked && msg.stationRole
                ? normalizeStationRole(msg.stationRole)
                : current.stationRole;
            connectedStations.set(connectionId, {
              ...current,
              stationRole: nextRole,
              stationLabel: getStationRoleLabel(nextRole),
              ...(typeof msg.deviceName === 'string'
                ? { deviceName: msg.deviceName.trim().slice(0, 80) || undefined }
                : {}),
              ...(typeof msg.clinicId === 'string'
                ? { clinicId: msg.clinicId.trim().slice(0, 80) || undefined }
                : {}),
              lastSeenAt: new Date().toISOString(),
            });
            broadcastStationsList();
          }
        } catch {
          // Ignore malformed client WS messages
        }
      });

      ws.on('close', () => {
        wsClients.delete(ws);
        const entry = connectedStations.get(connectionId);
        if (entry && entry.transport === 'websocket') {
          // Only remove if no replacement WS took over this connectionId
          let stillHasWs = false;
          for (const mappedId of wsClients.values()) {
            if (mappedId === connectionId) {
              stillHasWs = true;
              break;
            }
          }
          if (!stillHasWs) {
            connectedStations.delete(connectionId);
            broadcastStationsList();
          }
        }
      });
    } catch {
      try {
        ws.close(1011, 'Server error');
      } catch {
        // Ignore close error
      }
    }
  });

  function broadcastPublicEvent(event: string, data: unknown) {
    writeSseEvent(publicStreamClients, event, data);
  }

  function attachSseClient(
    req: express.Request,
    res: express.Response,
    clients: Set<express.Response>,
    onCloseExtra?: () => void
  ) {
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();
    res.write(': connected\n\n');

    clients.add(res);
    const keepAlive = setInterval(() => {
      try {
        res.write(': ping\n\n');
      } catch {
        clearInterval(keepAlive);
        clients.delete(res);
      }
    }, 25000);

    req.on('close', () => {
      clearInterval(keepAlive);
      clients.delete(res);
      onCloseExtra?.();
    });
  }

  let lastAutoCancelCheckAt = 0;
  let lastAutoCancelDateIso = '';
  let activeAutoCancelPromise: Promise<Booking[]> | null = null;

  async function runAutoCancelSweep(force = false): Promise<Booking[]> {
    const todayIso = getCairoTodayIso();
    const now = Date.now();
    if (!force && lastAutoCancelDateIso === todayIso && now - lastAutoCancelCheckAt < 60_000) {
      return [];
    }
    if (activeAutoCancelPromise) {
      return activeAutoCancelPromise;
    }

    activeAutoCancelPromise = (async () => {
      try {
        const cancelled = await autoCancelExpiredBookingsInFirestore();
        lastAutoCancelCheckAt = Date.now();
        lastAutoCancelDateIso = todayIso;
        if (cancelled.length > 0) {
          for (const booking of cancelled) {
            broadcastAdminEvent('booking:updated', { booking });
          }
          broadcastPublicEvent('availability:changed', {});
        }
        return cancelled;
      } catch (err) {
        console.error('Auto-cancel sweep failed:', err);
        return [];
      } finally {
        activeAutoCancelPromise = null;
      }
    })();

    return activeAutoCancelPromise;
  }

  void runAutoCancelSweep(true);
  setInterval(() => {
    void runAutoCancelSweep(true);
  }, 15 * 60 * 1000);

  app.get('/api/bookings/stream', requireAdminAuth, (req, res) => {
    const session = requestAuthSessions.get(req);
    const rawClientId = typeof req.query.clientId === 'string' ? req.query.clientId.trim() : '';
    const connectionId =
      rawClientId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64) ||
      `sse-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const stationRole =
      session?.actor.stationLocked && session.actor.stationRole
        ? session.actor.stationRole
        : normalizeStationRole(
            typeof req.query.station === 'string' ? req.query.station : session?.actor.stationRole
          );
    const deviceName =
      typeof req.query.device === 'string' && req.query.device.trim()
        ? req.query.device.trim().slice(0, 80)
        : undefined;
    const clinicId =
      typeof req.query.clinicId === 'string' && req.query.clinicId.trim()
        ? req.query.clinicId.trim().slice(0, 80)
        : undefined;

    const existingStation = connectedStations.get(connectionId);
    if (!existingStation || existingStation.transport !== 'websocket') {
      const nowIso = new Date().toISOString();
      connectedStations.set(connectionId, {
        connectionId,
        stationRole,
        stationLabel: getStationRoleLabel(stationRole),
        actorName: session?.actor.name ?? 'الإدارة',
        ...(deviceName ? { deviceName } : {}),
        ...(clinicId ? { clinicId } : {}),
        ip: extractCleanClientIp(req),
        connectedAt: existingStation?.connectedAt ?? nowIso,
        lastSeenAt: nowIso,
        transport: 'sse',
      });
      broadcastStationsList();
    }

    attachSseClient(req, res, adminStreamClients, () => {
      const current = connectedStations.get(connectionId);
      if (current && current.transport === 'sse') {
        connectedStations.delete(connectionId);
        broadcastStationsList();
      }
    });
  });

  app.get('/api/health', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    return res.json({
      ok: true,
      status: 'healthy',
      version: APP_VERSION,
      port: PORT,
      standaloneUrl: DEFAULT_CUSTOM_LOGIN_URL || null,
    });
  });

  app.get('/api/network/info', requireAdminAuth, (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    return res.json({
      port: PORT,
      hostname: os.hostname(),
      customLoginUrl: DEFAULT_CUSTOM_LOGIN_URL,
      localUrls: getLocalNetworkUrls(),
      connectedStations: Array.from(connectedStations.values()),
      wsPath: '/ws/clinic',
    });
  });

  function requireExteriorStation(allowedStations: StationRole[], deniedMessage: string) {
    return (req: express.Request, res: express.Response, next: express.NextFunction) => {
      const session = requestAuthSessions.get(req);
      if (!session) {
        return res.status(401).json({ error: 'يجب إدخال الرقم السري أولاً للمتابعة.' });
      }
      if (session.actor.role === 'editor') {
        return res.status(403).json({ error: deniedMessage });
      }
      if (!session.actor.stationLocked) {
        return next();
      }
      if (!session.actor.stationRole || !allowedStations.includes(session.actor.stationRole)) {
        return res.status(403).json({ error: deniedMessage });
      }
      return next();
    };
  }

  app.post('/api/stations/switch', requireAdminAuth, (req, res) => {
    const session = requestAuthSessions.get(req);
    if (!session) {
      return res.status(401).json({ error: 'يجب تسجيل الدخول أولاً.' });
    }
    if (session.actor.stationLocked) {
      return res.status(403).json({
        error: 'هذا الجهاز مقيد بمحطة محددة ولا يمكنه التبديل لمحطة أخرى.',
      });
    }
    if (session.actor.role === 'editor') {
      return res.status(403).json({
        error: 'التبديل بين المحطات متاح لحساب الإدارة فقط.',
      });
    }
    const body = (req.body ?? {}) as { stationRole?: string; clientId?: string; clinicId?: string };
    const nextStationRole = normalizeStationRole(body.stationRole);
    const updatedActor: AuthActor = {
      ...session.actor,
      stationRole: nextStationRole,
    };
    const token = createSessionToken(updatedActor);
    setSessionCookie(req, res, token);

    if (typeof body.clientId === 'string' && body.clientId.trim()) {
      const cleanId = body.clientId.trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
      const current = connectedStations.get(cleanId);
      if (current) {
        connectedStations.set(cleanId, {
          ...current,
          stationRole: nextStationRole,
          stationLabel: getStationRoleLabel(nextStationRole),
          ...(typeof body.clinicId === 'string'
            ? { clinicId: body.clinicId.trim().slice(0, 80) || undefined }
            : {}),
          lastSeenAt: new Date().toISOString(),
        });
        broadcastStationsList();
      }
    }

    return res.json({ token, actor: updatedActor });
  });

  app.get('/api/stations/passcodes', requireAdminAuth, requireSettingsAuth, async (_req, res) => {
    try {
      const passcodes = await getStationPasscodeStatusMap();
      return res.json({ passcodes });
    } catch {
      return res.status(500).json({ error: 'تعذر تحميل حالة كلمات سر المحطات.' });
    }
  });

  app.put('/api/stations/passcodes/:role', requireAdminAuth, requireSettingsAuth, async (req, res) => {
    const roleParam = req.params.role;
    if (!isStationPasscodeRole(roleParam)) {
      return res.status(400).json({ error: 'نوع المحطة غير صالح.' });
    }
    if (hasEnvStationPasscode(roleParam)) {
      return res.status(400).json({
        error: `الرقم السري الخاص بـ${getStationRoleLabel(roleParam)} مضبوط عبر إعدادات الأسرار (Secrets).`,
      });
    }

    const body = (req.body ?? {}) as { passcode?: string };
    const cleanPass = typeof body.passcode === 'string' ? body.passcode.trim() : '';
    if (cleanPass.length < 4 || cleanPass.length > 128) {
      return res.status(400).json({
        error: 'الرقم السري يجب أن لا يقل عن 4 أرقام أو أحرف.',
      });
    }

    try {
      // Enforce distinct passcode from admin & all other stations
      if (await verifyAdminPasscode(cleanPass)) {
        return res.status(409).json({
          error: 'يجب أن يكون الرقم السري للمحطة مختلفاً عن الرقم السري للإدارة.',
        });
      }
      for (const otherRole of STATION_PASSCODE_ROLES) {
        if (otherRole === roleParam) continue;
        if (await verifyStationPasscode(otherRole, cleanPass)) {
          return res.status(409).json({
            error: `هذا الرقم السري مستخدم بالفعل لـ${getStationRoleLabel(otherRole)}. يرجى اختيار رقم سري مختلف لكل محطة.`,
          });
        }
      }

      const salt = crypto.randomBytes(16).toString('hex');
      const passwordHash = hashPasscodeScrypt(cleanPass, salt);
      await saveStationAuthInFirestore(roleParam, salt, passwordHash);
      cachedStationAuth[roleParam] = {
        salt,
        passwordHash,
        updatedAt: new Date().toISOString(),
      };

      const passcodes = await getStationPasscodeStatusMap();
      return res.json({ ok: true, passcodes });
    } catch {
      return res.status(500).json({ error: 'تعذر حفظ الرقم السري للمحطة.' });
    }
  });

  app.delete('/api/stations/passcodes/:role', requireAdminAuth, requireSettingsAuth, async (req, res) => {
    const roleParam = req.params.role;
    if (!isStationPasscodeRole(roleParam)) {
      return res.status(400).json({ error: 'نوع المحطة غير صالح.' });
    }
    if (hasEnvStationPasscode(roleParam)) {
      return res.status(400).json({
        error: `الرقم السري الخاص بـ${getStationRoleLabel(roleParam)} مضبوط عبر إعدادات الأسرار (Secrets).`,
      });
    }
    try {
      await deleteStationAuthFromFirestore(roleParam);
      cachedStationAuth[roleParam] = null;
      const passcodes = await getStationPasscodeStatusMap();
      return res.json({ ok: true, passcodes });
    } catch {
      return res.status(500).json({ error: 'تعذر إلغاء الرقم السري للمحطة.' });
    }
  });

  app.post(
    '/api/stations/call-patient',
    requireAdminAuth,
    requireExteriorStation(
      ['doctor'],
      'نداء المرضى وفتح شاشة الطبيب متاح فقط عند تسجيل الدخول كـ (الطبيب) من شاشة الدخول الرئيسية.'
    ),
    requirePermission('callPatient', 'إرسال نداء المرضى غير مفعل لهذا الدور حسب الصلاحيات.'),
    async (req, res) => {
      const session = requestAuthSessions.get(req);
      const body = (req.body ?? {}) as { bookingId?: string };
      const cleanId = typeof body.bookingId === 'string' ? body.bookingId.trim() : '';
      if (!cleanId) {
        return res.status(400).json({ error: 'يرجى تحديد المريض المراد نداؤه.' });
      }
      try {
        const bookings = await fetchAllBookingsFromFirestore();
        const target = bookings.find((b) => b.id === cleanId);
        if (!target) {
          return res.status(404).json({ error: 'لم يتم العثور على هذا الحجز.' });
        }
        if (target.status === 'cancelled') {
          return res.status(409).json({ error: 'هذا الحجز ملغي ولا يمكن مناداته.' });
        }
        const calledEvent: CalledPatientEvent = {
          id: `call-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          bookingId: target.id,
          referenceCode: target.referenceCode,
          queueNumber: target.queueNumber,
          patientName: target.patientName,
          clinicId: target.clinicId,
          clinicName: target.clinicName,
          calledByName: session?.actor.name ?? 'الطبيب',
          calledAt: new Date().toISOString(),
        };
        latestCalledPatient = calledEvent;
        broadcastAdminEvent('patient:called', { call: calledEvent });
        return res.json({ call: calledEvent });
      } catch {
        return res.status(500).json({ error: 'تعذر إرسال نداء المريض عبر الشبكة.' });
      }
    }
  );

  app.get('/api/public/stream', (req, res) => {
    attachSseClient(req, res, publicStreamClients);
  });

  app.get('/api/auth/status', async (req, res) => {
    try {
      const cookies = parseCookies(req.headers.cookie);
      if (cookies[APP_SESSION_COOKIE]) {
        clearSessionCookie(req, res);
      }
      const [configured, verified, stationConfigured] = await Promise.all([
        isAdminPasscodeConfigured(),
        resolveAuthenticatedSession(req),
        getPublicStationConfiguredMap(),
      ]);
      const rolePermissions = verified ? await getCachedRolePermissions() : undefined;
      return res.json({
        configured,
        authenticated: Boolean(verified),
        managedByEnv: hasEnvAdminPasscode(),
        stationConfigured,
        actor: verified?.actor ?? null,
        ...(rolePermissions ? { rolePermissions } : {}),
      });
    } catch {
      return res.status(500).json({ error: 'تعذر التحقق من حالة الدخول.' });
    }
  });

  app.get('/api/auth/editors', async (_req, res) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    try {
      const editors = await getStoredEditors(true);
      const activeEditors: PublicEditorOption[] = editors
        .filter((e) => e.isActive)
        .map((e) => ({
          id: e.id,
          name: e.name,
          ...(e.title ? { title: e.title } : {}),
        }));
      return res.json({ editors: activeEditors });
    } catch {
      return res.status(500).json({ error: 'تعذر تحميل قائمة المحررين.' });
    }
  });

  // One-time first-run passcode setup (persisted in Cloud Firestore as scrypt hash)
  app.post('/api/auth/setup', async (req, res) => {
    if (!hasValidCsrfCheck(req)) {
      return res.status(403).json({ error: 'تعذر التحقق من مصدر الطلب.' });
    }
    const clientIp = extractCleanClientIp(req);
    if (!checkAndIncrementRateLimit(loginFailures, `setup:${clientIp}`, 10, 5 * 60 * 1000)) {
      return res.status(429).json({
        error: 'تم تجاوز الحد المسموح لمحاولات الإعداد. يرجى الانتظار بضع دقائق.',
      });
    }
    try {
      if (await isAdminPasscodeConfigured()) {
        return res.status(409).json({
          error: 'تم تعيين الرقم السري مسبقاً. يرجى إدخال الرقم السري للدخول.',
        });
      }

      const body = req.body as { passcode?: string; password?: string; confirmPasscode?: string };
      const rawPass = typeof body.passcode === 'string' ? body.passcode : body.password;
      const cleanPass = typeof rawPass === 'string' ? rawPass.trim() : '';

      if (cleanPass.length < 4 || cleanPass.length > 128) {
        return res.status(400).json({
          error: 'يرجى إدخال رقم سري لا يقل عن 4 أرقام أو أحرف.',
        });
      }

      if (
        typeof body.confirmPasscode === 'string' &&
        body.confirmPasscode.trim() !== cleanPass
      ) {
        return res.status(400).json({ error: 'الرقم السري وتأكيده غير متطابقين.' });
      }

      const salt = crypto.randomBytes(16).toString('hex');
      const passwordHash = hashPasscodeScrypt(cleanPass, salt);
      await saveAdminAuthInFirestore(salt, passwordHash);
      cachedAdminAuth = {
        salt,
        passwordHash,
        updatedAt: new Date().toISOString(),
      };

      const actor = DEFAULT_ADMIN_ACTOR;
      const token = createSessionToken(actor);
      setSessionCookie(req, res, token);
      return res.status(201).json({ token, managedByEnv: false, actor });
    } catch {
      return res.status(500).json({ error: 'تعذر حفظ الرقم السري. يرجى المحاولة مجدداً.' });
    }
  });

  app.post('/api/auth/login', async (req, res) => {
    if (!hasValidCsrfCheck(req)) {
      return res.status(403).json({ error: 'تعذر التحقق من مصدر الطلب.' });
    }
    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    const now = Date.now();
    const failure = loginFailures.get(clientIp);
    if (failure && failure.resetAt > now && failure.count >= 10) {
      return res.status(429).json({
        error: 'تم تجاوز الحد المسموح لمحاولات إدخال الرقم السري. يرجى الانتظار بضع دقائق.',
      });
    }

    try {
      if (!(await isAdminPasscodeConfigured())) {
        return res.status(409).json({
          error: 'لم يتم تعيين الرقم السري للبرنامج بعد.',
        });
      }

      const body = req.body as {
        mode?: 'admin' | 'editor' | 'station';
        editorId?: string;
        stationRole?: StationRole;
        passcode?: string;
        password?: string;
      };
      const rawPass = typeof body.passcode === 'string' ? body.passcode : body.password;
      const cleanPass = typeof rawPass === 'string' ? rawPass.trim() : '';
      const stationRole = normalizeStationRole(body.stationRole);

      if (!cleanPass) {
        return res.status(400).json({ error: 'يرجى إدخال الرقم السري.' });
      }

      if (body.mode === 'editor') {
        const cleanEditorId = typeof body.editorId === 'string' ? body.editorId.trim() : '';
        if (!cleanEditorId) {
          return res.status(400).json({ error: 'يرجى اختيار اسم المحرر أولاً.' });
        }

        const editors = await getStoredEditors(true);
        const editor = editors.find((e) => e.id === cleanEditorId);
        if (!editor) {
          const nextCount = failure && failure.resetAt > now ? failure.count + 1 : 1;
          loginFailures.set(clientIp, { count: nextCount, resetAt: now + 5 * 60 * 1000 });
          return res.status(401).json({ error: 'بيانات المحرر غير صحيحة.' });
        }
        if (!editor.isActive) {
          return res.status(403).json({
            error: 'تم إيقاف حساب هذا المحرر من الإعدادات. يرجى مراجعة الإدارة.',
          });
        }

        const computedHash = hashPasscodeScrypt(cleanPass, editor.salt);
        if (!safeEqualStrings(computedHash, editor.passwordHash)) {
          const nextCount = failure && failure.resetAt > now ? failure.count + 1 : 1;
          loginFailures.set(clientIp, { count: nextCount, resetAt: now + 5 * 60 * 1000 });
          return res.status(401).json({ error: 'الرقم السري الخاص بالمحرر غير صحيح.' });
        }

        loginFailures.delete(clientIp);
        const recorded = await recordEditorLoginInFirestore(editor);
        cachedEditors = editors.map((e) => (e.id === recorded.editor.id ? recorded.editor : e));
        const actor: AuthActor = {
          role: 'editor',
          editorId: recorded.editor.id,
          name: recorded.editor.name,
          title: recorded.editor.title,
          loginAt: recorded.loginRecord.loginAt,
          stationRole: 'admin',
        };
        const token = createSessionToken(actor);
        setSessionCookie(req, res, token);
        return res.json({ token, managedByEnv: false, actor });
      }

      // Dedicated station login (secretary / doctor / accounting / inventory)
      if (body.mode !== 'admin' && isStationPasscodeRole(stationRole)) {
        const hasDedicatedPass = await isStationPasscodeConfigured(stationRole);
        if (hasDedicatedPass) {
          const validStation = await verifyStationPasscode(stationRole, cleanPass);
          if (validStation) {
            loginFailures.delete(clientIp);
            const actor: AuthActor = {
              role: 'admin',
              name: getStationRoleLabel(stationRole),
              stationRole,
              stationLocked: true,
            };
            const token = createSessionToken(actor);
            setSessionCookie(req, res, token);
            return res.json({ token, managedByEnv: hasEnvStationPasscode(stationRole), actor });
          }

          // Allow main admin passcode to sign into any selected station without locking out admin
          const validAdminFallback = await verifyAdminPasscode(cleanPass);
          if (!validAdminFallback) {
            const nextCount = failure && failure.resetAt > now ? failure.count + 1 : 1;
            loginFailures.set(clientIp, { count: nextCount, resetAt: now + 5 * 60 * 1000 });
            return res.status(401).json({
              error: `الرقم السري الخاص بـ${getStationRoleLabel(stationRole)} غير صحيح.`,
            });
          }
        }
      }

      const valid = await verifyAdminPasscode(cleanPass);
      if (!valid) {
        // When user opens / or /Dashboard/Login directly with default 'admin' selector,
        // automatically match against configured Secretary/Doctor/Accounting passcodes.
        if (stationRole === 'admin') {
          for (const candidateRole of STATION_PASSCODE_ROLES) {
            if (await verifyStationPasscode(candidateRole, cleanPass)) {
              loginFailures.delete(clientIp);
              const actor: AuthActor = {
                role: 'admin',
                name: getStationRoleLabel(candidateRole),
                stationRole: candidateRole,
                stationLocked: true,
              };
              const token = createSessionToken(actor);
              setSessionCookie(req, res, token);
              return res.json({
                token,
                managedByEnv: hasEnvStationPasscode(candidateRole),
                actor,
              });
            }
          }
        }
        const nextCount = failure && failure.resetAt > now ? failure.count + 1 : 1;
        loginFailures.set(clientIp, { count: nextCount, resetAt: now + 5 * 60 * 1000 });
        return res.status(401).json({ error: 'الرقم السري غير صحيح.' });
      }

      loginFailures.delete(clientIp);
      const actor: AuthActor = {
        ...DEFAULT_ADMIN_ACTOR,
        stationRole: 'admin',
      };
      const token = createSessionToken(actor);
      setSessionCookie(req, res, token);
      return res.json({ token, managedByEnv: hasEnvAdminPasscode(), actor });
    } catch {
      return res.status(500).json({ error: 'حدث خطأ أثناء التحقق من الرقم السري.' });
    }
  });

  app.post('/api/auth/logout', (req, res) => {
    if (!hasValidCsrfCheck(req)) {
      return res.status(403).json({ error: 'تعذر التحقق من مصدر الطلب.' });
    }
    clearSessionCookie(req, res);
    return res.json({ ok: true });
  });

  app.post('/api/auth/change-passcode', requireAdminAuth, requireSettingsAuth, async (req, res) => {
    if (hasEnvAdminPasscode()) {
      return res.status(400).json({
        error: 'الرقم السري مضبوط عبر إعدادات الأسرار (Secrets) ولا يمكن تغييره من هنا.',
      });
    }

    try {
      const stored = await getStoredAdminAuth();
      if (!stored) {
        return res.status(409).json({ error: 'لم يتم تعيين الرقم السري بعد.' });
      }

      const { currentPasscode, newPasscode } = req.body as {
        currentPasscode?: string;
        newPasscode?: string;
      };
      const curr = typeof currentPasscode === 'string' ? currentPasscode.trim() : '';
      const next = typeof newPasscode === 'string' ? newPasscode.trim() : '';

      if (!curr || !(await verifyAdminPasscode(curr))) {
        return res.status(401).json({ error: 'الرقم السري الحالي غير صحيح.' });
      }
      if (next.length < 4 || next.length > 128) {
        return res.status(400).json({
          error: 'الرقم السري الجديد يجب أن لا يقل عن 4 أرقام أو أحرف.',
        });
      }
      for (const sr of STATION_PASSCODE_ROLES) {
        if (await verifyStationPasscode(sr, next)) {
          return res.status(409).json({
            error: `هذا الرقم مستخدم بالفعل لـ${getStationRoleLabel(sr)}. يرجى اختيار رقم سري مختلف للإدارة.`,
          });
        }
      }

      const salt = crypto.randomBytes(16).toString('hex');
      const passwordHash = hashPasscodeScrypt(next, salt);
      await saveAdminAuthInFirestore(salt, passwordHash);
      cachedAdminAuth = {
        salt,
        passwordHash,
        updatedAt: new Date().toISOString(),
      };

      const actor = requestAuthSessions.get(req)?.actor ?? DEFAULT_ADMIN_ACTOR;
      const token = createSessionToken(actor);
      setSessionCookie(req, res, token);
      return res.json({ ok: true, token, actor });
    } catch {
      return res.status(500).json({ error: 'تعذر تحديث الرقم السري.' });
    }
  });

  // Editors Management Routes (Protected inside Settings)
  app.get('/api/editors', requireAdminAuth, requireSettingsAuth, async (_req, res) => {
    try {
      const [editors, logins] = await Promise.all([
        getStoredEditors(true),
        fetchEditorLoginsFromFirestore(150).catch(() => []),
      ]);
      return res.json({ editors: editors.map(toPublicEditor), logins });
    } catch {
      return res.status(500).json({ error: 'تعذر تحميل قائمة المحررين من قاعدة البيانات.' });
    }
  });

  app.get('/api/editors/logins', requireAdminAuth, requireSettingsAuth, async (_req, res) => {
    try {
      const logins = await fetchEditorLoginsFromFirestore(150);
      return res.json({ logins });
    } catch {
      return res.status(500).json({ error: 'تعذر تحميل سجل دخول المحررين.' });
    }
  });

  app.post('/api/editors', requireAdminAuth, requireSettingsAuth, async (req, res) => {
    try {
      const body = req.body as { name?: string; title?: string; passcode?: string };
      const cleanName = typeof body.name === 'string' ? body.name.trim() : '';
      const cleanTitle = typeof body.title === 'string' ? body.title.trim() : '';
      const cleanPasscode = typeof body.passcode === 'string' ? body.passcode.trim() : '';

      if (cleanName.length < 2 || cleanName.length > 100) {
        return res.status(400).json({ error: 'يرجى كتابة اسم المحرر (حرفان على الأقل).' });
      }
      if (cleanPasscode.length < 4 || cleanPasscode.length > 128) {
        return res.status(400).json({
          error: 'الرقم السري للمحرر يجب أن لا يقل عن 4 أرقام أو أحرف.',
        });
      }

      const existingEditors = await getStoredEditors(true);
      if (existingEditors.some((e) => e.name.trim().toLowerCase() === cleanName.toLowerCase())) {
        return res.status(409).json({ error: 'يوجد محرر مسجل بنفس هذا الاسم بالفعل.' });
      }

      const salt = crypto.randomBytes(16).toString('hex');
      const passwordHash = hashPasscodeScrypt(cleanPasscode, salt);
      const created = await createEditorInFirestore({
        name: cleanName,
        title: cleanTitle,
        salt,
        passwordHash,
      });

      cachedEditors = [...existingEditors, created];
      return res.status(201).json({ editor: toPublicEditor(created) });
    } catch (err) {
      return res
        .status(400)
        .json({ error: extractSafeErrorMessage(err, 'تعذر إضافة المحرر.') });
    }
  });

  app.patch('/api/editors/:id', requireAdminAuth, requireSettingsAuth, async (req, res) => {
    const { id } = req.params;
    try {
      const body = req.body as {
        name?: string;
        title?: string;
        isActive?: boolean;
        passcode?: string;
      };
      const updates: {
        name?: string;
        title?: string;
        isActive?: boolean;
        salt?: string;
        passwordHash?: string;
      } = {};

      if (typeof body.name === 'string') {
        const cleanName = body.name.trim();
        if (cleanName.length < 2 || cleanName.length > 100) {
          return res.status(400).json({ error: 'اسم المحرر يجب أن لا يقل عن حرفين.' });
        }
        const existingEditors = await getStoredEditors(true);
        if (
          existingEditors.some(
            (e) => e.id !== id && e.name.trim().toLowerCase() === cleanName.toLowerCase()
          )
        ) {
          return res.status(409).json({ error: 'يوجد محرر آخر بنفس هذا الاسم.' });
        }
        updates.name = cleanName;
      }

      if (typeof body.title === 'string') {
        updates.title = body.title.trim().slice(0, 80);
      }
      if (typeof body.isActive === 'boolean') {
        updates.isActive = body.isActive;
      }
      if (typeof body.passcode === 'string' && body.passcode.trim().length > 0) {
        const cleanPass = body.passcode.trim();
        if (cleanPass.length < 4 || cleanPass.length > 128) {
          return res.status(400).json({
            error: 'الرقم السري الجديد للمحرر يجب أن لا يقل عن 4 أرقام أو أحرف.',
          });
        }
        const salt = crypto.randomBytes(16).toString('hex');
        updates.salt = salt;
        updates.passwordHash = hashPasscodeScrypt(cleanPass, salt);
      }

      const updated = await updateEditorInFirestore(id, updates);
      await getStoredEditors(true);
      return res.json({ editor: toPublicEditor(updated) });
    } catch (err) {
      const msg = extractSafeErrorMessage(err, 'تعذر تحديث بيانات المحرر.');
      return res.status(msg.includes('لم يتم العثور') ? 404 : 400).json({ error: msg });
    }
  });

  app.delete('/api/editors/:id', requireAdminAuth, requireSettingsAuth, async (req, res) => {
    const { id } = req.params;
    try {
      const removed = await deleteEditorInFirestore(id);
      if (!removed) {
        return res.status(404).json({ error: 'المحرر غير موجود.' });
      }
      await getStoredEditors(true);
      return res.json({ ok: true });
    } catch {
      return res.status(500).json({ error: 'تعذر حذف المحرر.' });
    }
  });

  app.get('/api/settings-auth/status', requireAdminAuth, async (req, res) => {
    if (requestAuthSessions.get(req)?.actor.stationLocked) {
      return res.status(403).json({ error: 'صلاحيات الإعدادات متاحة لحساب الإدارة فقط.' });
    }
    try {
      const configured = await isSettingsPasscodeConfigured();
      return res.json({
        configured,
        managedByEnv: hasEnvSettingsPasscode(),
      });
    } catch {
      return res.status(500).json({ error: 'تعذر التحقق من حالة كلمة سر الإعدادات.' });
    }
  });

  app.post('/api/settings-auth/setup', requireAdminAuth, async (req, res) => {
    if (!hasValidCsrfCheck(req)) {
      return res.status(403).json({ error: 'تعذر التحقق من مصدر الطلب.' });
    }
    if (requestAuthSessions.get(req)?.actor.stationLocked) {
      return res.status(403).json({ error: 'صلاحيات الإعدادات متاحة لحساب الإدارة فقط.' });
    }
    try {
      if (await isSettingsPasscodeConfigured()) {
        return res.status(409).json({
          error: 'تم تعيين كلمة سر الإعدادات مسبقاً. يرجى إدخال كلمة السر للمتابعة.',
        });
      }

      const body = req.body as { passcode?: string; confirmPasscode?: string };
      const cleanPass = typeof body.passcode === 'string' ? body.passcode.trim() : '';

      if (cleanPass.length < 4 || cleanPass.length > 128) {
        return res.status(400).json({
          error: 'يرجى إدخال كلمة سر لا تقل عن 4 أرقام أو أحرف.',
        });
      }

      if (
        typeof body.confirmPasscode === 'string' &&
        body.confirmPasscode.trim() !== cleanPass
      ) {
        return res.status(400).json({ error: 'كلمة السر وتأكيدها غير متطابقتين.' });
      }

      const salt = crypto.randomBytes(16).toString('hex');
      const passwordHash = hashPasscodeScrypt(cleanPass, salt);
      await saveSettingsAuthInFirestore(salt, passwordHash);
      cachedSettingsAuth = {
        salt,
        passwordHash,
        updatedAt: new Date().toISOString(),
      };

      const settingsToken = createSettingsToken();
      return res.status(201).json({ settingsToken, managedByEnv: false });
    } catch {
      return res.status(500).json({ error: 'تعذر حفظ كلمة سر الإعدادات. يرجى المحاولة مجدداً.' });
    }
  });

  app.post('/api/settings-auth/verify', requireAdminAuth, async (req, res) => {
    if (!hasValidCsrfCheck(req)) {
      return res.status(403).json({ error: 'تعذر التحقق من مصدر الطلب.' });
    }
    if (requestAuthSessions.get(req)?.actor.stationLocked) {
      return res.status(403).json({ error: 'صلاحيات الإعدادات متاحة لحساب الإدارة فقط.' });
    }
    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    const now = Date.now();
    const failure = settingsLoginFailures.get(clientIp);
    if (failure && failure.resetAt > now && failure.count >= 10) {
      return res.status(429).json({
        error: 'تم تجاوز الحد المسموح لمحاولات كلمة سر الإعدادات. يرجى الانتظار بضع دقائق.',
      });
    }

    try {
      if (!(await isSettingsPasscodeConfigured())) {
        return res.status(409).json({
          error: 'لم يتم تعيين كلمة سر للإعدادات بعد.',
        });
      }

      const body = req.body as { passcode?: string };
      const cleanPass = typeof body.passcode === 'string' ? body.passcode.trim() : '';
      if (!cleanPass) {
        return res.status(400).json({ error: 'يرجى إدخال كلمة سر الإعدادات.' });
      }

      const valid = await verifySettingsPasscode(cleanPass);
      if (!valid) {
        const nextCount = failure && failure.resetAt > now ? failure.count + 1 : 1;
        settingsLoginFailures.set(clientIp, { count: nextCount, resetAt: now + 5 * 60 * 1000 });
        return res.status(401).json({ error: 'كلمة سر الإعدادات غير صحيحة.' });
      }

      settingsLoginFailures.delete(clientIp);
      const settingsToken = createSettingsToken();
      return res.json({ settingsToken, managedByEnv: hasEnvSettingsPasscode() });
    } catch {
      return res.status(500).json({ error: 'تعذر التحقق من كلمة سر الإعدادات.' });
    }
  });

  app.post('/api/settings-auth/change', requireAdminAuth, requireSettingsAuth, async (req, res) => {
    if (hasEnvSettingsPasscode()) {
      return res.status(400).json({
        error: 'كلمة سر الإعدادات مضبوطة عبر إعدادات الأسرار (Secrets) ولا يمكن تغييرها من هنا.',
      });
    }

    try {
      const stored = await getStoredSettingsAuth();
      if (!stored) {
        return res.status(409).json({ error: 'لم يتم تعيين كلمة سر للإعدادات بعد.' });
      }

      const { currentPasscode, newPasscode } = req.body as {
        currentPasscode?: string;
        newPasscode?: string;
      };
      const curr = typeof currentPasscode === 'string' ? currentPasscode.trim() : '';
      const next = typeof newPasscode === 'string' ? newPasscode.trim() : '';

      if (!curr || !(await verifySettingsPasscode(curr))) {
        return res.status(401).json({ error: 'كلمة سر الإعدادات الحالية غير صحيحة.' });
      }
      if (next.length < 4 || next.length > 128) {
        return res.status(400).json({
          error: 'كلمة السر الجديدة يجب أن لا تقل عن 4 أرقام أو أحرف.',
        });
      }

      const salt = crypto.randomBytes(16).toString('hex');
      const passwordHash = hashPasscodeScrypt(next, salt);
      await saveSettingsAuthInFirestore(salt, passwordHash);
      cachedSettingsAuth = {
        salt,
        passwordHash,
        updatedAt: new Date().toISOString(),
      };

      const settingsToken = createSettingsToken();
      return res.json({ ok: true, settingsToken });
    } catch {
      return res.status(500).json({ error: 'تعذر تحديث كلمة سر الإعدادات.' });
    }
  });

  app.get('/api/config', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    try {
      await bootstrapClinicDefaultsIfEmpty();
      const [config, verified] = await Promise.all([
        readConfigFromFirestore(),
        resolveAuthenticatedSession(req),
      ]);
      if (!verified) {
        return res.json({ clinics: config.clinics, settings: config.settings });
      }
      return res.json(config);
    } catch {
      return res.status(500).json({ error: 'تعذر تحميل إعدادات العيادات من قاعدة البيانات.' });
    }
  });

  function validateRoomsList(rooms: Room[]): string | null {
    if (rooms.length === 0) {
      return 'يجب أن تبقى غرفة واحدة على الأقل في النظام.';
    }
    if (rooms.length > 200) {
      return 'الحد الأقصى لعدد الغرف هو 200 غرفة.';
    }
    const seenNumbers = new Set<string>();
    for (const room of rooms) {
      const cleanNum = typeof room?.roomNumber === 'string' ? room.roomNumber.trim() : '';
      if (!cleanNum) {
        return 'يرجى إدخال رقم لكل غرفة.';
      }
      if (cleanNum.length > 30) {
        return `رقم الغرفة "${cleanNum}" طويل جداً.`;
      }
      if (seenNumbers.has(cleanNum)) {
        return `يوجد تكرار في رقم الغرفة (${cleanNum}). يرجى استخدام رقم مختلف لكل غرفة.`;
      }
      seenNumbers.add(cleanNum);
      const priceNum = Number(room?.price ?? 0);
      if (!Number.isFinite(priceNum) || priceNum < 0 || priceNum > 1000000) {
        return `السعر المدخل للغرفة ${cleanNum} غير صالح.`;
      }
    }
    return null;
  }

  app.put('/api/config', requireAdminAuth, requireSettingsAuth, async (req, res) => {
    try {
      const body = req.body as { clinics?: Clinic[]; settings?: AppSettings; rooms?: Room[] };
      const current = await readConfigFromFirestore();
      const nextClinics =
        Array.isArray(body.clinics) && body.clinics.length > 0 ? body.clinics : current.clinics;
      const nextSettings: AppSettings = body.settings
        ? {
            ...body.settings,
            logoUrl:
              typeof body.settings.logoUrl === 'string' && body.settings.logoUrl.trim()
                ? body.settings.logoUrl.trim()
                : current.settings.logoUrl,
            bookingNotices: body.settings.bookingNotices ?? current.settings.bookingNotices,
            bookingPageLocked:
              typeof body.settings.bookingPageLocked === 'boolean'
                ? body.settings.bookingPageLocked
                : current.settings.bookingPageLocked,
            bookingPageLockMessage:
              typeof body.settings.bookingPageLockMessage === 'string'
                ? body.settings.bookingPageLockMessage
                : current.settings.bookingPageLockMessage,
            sections: body.settings.sections ?? current.settings.sections,
            updateAlertEnabled:
              typeof body.settings.updateAlertEnabled === 'boolean'
                ? body.settings.updateAlertEnabled
                : current.settings.updateAlertEnabled,
            updateAlertMessage:
              typeof body.settings.updateAlertMessage === 'string'
                ? body.settings.updateAlertMessage
                : current.settings.updateAlertMessage,
            updateAlertAutoOnData:
              typeof body.settings.updateAlertAutoOnData === 'boolean'
                ? body.settings.updateAlertAutoOnData
                : current.settings.updateAlertAutoOnData,
          }
        : current.settings;

      let nextRooms: Room[] | undefined;
      if (Array.isArray(body.rooms)) {
        const roomErr = validateRoomsList(body.rooms);
        if (roomErr) {
          return res.status(400).json({ error: roomErr });
        }
        nextRooms = body.rooms;
      }

      const saved = await saveConfigInFirestore(nextClinics, nextSettings, nextRooms);
      broadcastAdminEvent('config:updated', saved);
      broadcastPublicEvent('config:updated', { clinics: saved.clinics, settings: saved.settings });
      return res.json(saved);
    } catch (err) {
      return res
        .status(500)
        .json({ error: extractSafeErrorMessage(err, 'تعذر حفظ الإعدادات سحابياً.') });
    }
  });

  app.put('/api/rooms', requireAdminAuth, requireSettingsAuth, async (req, res) => {
    try {
      const body = req.body as { rooms?: Room[] };
      if (!Array.isArray(body?.rooms)) {
        return res.status(400).json({ error: 'بيانات الغرف غير صالحة.' });
      }
      const roomErr = validateRoomsList(body.rooms);
      if (roomErr) {
        return res.status(400).json({ error: roomErr });
      }
      const rooms = await saveRoomsInFirestore(body.rooms);
      const current = await readConfigFromFirestore();
      const saved = { clinics: current.clinics, settings: current.settings, rooms };
      broadcastAdminEvent('config:updated', saved);
      return res.json(saved);
    } catch (err) {
      return res
        .status(500)
        .json({ error: extractSafeErrorMessage(err, 'تعذر حفظ بيانات الغرف سحابياً.') });
    }
  });

  app.patch(
    '/api/rooms/:id/patient',
    requireAdminAuth,
    requirePermission('manageRooms', 'تسكين المرضى بالغرف غير متاح لهذا الدور حسب الصلاحيات.'),
    async (req, res) => {
      const { id } = req.params;
      const body = req.body as {
        patientName?: string;
        patientAge?: number;
        diagnosis?: string;
        address?: string;
        patientPhone?: string;
        nationalId?: string;
        treatingDoctor?: string;
        profession?: string;
        doctorPhone?: string;
      };
      try {
        const result = await saveRoomPatientInFirestore(id, {
          patientName: body.patientName ?? '',
          patientAge: Number(body.patientAge),
          diagnosis: body.diagnosis ?? '',
          address: body.address ?? '',
          patientPhone: body.patientPhone ?? '',
          nationalId: body.nationalId ?? '',
          treatingDoctor: body.treatingDoctor,
          profession: body.profession,
          doctorPhone: body.doctorPhone,
        });
        const current = await readConfigFromFirestore();
        const saved = { clinics: current.clinics, settings: current.settings, rooms: result.rooms };
        broadcastAdminEvent('config:updated', saved);
        return res.json({
          room: result.room,
          ...saved,
        });
      } catch (err) {
        const msg = extractSafeErrorMessage(err, 'تعذر حفظ بيانات المريض بالغرفة.');
        const status = msg.includes('غير موجودة') ? 404 : msg.includes('مقفولة') ? 403 : 400;
        return res.status(status).json({ error: msg });
      }
    }
  );

  app.delete(
    '/api/rooms/:id/patient',
    requireAdminAuth,
    requirePermission('manageRooms', 'إخلاء الغرف غير متاح لهذا الدور حسب الصلاحيات.'),
    async (req, res) => {
      const { id } = req.params;
      try {
        const result = await clearRoomPatientInFirestore(id);
        const current = await readConfigFromFirestore();
        const saved = { clinics: current.clinics, settings: current.settings, rooms: result.rooms };
        broadcastAdminEvent('config:updated', saved);
        return res.json({ room: result.room, ...saved });
      } catch (err) {
        const msg = extractSafeErrorMessage(err, 'تعذر إخلاء بيانات الغرفة.');
        return res.status(msg.includes('غير موجودة') ? 404 : 400).json({ error: msg });
      }
    }
  );

  app.post(
    '/api/rooms/:id/collect',
    requireAdminAuth,
    requireExteriorStation(
      ['accounting'],
      'تحصيل وتأكيد دفع الغرف متاح حصرياً من خلال شاشة الحسابات والخزنة.'
    ),
    requirePermission('viewAccounting', 'تحصيل حسابات الغرف غير متاح لهذا الدور حسب الصلاحيات.'),
    async (req, res) => {
      const { id } = req.params;
      const session = requestAuthSessions.get(req);
      const actor = session
        ? { id: session.actor.editorId || 'admin', name: session.actor.name }
        : undefined;
      const body = (req.body ?? {}) as {
        collectedAmount?: number;
        discountAmount?: number;
        paymentMethod?: TreasuryPaymentMethod;
        notes?: string;
      };
      try {
        const result = await collectRoomPaymentInFirestore(
          id,
          {
            ...(typeof body.collectedAmount === 'number'
              ? { collectedAmount: body.collectedAmount }
              : {}),
            ...(typeof body.discountAmount === 'number'
              ? { discountAmount: body.discountAmount }
              : {}),
            paymentMethod: body.paymentMethod ?? 'cash',
            notes: body.notes,
          },
          actor
        );
        const current = await readConfigFromFirestore();
        const saved = { clinics: current.clinics, settings: current.settings, rooms: result.rooms };
        broadcastAdminEvent('config:updated', saved);
        if (result.treasuryEntry) {
          broadcastAdminEvent('treasury:created', { entry: result.treasuryEntry });
        }
        return res.json({
          room: result.room,
          ...saved,
          treasuryEntry: result.treasuryEntry,
        });
      } catch (err) {
        const msg = extractSafeErrorMessage(err, 'تعذر تحصيل رسوم الغرفة وتسجيلها بالخزنة.');
        const status = msg.includes('غير موجودة') ? 404 : 400;
        return res.status(status).json({ error: msg });
      }
    }
  );

  app.patch('/api/rooms/:id', requireAdminAuth, requireSettingsAuth, async (req, res) => {
    const { id } = req.params;
    const body = req.body as {
      roomNumber?: string;
      price?: number;
      isLocked?: boolean;
      isBooked?: boolean;
      notes?: string;
    };
    try {
      const beforeConfig = await readConfigFromFirestore();
      if (typeof body.roomNumber === 'string') {
        const cleanNum = body.roomNumber.trim();
        if (!cleanNum) {
          return res.status(400).json({ error: 'يرجى إدخال رقم الغرفة.' });
        }
        if (beforeConfig.rooms.some((r) => r.id !== id && r.roomNumber.trim() === cleanNum)) {
          return res.status(409).json({ error: `رقم الغرفة (${cleanNum}) مستخدم بالفعل لغرفة أخرى.` });
        }
      }

      const result = await updateRoomInFirestore(id, {
        ...(typeof body.roomNumber === 'string' ? { roomNumber: body.roomNumber } : {}),
        ...(body.price !== undefined ? { price: body.price } : {}),
        ...(typeof body.isLocked === 'boolean' ? { isLocked: body.isLocked } : {}),
        ...(typeof body.isBooked === 'boolean' ? { isBooked: body.isBooked } : {}),
        ...(typeof body.notes === 'string' ? { notes: body.notes } : {}),
      });
      const current = await readConfigFromFirestore();
      const saved = { clinics: current.clinics, settings: current.settings, rooms: result.rooms };
      broadcastAdminEvent('config:updated', saved);
      return res.json({
        room: result.room,
        ...saved,
      });
    } catch (err) {
      const msg = extractSafeErrorMessage(err, 'تعذر تحديث بيانات الغرفة.');
      return res.status(msg.includes('غير موجودة') ? 404 : 400).json({ error: msg });
    }
  });

  app.post('/api/rooms/reset', requireAdminAuth, requireSettingsAuth, async (_req, res) => {
    try {
      const rooms = await resetRoomsDefaultsInFirestore();
      const current = await readConfigFromFirestore();
      const saved = { clinics: current.clinics, settings: current.settings, rooms };
      broadcastAdminEvent('config:updated', saved);
      return res.json(saved);
    } catch (err) {
      return res
        .status(500)
        .json({ error: extractSafeErrorMessage(err, 'تعذر استعادة الغرف الافتراضية.') });
    }
  });

  app.put('/api/booking-lock', requireAdminAuth, async (req, res) => {
    if (!hasValidCsrfCheck(req)) {
      return res.status(403).json({ error: 'تعذر التحقق من مصدر الطلب.' });
    }
    const body = req.body as { locked?: unknown; message?: unknown };
    if (typeof body?.locked !== 'boolean') {
      return res.status(400).json({ error: 'يرجى تحديد حالة قفل صفحة الحجز.' });
    }
    const customMsg = typeof body.message === 'string' ? body.message : undefined;
    try {
      const saved = await saveBookingPageLockInFirestore(body.locked, customMsg);
      broadcastAdminEvent('config:updated', saved);
      broadcastPublicEvent('config:updated', saved);
      return res.json(saved);
    } catch (err) {
      return res
        .status(500)
        .json({ error: extractSafeErrorMessage(err, 'تعذر تحديث حالة قفل صفحة الحجز.') });
    }
  });

  app.put('/api/update-alert', requireAdminAuth, requireSettingsAuth, async (req, res) => {
    if (!hasValidCsrfCheck(req)) {
      return res.status(403).json({ error: 'تعذر التحقق من مصدر الطلب.' });
    }
    const body = req.body as { enabled?: unknown; message?: unknown; autoOnData?: unknown };
    if (typeof body?.enabled !== 'boolean') {
      return res.status(400).json({ error: 'يرجى تحديد حالة إظهار أو إخفاء رسالة التنبيه.' });
    }
    const customMsg = typeof body.message === 'string' ? body.message : undefined;
    const autoOnData = typeof body.autoOnData === 'boolean' ? body.autoOnData : undefined;
    try {
      const saved = await saveUpdateAlertInFirestore(body.enabled, customMsg, autoOnData);
      broadcastAdminEvent('config:updated', saved);
      broadcastPublicEvent('config:updated', { clinics: saved.clinics, settings: saved.settings });
      return res.json(saved);
    } catch (err) {
      return res
        .status(500)
        .json({ error: extractSafeErrorMessage(err, 'تعذر تحديث حالة رسالة تنبيه التحديث.') });
    }
  });

  app.put('/api/notices', requireAdminAuth, async (req, res) => {
    if (!hasValidCsrfCheck(req)) {
      return res.status(403).json({ error: 'تعذر التحقق من مصدر الطلب.' });
    }
    const body = req.body as { bookingNotices?: unknown };
    if (!Array.isArray(body?.bookingNotices)) {
      return res.status(400).json({ error: 'بيانات رسائل التنويه غير صالحة.' });
    }
    if (body.bookingNotices.length > 15) {
      return res.status(400).json({ error: 'الحد الأقصى لرسائل التنويه هو 15 بنداً.' });
    }
    const notices = body.bookingNotices as BookingNotice[];
    for (const item of notices) {
      const cleanText = typeof item?.text === 'string' ? item.text.trim() : '';
      if (cleanText.length < 2) {
        return res.status(400).json({ error: 'يرجى كتابة نص التنويه (حرفان على الأقل) لكل بند.' });
      }
    }

    try {
      const saved = await saveBookingNoticesInFirestore(notices);
      broadcastAdminEvent('config:updated', saved);
      broadcastPublicEvent('config:updated', saved);
      return res.json(saved);
    } catch (err) {
      return res
        .status(500)
        .json({ error: extractSafeErrorMessage(err, 'تعذر حفظ رسائل التنويه سحابياً.') });
    }
  });

  app.patch('/api/clinics/:id/lock', requireAdminAuth, requireSettingsAuth, async (req, res) => {
    const { id } = req.params;
    const { isClosed } = req.body as { isClosed?: boolean };
    if (typeof isClosed !== 'boolean') {
      return res.status(400).json({ error: 'يرجى تحديد حالة القفل المطلوبة.' });
    }
    try {
      const result = await toggleClinicLockInFirestore(id, isClosed);
      const saved = { clinics: result.clinics, settings: result.settings };
      broadcastAdminEvent('config:updated', saved);
      broadcastPublicEvent('config:updated', saved);
      return res.json(result);
    } catch (err) {
      return res
        .status(500)
        .json({ error: extractSafeErrorMessage(err, 'تعذر حفظ حالة قفل العيادة.') });
    }
  });

  app.post('/api/config/reset', requireAdminAuth, requireSettingsAuth, async (_req, res) => {
    try {
      const defaults = await resetDefaultsInFirestore();
      broadcastAdminEvent('config:updated', defaults);
      broadcastPublicEvent('config:updated', defaults);
      return res.json(defaults);
    } catch {
      return res.status(500).json({ error: 'تعذر استعادة الإعدادات الافتراضية.' });
    }
  });

  app.get('/api/availability', async (req, res) => {
    const clinicId = typeof req.query.clinicId === 'string' ? req.query.clinicId : '';
    const date = typeof req.query.date === 'string' ? req.query.date : '';
    try {
      const config = await readConfigFromFirestore();
      const clinic = config.clinics.find((c) => c.id === clinicId);
      const dailyLimit = clinic?.dailyLimit ?? 30;
      if (!clinicId || !date) {
        return res.json({
          bookedCount: 0,
          dailyLimit,
          remaining: dailyLimit,
          nextQueueNumber: 1,
          isFull: false,
          slotCounts: {},
        });
      }
      const { bookedCount, slotCounts, usedQueueNumbers } =
        await fetchDailySlotAvailabilityFromFirestore(clinicId, date);
      const nextQueueNumber =
        bookedCount >= dailyLimit
          ? 0
          : resolveNextQueueNumber(dailyLimit, usedQueueNumbers, bookedCount);
      return res.json({
        bookedCount,
        dailyLimit,
        remaining: Math.max(0, dailyLimit - bookedCount),
        nextQueueNumber,
        isFull: bookedCount >= dailyLimit,
        slotCounts,
      });
    } catch {
      return res.status(500).json({ error: 'تعذر التحقق من الأماكن المتاحة.' });
    }
  });

  app.get('/api/bookings/lookup/:ref', async (req, res) => {
    const clientIp = extractCleanClientIp(req);
    if (!checkAndIncrementRateLimit(lookupRateLimit, clientIp, 30, 10 * 60 * 1000)) {
      return res.status(429).json({
        error: 'تم إرسال عدد كبير من استعلامات التذاكر. يرجى الانتظار بضع دقائق ثم المحاولة مجدداً.',
      });
    }
    const ref = (req.params.ref ?? '').trim();
    if (!ref) {
      return res.status(400).json({ error: 'رقم المرجع غير صالح.' });
    }
    try {
      await runAutoCancelSweep();
      const match = await fetchBookingByRefFromFirestore(ref);
      if (!match) {
        return res.status(404).json({ error: 'لم يتم العثور على حجز بهذا الرقم المرجعي.' });
      }
      return res.json({ booking: toPublicBooking(match) });
    } catch {
      return res.status(500).json({ error: 'تعذر البحث عن التذكرة.' });
    }
  });

  app.get('/api/bookings/by-phone', async (req, res) => {
    const clientIp = extractCleanClientIp(req);
    if (!checkAndIncrementRateLimit(lookupRateLimit, clientIp, 30, 10 * 60 * 1000)) {
      return res.status(429).json({
        error: 'تم إرسال عدد كبير من طلبات الاستعلام. يرجى الانتظار بضع دقائق ثم المحاولة مجدداً.',
      });
    }
    const rawPhone = typeof req.query.phone === 'string' ? req.query.phone : '';
    const digits = rawPhone.replace(/[^\d]/g, '');
    if (digits.length < 8) {
      return res.status(400).json({
        error: 'يرجى إدخال رقم تليفون صحيح (8 أرقام على الأقل) للاستعلام.',
      });
    }
    try {
      await runAutoCancelSweep();
      const matches = await fetchBookingsByPhoneFromFirestore(digits);
      const visibleMatches = matches.filter(
        (b) => b.status !== 'completed' && b.receptionStage !== 'completed'
      );
      return res.json({ bookings: visibleMatches.map(toPublicBooking) });
    } catch {
      return res.status(500).json({ error: 'تعذر الاستعلام برقم التليفون.' });
    }
  });

  app.post('/api/bookings/cancel-by-phone', async (req, res) => {
    if (!hasValidCsrfCheck(req)) {
      return res.status(403).json({ error: 'تعذر التحقق من مصدر الطلب.' });
    }

    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    const now = Date.now();
    const rateEntry = cancelByPhoneRateLimit.get(clientIp);
    if (rateEntry && rateEntry.resetAt > now && rateEntry.count >= 20) {
      return res.status(429).json({
        error: 'تم إرسال عدد كبير من طلبات الإلغاء. يرجى الانتظار بضع دقائق ثم المحاولة مجدداً.',
      });
    }
    cancelByPhoneRateLimit.set(clientIp, {
      count: rateEntry && rateEntry.resetAt > now ? rateEntry.count + 1 : 1,
      resetAt: rateEntry && rateEntry.resetAt > now ? rateEntry.resetAt : now + 10 * 60 * 1000,
    });

    const { phone, bookingId, referenceCode, cancelReason } = (req.body ?? {}) as {
      phone?: string;
      bookingId?: string;
      referenceCode?: string;
      cancelReason?: string;
    };

    try {
      const updated = await cancelBookingByPhoneInFirestore(typeof phone === 'string' ? phone : '', {
        bookingId: typeof bookingId === 'string' ? bookingId : undefined,
        referenceCode: typeof referenceCode === 'string' ? referenceCode : undefined,
        cancelReason: typeof cancelReason === 'string' ? cancelReason : undefined,
      });
      broadcastAdminEvent('booking:updated', { booking: updated });
      broadcastPublicEvent('availability:changed', {
        clinicId: updated.clinicId,
        date: updated.date,
      });
      return res.json({ booking: toPublicBooking(updated) });
    } catch (err) {
      const msg = extractSafeErrorMessage(err, 'تعذر إلغاء الكشف برقم التليفون.');
      const statusCode = msg.includes('لم يتم العثور') ? 404 : msg.includes('بالفعل') ? 409 : 400;
      return res.status(statusCode).json({ error: msg });
    }
  });

  app.post('/api/bookings/public-confirm', async (req, res) => {
    if (!hasValidCsrfCheck(req)) {
      return res.status(403).json({ error: 'تعذر التحقق من مصدر الطلب.' });
    }

    const clientIp = extractCleanClientIp(req);
    if (!checkAndIncrementRateLimit(lookupRateLimit, clientIp, 30, 10 * 60 * 1000)) {
      return res.status(429).json({
        error: 'تم إرسال عدد كبير من الطلبات. يرجى الانتظار بضع دقائق ثم المحاولة مجدداً.',
      });
    }

    const { phone, bookingId, referenceCode } = (req.body ?? {}) as {
      phone?: string;
      bookingId?: string;
      referenceCode?: string;
    };

    try {
      const updated = await confirmBookingByPhoneInFirestore(typeof phone === 'string' ? phone : '', {
        bookingId: typeof bookingId === 'string' ? bookingId : undefined,
        referenceCode: typeof referenceCode === 'string' ? referenceCode : undefined,
      });
      broadcastAdminEvent('booking:updated', { booking: updated });
      return res.json({ booking: toPublicBooking(updated) });
    } catch (err) {
      const msg = extractSafeErrorMessage(err, 'تعذر تأكيد الموعد.');
      const statusCode = msg.includes('لم يتم العثور') ? 404 : msg.includes('بالفعل') || msg.includes('ملغي') ? 409 : 400;
      return res.status(statusCode).json({ error: msg });
    }
  });

  app.post('/api/bookings/public-reschedule', async (req, res) => {
    if (!hasValidCsrfCheck(req)) {
      return res.status(403).json({ error: 'تعذر التحقق من مصدر الطلب.' });
    }

    const clientIp = extractCleanClientIp(req);
    if (!checkAndIncrementRateLimit(lookupRateLimit, clientIp, 20, 10 * 60 * 1000)) {
      return res.status(429).json({
        error: 'تم إرسال عدد كبير من طلبات تعديل الموعد. يرجى الانتظار بضع دقائق ثم المحاولة مجدداً.',
      });
    }

    const { phone, bookingId, referenceCode, date } = (req.body ?? {}) as {
      phone?: string;
      bookingId?: string;
      referenceCode?: string;
      date?: string;
    };

    try {
      const updated = await rescheduleBookingByPhoneInFirestore(
        typeof phone === 'string' ? phone : '',
        typeof date === 'string' ? date : '',
        {
          bookingId: typeof bookingId === 'string' ? bookingId : undefined,
          referenceCode: typeof referenceCode === 'string' ? referenceCode : undefined,
        }
      );
      broadcastAdminEvent('booking:updated', { booking: updated });
      broadcastPublicEvent('availability:changed', {
        clinicId: updated.clinicId,
        date: updated.date,
      });
      return res.json({ booking: toPublicBooking(updated) });
    } catch (err) {
      const msg = extractSafeErrorMessage(err, 'تعذر تغيير الموعد.');
      const statusCode = msg.includes('لم يتم العثور') ? 404 : msg.includes('بالفعل') || msg.includes('ملغي') || msg.includes('اكتمل') ? 409 : 400;
      return res.status(statusCode).json({ error: msg });
    }
  });

  app.get('/api/bookings', requireAdminAuth, async (req, res) => {
    const statusFilter = typeof req.query.status === 'string' ? req.query.status : '';
    const clinicFilter = typeof req.query.clinicId === 'string' ? req.query.clinicId : '';
    const searchQuery = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';

    try {
      await runAutoCancelSweep();
      let bookings = await fetchAllBookingsFromFirestore();
      if (statusFilter && statusFilter !== 'all') {
        bookings = bookings.filter((b) => b.status === statusFilter);
      }
      if (clinicFilter && clinicFilter !== 'all') {
        bookings = bookings.filter((b) => b.clinicId === clinicFilter);
      }
      if (searchQuery) {
        bookings = bookings.filter(
          (b) =>
            b.patientName.toLowerCase().includes(searchQuery) ||
            b.patientPhone.toLowerCase().includes(searchQuery) ||
            (b.nationalId ?? '').toLowerCase().includes(searchQuery) ||
            (b.address ?? '').toLowerCase().includes(searchQuery) ||
            (b.medicalHistory ?? '').toLowerCase().includes(searchQuery) ||
            b.referenceCode.toLowerCase().includes(searchQuery) ||
            b.clinicName.toLowerCase().includes(searchQuery) ||
            (b.createdByName ?? '').toLowerCase().includes(searchQuery) ||
            (b.completedByName ?? '').toLowerCase().includes(searchQuery)
        );
      }
      return res.json({ bookings });
    } catch {
      return res.status(500).json({ error: 'تعذر تحميل سجل الحجوزات من قاعدة البيانات.' });
    }
  });

  app.post('/api/bookings', async (req, res) => {
    if (!hasValidCsrfCheck(req)) {
      return res.status(403).json({ error: 'تعذر التحقق من مصدر الطلب.' });
    }
    const payload = req.body as Partial<CreateBookingPayload>;
    try {
      const isPublicPortalRequest = payload?.bookingSource === 'public_portal';
      let actor: BookingAttributionActor = {
        id: 'patient',
        name: 'حجز إلكتروني (المريض)',
        role: 'patient',
      };

      if (!isPublicPortalRequest) {
        const verified = await resolveAuthenticatedSession(req);
        if (!verified) {
          return res.status(401).json({
            error: 'يجب تسجيل الدخول أولاً لإضافة حجز من لوحة التحكم.',
          });
        }
        const permissions = await getCachedRolePermissions();
        if (!hasActorPermission(verified.actor, 'createBooking', permissions)) {
          return res.status(403).json({
            error: 'إضافة الحجوزات غير متاحة لهذا الدور حسب الصلاحيات المحددة في الإعدادات.',
          });
        }
        actor = {
          id: verified.actor.editorId || 'admin',
          name: verified.actor.name,
          role: verified.actor.role,
        };
      } else {
        const clientIp = extractCleanClientIp(req);
        if (!checkAndIncrementRateLimit(publicBookingRateLimit, clientIp, 25, 10 * 60 * 1000)) {
          return res.status(429).json({
            error: 'تم إرسال عدد كبير من طلبات الحجز. يرجى الانتظار بضع دقائق ثم المحاولة مجدداً.',
          });
        }
      }

      const newBooking = await createBookingInFirestore(payload, actor);
      broadcastAdminEvent('booking:created', { booking: newBooking });
      broadcastPublicEvent('availability:changed', {
        clinicId: newBooking.clinicId,
        date: newBooking.date,
      });
      return res
        .status(201)
        .json({ booking: isPublicPortalRequest ? toPublicBooking(newBooking) : newBooking });
    } catch (err) {
      const msg = extractSafeErrorMessage(err, 'تعذر حفظ الحجز.');
      const status = msg.includes('مغلقة') ? 403 : msg.includes('اكتمل') ? 409 : 400;
      return res.status(status).json({ error: msg });
    }
  });

  app.patch('/api/bookings/:id', requireAdminAuth, async (req, res) => {
    const { id } = req.params;
    const {
      status,
      receptionStage,
      date,
      timeSlot,
      paidAmount,
      discountAmount,
      paymentNotes,
      paymentMethod,
    } = req.body as {
      status?: BookingStatus;
      receptionStage?: ReceptionVisitStage;
      date?: string;
      timeSlot?: string;
      paidAmount?: number;
      discountAmount?: number;
      paymentNotes?: string;
      paymentMethod?: TreasuryPaymentMethod;
    };

    const session = requestAuthSessions.get(req);
    if (session) {
      const permissions = await getCachedRolePermissions();
      if (status === 'cancelled' && !hasActorPermission(session.actor, 'cancelOrDeleteBooking', permissions)) {
        return res.status(403).json({
          error: 'إلغاء الحجوزات غير متاح لهذا الدور حسب الصلاحيات.',
        });
      }
      if (
        paidAmount !== undefined ||
        discountAmount !== undefined ||
        paymentNotes !== undefined ||
        paymentMethod !== undefined
      ) {
        const isAccountingAllowed =
          session.actor.role !== 'editor' &&
          (!session.actor.stationLocked || session.actor.stationRole === 'accounting') &&
          hasActorPermission(session.actor, 'viewAccounting', permissions);
        if (!isAccountingAllowed) {
          return res.status(403).json({
            error: 'تسجيل وتعديل التحصيل المالي والخصم متاح فقط من خلال شاشة الحسابات والخزنة.',
          });
        }
      }
      if (
        (status === 'completed' || receptionStage === 'completed') &&
        paidAmount === undefined &&
        discountAmount === undefined &&
        paymentNotes === undefined &&
        !hasActorPermission(session.actor, 'completeVisit', permissions)
      ) {
        return res.status(403).json({
          error: 'إتمام الكشف الطبي غير متاح لهذا الدور حسب الصلاحيات.',
        });
      }
    }

    const actor: BookingAttributionActor | undefined = session
      ? {
          id: session.actor.editorId || 'admin',
          name: session.actor.name,
          role: session.actor.role,
        }
      : undefined;

    try {
      const existingBooking =
        paidAmount !== undefined ? await fetchBookingByIdFromFirestore(id) : null;

      const updated = await updateBookingInFirestore(
        id,
        {
          status,
          receptionStage,
          date,
          timeSlot,
          paidAmount,
          discountAmount,
          paymentNotes,
        },
        actor
      );

      let treasuryEntry = null;
      if (paidAmount !== undefined) {
        const prevPaid = existingBooking?.paidAmount ?? 0;
        const nextPaid = updated.paidAmount ?? 0;
        const delta = Math.round((nextPaid - prevPaid) * 100) / 100;
        const resolvedMethod: TreasuryPaymentMethod =
          paymentMethod === 'transfer' || paymentMethod === 'card' ? paymentMethod : 'cash';

        if (delta > 0) {
          const discountNote =
            (updated.discountAmount ?? 0) > 0 ? ` · خصم ${updated.discountAmount} ج.م` : '';
          treasuryEntry = await createTreasuryEntryInFirestore(
            {
              type: 'income',
              category: 'كشوفات العيادات',
              title: `تحصيل كشف ${updated.clinicName} - ${updated.patientName}`,
              amount: delta,
              paymentMethod: resolvedMethod,
              date: getCairoTodayIso(),
              recipient: updated.patientName,
              notes:
                (typeof paymentNotes === 'string' && paymentNotes.trim()
                  ? `${paymentNotes.trim()} · `
                  : '') +
                `مرجع: ${updated.referenceCode} · ${updated.visitType}${discountNote}`,
            },
            actor ? { id: actor.id, name: actor.name } : undefined
          );
          broadcastAdminEvent('treasury:created', { entry: treasuryEntry });
        } else if (delta < 0) {
          treasuryEntry = await createTreasuryEntryInFirestore(
            {
              type: 'expense',
              category: 'تسوية / استرداد كشف عيادة',
              title: `تسوية تحصيل كشف ${updated.clinicName} - ${updated.patientName}`,
              amount: Math.abs(delta),
              paymentMethod: resolvedMethod,
              date: getCairoTodayIso(),
              recipient: updated.patientName,
              notes:
                (typeof paymentNotes === 'string' && paymentNotes.trim()
                  ? `${paymentNotes.trim()} · `
                  : '') + `تعديل التحصيل (${prevPaid} ← ${nextPaid}) · مرجع: ${updated.referenceCode}`,
            },
            actor ? { id: actor.id, name: actor.name } : undefined
          );
          broadcastAdminEvent('treasury:created', { entry: treasuryEntry });
        }
      }

      broadcastAdminEvent('booking:updated', { booking: updated });
      broadcastPublicEvent('availability:changed', {
        clinicId: updated.clinicId,
        date: updated.date,
      });
      return res.json({ booking: updated, treasuryEntry });
    } catch (err) {
      const msg = extractSafeErrorMessage(err, 'تعذر تحديث الحجز.');
      const statusCode = msg.includes('لم يتم العثور') ? 404 : msg.includes('اكتمل') ? 409 : 400;
      return res.status(statusCode).json({ error: msg });
    }
  });

  app.delete('/api/bookings', requireAdminAuth, requireSettingsAuth, async (_req, res) => {
    try {
      await clearAllBookingsInFirestore();
      broadcastAdminEvent('bookings:cleared', {});
      broadcastPublicEvent('availability:changed', {});
      return res.json({ ok: true });
    } catch {
      return res.status(500).json({ error: 'تعذر مسح سجل الحجوزات.' });
    }
  });

  app.delete(
    '/api/bookings/:id',
    requireAdminAuth,
    requirePermission('cancelOrDeleteBooking', 'حذف أو إلغاء الحجوزات غير متاح لهذا الدور حسب الصلاحيات.'),
    async (req, res) => {
      const { id } = req.params;
      try {
        const removed = await deleteBookingInFirestore(id);
        if (!removed) {
          return res.status(404).json({ error: 'الحجز غير موجود.' });
        }
        broadcastAdminEvent('booking:deleted', { id });
        broadcastPublicEvent('availability:changed', {
          clinicId: removed.clinicId,
          date: removed.date,
        });
        return res.json({ ok: true });
      } catch {
        return res.status(500).json({ error: 'تعذر حذف الحجز.' });
      }
    }
  );

  app.post('/api/inquiries', async (req, res) => {
    if (!hasValidCsrfCheck(req)) {
      return res.status(403).json({ error: 'تعذر التحقق من مصدر الطلب.' });
    }

    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    const now = Date.now();
    const rateEntry = inquiryRateLimit.get(clientIp);
    if (rateEntry && rateEntry.resetAt > now && rateEntry.count >= 15) {
      return res.status(429).json({
        error: 'تم إرسال عدد كبير من الطلبات. يرجى الانتظار بضع دقائق ثم المحاولة مجدداً.',
      });
    }
    inquiryRateLimit.set(clientIp, {
      count: rateEntry && rateEntry.resetAt > now ? rateEntry.count + 1 : 1,
      resetAt: rateEntry && rateEntry.resetAt > now ? rateEntry.resetAt : now + 10 * 60 * 1000,
    });

    const payload = req.body as Partial<CreateInquiryPayload>;
    if (payload?.inquirySource === 'staff_app') {
      return res.status(403).json({
        error: 'تقديم الشكاوى والاستفسارات متاح من صفحة الحجز فقط.',
      });
    }
    try {
      const created = await createInquiryInFirestore(payload);
      broadcastAdminEvent('inquiry:created', { inquiry: created });
      return res.status(201).json({ inquiry: toPublicInquiry(created) });
    } catch (err) {
      return res
        .status(400)
        .json({ error: extractSafeErrorMessage(err, 'تعذر إرسال الشكوى أو الاستفسار.') });
    }
  });

  app.get('/api/inquiries/lookup', async (req, res) => {
    const clientIp = extractCleanClientIp(req);
    if (!checkAndIncrementRateLimit(lookupRateLimit, clientIp, 30, 10 * 60 * 1000)) {
      return res.status(429).json({
        error: 'تم إرسال عدد كبير من استعلامات المتابعة. يرجى الانتظار بضع دقائق ثم المحاولة مجدداً.',
      });
    }
    const ref = typeof req.query.ref === 'string' ? req.query.ref.trim() : '';
    const phone = typeof req.query.phone === 'string' ? req.query.phone.trim() : '';
    if (!ref || !phone) {
      return res.status(400).json({
        error: 'يرجى إدخال كود المتابعة ورقم التليفون للتحقق.',
      });
    }
    try {
      const match = await lookupInquiryByRefAndPhoneFromFirestore(ref, phone);
      if (!match) {
        return res.status(404).json({
          error: 'لم يتم العثور على شكوى أو استفسار مطابق لكود المتابعة ورقم التليفون.',
        });
      }
      return res.json({ inquiry: toPublicInquiry(match) });
    } catch (err) {
      return res
        .status(400)
        .json({ error: extractSafeErrorMessage(err, 'تعذر البحث عن الشكوى أو الاستفسار.') });
    }
  });

  app.get('/api/inquiries', requireAdminAuth, async (req, res) => {
    const statusFilter = typeof req.query.status === 'string' ? req.query.status : '';
    const typeFilter = typeof req.query.type === 'string' ? req.query.type : '';
    const searchQuery = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';

    try {
      let inquiries = await fetchAllInquiriesFromFirestore();
      if (statusFilter && statusFilter !== 'all') {
        inquiries = inquiries.filter((i) => i.status === statusFilter);
      }
      if (typeFilter && typeFilter !== 'all') {
        inquiries = inquiries.filter((i) => i.type === typeFilter);
      }
      if (searchQuery) {
        inquiries = inquiries.filter(
          (i) =>
            i.senderName.toLowerCase().includes(searchQuery) ||
            i.senderPhone.toLowerCase().includes(searchQuery) ||
            i.referenceCode.toLowerCase().includes(searchQuery) ||
            i.subject.toLowerCase().includes(searchQuery) ||
            i.message.toLowerCase().includes(searchQuery) ||
            (i.clinicName ?? '').toLowerCase().includes(searchQuery) ||
            (i.repliedByName ?? '').toLowerCase().includes(searchQuery)
        );
      }
      return res.json({ inquiries });
    } catch {
      return res.status(500).json({ error: 'تعذر تحميل الشكاوى والاستفسارات.' });
    }
  });

  app.patch(
    '/api/inquiries/:id',
    requireAdminAuth,
    requirePermission('manageComplaints', 'متابعة والرد على الشكاوى غير متاح لهذا الدور حسب الصلاحيات.'),
    async (req, res) => {
      const { id } = req.params;
      const { status, adminReply } = req.body as {
        status?: InquiryStatus;
        adminReply?: string;
      };
      const session = requestAuthSessions.get(req);
      const replyActor = session
        ? {
            id: session.actor.editorId || 'admin',
            name: session.actor.name,
          }
        : undefined;

      try {
        const updated = await updateInquiryInFirestore(id, { status, adminReply }, replyActor);
        broadcastAdminEvent('inquiry:updated', { inquiry: updated });
        return res.json({ inquiry: updated });
      } catch (err) {
        const msg = extractSafeErrorMessage(err, 'تعذر تحديث الشكوى أو الاستفسار.');
        return res.status(msg.includes('لم يتم العثور') ? 404 : 400).json({ error: msg });
      }
    }
  );

  app.delete(
    '/api/inquiries/:id',
    requireAdminAuth,
    requirePermission('manageComplaints', 'حذف الشكاوى غير متاح لهذا الدور حسب الصلاحيات.'),
    async (req, res) => {
      const { id } = req.params;
      try {
        const removed = await deleteInquiryInFirestore(id);
        if (!removed) {
          return res.status(404).json({ error: 'الشكوى أو الاستفسار غير موجود.' });
        }
        broadcastAdminEvent('inquiry:deleted', { id });
        return res.json({ ok: true });
      } catch {
        return res.status(500).json({ error: 'تعذر حذف الشكوى أو الاستفسار.' });
      }
    }
  );

  /* ==================== Role Permissions Routes ==================== */

  app.get('/api/permissions', requireAdminAuth, async (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    try {
      const rolePermissions = await getCachedRolePermissions(true);
      return res.json({ rolePermissions });
    } catch {
      return res.status(500).json({ error: 'تعذر تحميل مصفوفة الصلاحيات.' });
    }
  });

  app.put('/api/permissions', requireAdminAuth, requireSettingsAuth, async (req, res) => {
    const session = requestAuthSessions.get(req);
    if (!session || session.actor.role !== 'admin' || session.actor.stationLocked) {
      return res.status(403).json({
        error: 'تعديل صلاحيات المستخدمين متاح لحساب الإدارة الرئيسي فقط.',
      });
    }
    const body = (req.body ?? {}) as { rolePermissions?: unknown };
    if (!body.rolePermissions || typeof body.rolePermissions !== 'object') {
      return res.status(400).json({ error: 'بيانات مصفوفة الصلاحيات غير صالحة.' });
    }
    try {
      const sanitized = sanitizeRolePermissionsMap(body.rolePermissions);
      const saved = await saveRolePermissionsInFirestore(sanitized, session.actor.name);
      cachedRolePermissions = saved;
      broadcastAdminEvent('permissions:updated', { rolePermissions: saved });
      return res.json({ rolePermissions: saved });
    } catch (err) {
      return res
        .status(500)
        .json({ error: extractSafeErrorMessage(err, 'تعذر حفظ صلاحيات المستخدمين.') });
    }
  });

  /* ==================== Medical Inventory Routes ==================== */

  app.get(
    '/api/inventory',
    requireAdminAuth,
    requireExteriorStation(
      ['inventory'],
      'فتح المخزون والمستلزمات متاح فقط عند تسجيل الدخول كـ (المخزن) من شاشة الدخول الرئيسية.'
    ),
    requirePermission('viewInventory', 'عرض المخزون والمستلزمات الطبية غير متاح لهذا الدور حسب الصلاحيات.'),
    async (_req, res) => {
      res.setHeader('Cache-Control', 'no-store');
      try {
        const items = await fetchAllInventoryFromFirestore();
        return res.json({ items });
      } catch {
        return res.status(500).json({ error: 'تعذر تحميل قائمة المخزون والمستلزمات الطبية.' });
      }
    }
  );

  app.post(
    '/api/inventory',
    requireAdminAuth,
    requireExteriorStation(
      ['inventory'],
      'إدارة المخزون والمستلزمات متاحة فقط عند تسجيل الدخول كـ (المخزن) من شاشة الدخول الرئيسية.'
    ),
    requirePermission('manageInventory', 'إضافة أو تعديل المخزون غير متاح لهذا الدور حسب الصلاحيات.'),
    async (req, res) => {
      const session = requestAuthSessions.get(req);
      const payload = (req.body ?? {}) as Partial<CreateInventoryItemPayload>;
      try {
        const created = await createInventoryItemInFirestore(payload, session?.actor.name);
        broadcastAdminEvent('inventory:created', { item: created });
        return res.status(201).json({ item: created });
      } catch (err) {
        return res
          .status(400)
          .json({ error: extractSafeErrorMessage(err, 'تعذر إضافة الصنف إلى المخزون.') });
      }
    }
  );

  app.patch(
    '/api/inventory/:id',
    requireAdminAuth,
    requireExteriorStation(
      ['inventory'],
      'تعديل المخزون والمستلزمات متاح فقط عند تسجيل الدخول كـ (المخزن) من شاشة الدخول الرئيسية.'
    ),
    requirePermission('manageInventory', 'تعديل بيانات المخزون غير متاح لهذا الدور حسب الصلاحيات.'),
    async (req, res) => {
      const session = requestAuthSessions.get(req);
      const { id } = req.params;
      const payload = (req.body ?? {}) as Partial<CreateInventoryItemPayload> & {
        lastMovementNote?: string;
      };
      try {
        const updated = await updateInventoryItemInFirestore(id, payload, session?.actor.name);
        broadcastAdminEvent('inventory:updated', { item: updated });
        return res.json({ item: updated });
      } catch (err) {
        const msg = extractSafeErrorMessage(err, 'تعذر تحديث صنف المخزون.');
        return res.status(msg.includes('غير موجود') ? 404 : 400).json({ error: msg });
      }
    }
  );

  app.post(
    '/api/inventory/:id/adjust',
    requireAdminAuth,
    requireExteriorStation(
      ['inventory'],
      'حركة المخزون والمستلزمات متاحة فقط عند تسجيل الدخول كـ (المخزن) من شاشة الدخول الرئيسية.'
    ),
    requirePermission('manageInventory', 'تسجيل حركة وارد أو منصرف للمخزون غير متاح لهذا الدور حسب الصلاحيات.'),
    async (req, res) => {
      const session = requestAuthSessions.get(req);
      const { id } = req.params;
      const body = (req.body ?? {}) as { delta?: number; note?: string };
      try {
        const updated = await adjustInventoryQuantityInFirestore(
          id,
          Number(body.delta),
          typeof body.note === 'string' ? body.note : undefined,
          session?.actor.name
        );
        broadcastAdminEvent('inventory:updated', { item: updated });
        return res.json({ item: updated });
      } catch (err) {
        const msg = extractSafeErrorMessage(err, 'تعذر تسجيل حركة المخزون.');
        return res.status(msg.includes('غير موجود') ? 404 : 400).json({ error: msg });
      }
    }
  );

  app.delete(
    '/api/inventory/:id',
    requireAdminAuth,
    requireExteriorStation(
      ['inventory'],
      'حذف أصناف المخزون متاح فقط عند تسجيل الدخول كـ (المخزن) من شاشة الدخول الرئيسية.'
    ),
    requirePermission('manageInventory', 'حذف أصناف المخزون غير متاح لهذا الدور حسب الصلاحيات.'),
    async (req, res) => {
      const { id } = req.params;
      try {
        const removed = await deleteInventoryItemInFirestore(id);
        if (!removed) {
          return res.status(404).json({ error: 'الصنف المطلوب غير موجود.' });
        }
        broadcastAdminEvent('inventory:deleted', { id });
        return res.json({ ok: true });
      } catch {
        return res.status(500).json({ error: 'تعذر حذف الصنف من المخزون.' });
      }
    }
  );

  /* ==================== Treasury & Expenses Routes ==================== */

  app.get(
    '/api/treasury',
    requireAdminAuth,
    requireExteriorStation(
      ['accounting'],
      'فتح الحسابات والخزنة متاح فقط عند تسجيل الدخول كـ (الحسابات) من شاشة الدخول الرئيسية.'
    ),
    requirePermission('manageTreasury', 'متابعة الخزنة والمصروفات غير متاح لهذا الدور حسب الصلاحيات.'),
    async (_req, res) => {
      res.setHeader('Cache-Control', 'no-store');
      try {
        const entries = await fetchAllTreasuryEntriesFromFirestore();
        return res.json({ entries });
      } catch {
        return res.status(500).json({ error: 'تعذر تحميل سجل الخزنة والمصروفات.' });
      }
    }
  );

  app.post(
    '/api/treasury',
    requireAdminAuth,
    requireExteriorStation(
      ['accounting'],
      'تسجيل حركات الخزنة والمصروفات متاح فقط عند تسجيل الدخول كـ (الحسابات) من شاشة الدخول الرئيسية.'
    ),
    requirePermission('manageTreasury', 'تسجيل حركات الخزنة والمصروفات غير متاح لهذا الدور حسب الصلاحيات.'),
    async (req, res) => {
      const session = requestAuthSessions.get(req);
      const payload = (req.body ?? {}) as Partial<CreateTreasuryEntryPayload>;
      const actor = session
        ? { id: session.actor.editorId || 'admin', name: session.actor.name }
        : undefined;
      try {
        const created = await createTreasuryEntryInFirestore(payload, actor);
        broadcastAdminEvent('treasury:created', { entry: created });
        return res.status(201).json({ entry: created });
      } catch (err) {
        return res
          .status(400)
          .json({ error: extractSafeErrorMessage(err, 'تعذر تسجيل الحركة المالية في الخزنة.') });
      }
    }
  );

  app.delete(
    '/api/treasury/:id',
    requireAdminAuth,
    requireExteriorStation(
      ['accounting'],
      'حذف قيود الخزنة والمصروفات متاح فقط عند تسجيل الدخول كـ (الحسابات) من شاشة الدخول الرئيسية.'
    ),
    requirePermission('manageTreasury', 'حذف قيود الخزنة والمصروفات غير متاح لهذا الدور حسب الصلاحيات.'),
    async (req, res) => {
      const { id } = req.params;
      try {
        const removed = await deleteTreasuryEntryInFirestore(id);
        if (!removed) {
          return res.status(404).json({ error: 'القيد المالي غير موجود.' });
        }
        broadcastAdminEvent('treasury:deleted', { id });
        return res.json({ ok: true });
      } catch {
        return res.status(500).json({ error: 'تعذر حذف القيد من سجل الخزنة.' });
      }
    }
  );

  /* ==================== System Updates & Institution Requirements Routes ==================== */

  app.get('/api/system/version', (_req, res) => {
    return res.json({
      version: APP_VERSION,
      releaseDate: APP_RELEASE_DATE,
      buildId: SERVER_BUILD_ID,
      serverTime: new Date().toISOString(),
      releases: SYSTEM_RELEASES,
      uptimeSeconds: Math.floor(process.uptime()),
    });
  });

  app.post('/api/system/broadcast-refresh', requireAdminAuth, requireSettingsAuth, (req, res) => {
    const session = requestAuthSessions.get(req);
    const body = (req.body ?? {}) as { message?: string };
    const cleanMessage =
      typeof body.message === 'string' && body.message.trim()
        ? body.message.trim().slice(0, 240)
        : `يتوفر تحديث للنظام (الإصدار ${APP_VERSION}) — يرجى تحديث الصفحة لتطبيق التحسينات الجديدة.`;

    const payload = {
      version: APP_VERSION,
      buildId: SERVER_BUILD_ID,
      message: cleanMessage,
      triggeredBy: session?.actor.name ?? 'الإدارة',
      triggeredAt: new Date().toISOString(),
    };
    broadcastAdminEvent('system:update-available', payload);
    broadcastPublicEvent('system:update-available', {
      version: APP_VERSION,
      buildId: SERVER_BUILD_ID,
      triggeredAt: payload.triggeredAt,
    });
    return res.json({ ok: true, ...payload });
  });

  app.get('/api/system/requirements', requireAdminAuth, requireSettingsAuth, async (_req, res) => {
    try {
      const requirements = await fetchAllSystemRequirementsFromFirestore();
      return res.json({ requirements });
    } catch {
      return res.status(500).json({ error: 'تعذر تحميل سجل متطلبات وتطويرات المؤسسة.' });
    }
  });

  app.post('/api/system/requirements', requireAdminAuth, requireSettingsAuth, async (req, res) => {
    const session = requestAuthSessions.get(req);
    const payload = (req.body ?? {}) as Partial<CreateSystemRequirementPayload>;
    try {
      const created = await createSystemRequirementInFirestore(payload, session?.actor.name);
      broadcastAdminEvent('system:requirements-updated', { action: 'created', requirement: created });
      return res.status(201).json({ requirement: created });
    } catch (err) {
      return res
        .status(400)
        .json({ error: extractSafeErrorMessage(err, 'تعذر إضافة المتطلب التطويري.') });
    }
  });

  app.patch(
    '/api/system/requirements/:id',
    requireAdminAuth,
    requireSettingsAuth,
    async (req, res) => {
      const { id } = req.params;
      const payload = (req.body ?? {}) as UpdateSystemRequirementPayload;
      try {
        const updated = await updateSystemRequirementInFirestore(id, payload);
        broadcastAdminEvent('system:requirements-updated', {
          action: 'updated',
          requirement: updated,
        });
        return res.json({ requirement: updated });
      } catch (err) {
        const msg = extractSafeErrorMessage(err, 'تعذر تحديث حالة المتطلب التطويري.');
        return res.status(msg.includes('لم يتم العثور') ? 404 : 400).json({ error: msg });
      }
    }
  );

  app.delete(
    '/api/system/requirements/:id',
    requireAdminAuth,
    requireSettingsAuth,
    async (req, res) => {
      const { id } = req.params;
      try {
        const removed = await deleteSystemRequirementInFirestore(id);
        if (!removed) {
          return res.status(404).json({ error: 'المتطلب غير موجود.' });
        }
        broadcastAdminEvent('system:requirements-updated', { action: 'deleted', id });
        return res.json({ ok: true });
      } catch {
        return res.status(500).json({ error: 'تعذر حذف المتطلب التطويري.' });
      }
    }
  );

  /* ==================== Workspace Operations Modules Routes ==================== */

  app.get('/api/workspace-records', requireAdminAuth, async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const session = requestAuthSessions.get(req);
    const kindParam = typeof req.query.kind === 'string' ? req.query.kind.trim() : '';
    const validKind =
      kindParam === 'doctor' ||
      kindParam === 'employee' ||
      kindParam === 'medication' ||
      kindParam === 'lab_order' ||
      kindParam === 'due_entry' ||
      kindParam === 'branch' ||
      kindParam === 'partner_lab'
        ? (kindParam as WorkspaceRecordKind)
        : undefined;
    const labRestricted =
      session?.actor.role === 'editor' ||
      (Boolean(session?.actor.stationLocked) &&
        session?.actor.stationRole !== 'lab' &&
        session?.actor.stationRole !== 'accounting');
    if (validKind === 'lab_order' && labRestricted) {
      return res.status(403).json({
        error:
          session?.actor.role === 'editor'
            ? 'قسم المعمل مقفول لحساب المحرر. الدخول متاح فقط للإدارة أو محطة المعمل.'
            : 'فتح قسم المعمل متاح فقط عند تسجيل الدخول كـ (المعمل) أو الإدارة.',
      });
    }
    try {
      const records = await fetchAllWorkspaceRecordsFromFirestore(validKind);
      const filteredRecords = labRestricted
        ? records.filter((r) => r.kind !== 'lab_order')
        : records;
      return res.json({ records: filteredRecords });
    } catch {
      return res.status(500).json({ error: 'تعذر تحميل بيانات القسم.' });
    }
  });

  app.post('/api/workspace-records', requireAdminAuth, async (req, res) => {
    const session = requestAuthSessions.get(req);
    const payload = (req.body ?? {}) as Partial<CreateWorkspaceRecordPayload>;
    if (
      payload.kind === 'lab_order' &&
      (session?.actor.role === 'editor' ||
        (Boolean(session?.actor.stationLocked) && session?.actor.stationRole !== 'lab'))
    ) {
      return res.status(403).json({
        error:
          session?.actor.role === 'editor'
            ? 'قسم المعمل مقفول لحساب الاستقبال. الدخول متاح فقط للإدارة أو محطة المعمل.'
            : 'إدارة طلبات المعمل متاحة فقط عند تسجيل الدخول كـ (المعمل) أو الإدارة.',
      });
    }
    try {
      const normalizedPayload: Partial<CreateWorkspaceRecordPayload> = { ...payload };
      if (normalizedPayload.kind === 'lab_order' || normalizedPayload.kind === 'due_entry') {
        normalizedPayload.paidAmount = 0;
        delete normalizedPayload.paymentMethod;
      }

      const created = await createWorkspaceRecordInFirestore(normalizedPayload, session?.actor.name);
      broadcastAdminEvent('workspace:records-updated', { action: 'created', record: created });

      return res.status(201).json({
        record: created,
      });
    } catch (err) {
      return res
        .status(400)
        .json({ error: extractSafeErrorMessage(err, 'تعذر حفظ السجل الجديد.') });
    }
  });

  app.patch('/api/workspace-records/:id', requireAdminAuth, async (req, res) => {
    const { id } = req.params;
    const session = requestAuthSessions.get(req);
    const payload = (req.body ?? {}) as UpdateWorkspaceRecordPayload;
    try {
      const existing = await fetchWorkspaceRecordByIdFromFirestore(id);
      if (!existing) {
        return res.status(404).json({ error: 'لم يتم العثور على السجل المطلوب.' });
      }
      if (
        existing.kind === 'lab_order' &&
        (session?.actor.role === 'editor' ||
          (Boolean(session?.actor.stationLocked) &&
            session?.actor.stationRole !== 'lab' &&
            session?.actor.stationRole !== 'accounting'))
      ) {
        return res.status(403).json({
          error:
            session?.actor.role === 'editor'
              ? 'قسم المعمل مقفول لحساب الاستقبال. الدخول متاح فقط للإدارة أو محطة المعمل.'
              : 'تعديل طلبات المعمل متاح فقط عند تسجيل الدخول كـ (المعمل) أو الإدارة.',
        });
      }

      const nextPayload: UpdateWorkspaceRecordPayload = { ...payload };
      if (existing.kind === 'lab_order' || existing.kind === 'due_entry') {
        delete nextPayload.paidAmount;
        delete nextPayload.paymentMethod;
        if (nextPayload.discountAmount !== undefined) {
          const permissions = await getCachedRolePermissions();
          const canDiscount =
            session &&
            session.actor.role !== 'editor' &&
            (!session.actor.stationLocked || session.actor.stationRole === 'accounting') &&
            hasActorPermission(session.actor, 'viewAccounting', permissions);
          if (!canDiscount) {
            return res.status(403).json({
              error: 'تعديل الخصم على الوصل متاح فقط من خلال شاشة الحسابات والخزنة.',
            });
          }
        }
      }

      const updated = await updateWorkspaceRecordInFirestore(id, nextPayload);
      broadcastAdminEvent('workspace:records-updated', { action: 'updated', record: updated });

      return res.json({
        record: updated,
      });
    } catch (err) {
      const msg = extractSafeErrorMessage(err, 'تعذر تحديث بيانات السجل.');
      return res.status(msg.includes('لم يتم العثور') ? 404 : 400).json({ error: msg });
    }
  });

  app.post('/api/workspace-records/:id/deliver', requireAdminAuth, async (req, res) => {
    const { id } = req.params;
    const session = requestAuthSessions.get(req);
    if (
      session?.actor.role === 'editor' ||
      (Boolean(session?.actor.stationLocked) && session?.actor.stationRole !== 'lab')
    ) {
      return res.status(403).json({
        error:
          session?.actor.role === 'editor'
            ? 'قسم المعمل مقفول لحساب الاستقبال. الدخول متاح فقط للإدارة أو محطة المعمل.'
            : 'تسليم نتائج المعمل متاح فقط عند تسجيل الدخول كـ (المعمل) أو الإدارة.',
      });
    }
    try {
      const target = await fetchWorkspaceRecordByIdFromFirestore(id);
      if (!target) {
        return res.status(404).json({ error: 'طلب التحليل المطلوب غير موجود.' });
      }
      if (target.kind !== 'lab_order') {
        return res.status(400).json({ error: 'تسليم النتيجة متاح لطلبات المعمل فقط.' });
      }

      const updated = await updateWorkspaceRecordInFirestore(id, {
        status: 'delivered',
      });

      broadcastAdminEvent('workspace:records-updated', { action: 'updated', record: updated });
      return res.json({
        record: updated,
      });
    } catch (err) {
      return res
        .status(400)
        .json({ error: extractSafeErrorMessage(err, 'تعذر تسليم نتيجة التحليل.') });
    }
  });

  app.post(
    '/api/workspace-records/:id/collect',
    requireAdminAuth,
    requireExteriorStation(
      ['accounting'],
      'تحصيل وتأكيد دفع المعمل والمستحقات متاح حصرياً من خلال شاشة الحسابات والخزنة.'
    ),
    requirePermission('viewAccounting', 'التحصيل المالي غير متاح لهذا الدور حسب الصلاحيات.'),
    async (req, res) => {
      const { id } = req.params;
      const session = requestAuthSessions.get(req);
      const actor = session
        ? { id: session.actor.editorId || 'admin', name: session.actor.name }
        : undefined;
      const body = (req.body ?? {}) as {
        collectedAmount?: number;
        discountAmount?: number;
        paymentMethod?: TreasuryPaymentMethod;
        notes?: string;
      };
      try {
        const all = await fetchAllWorkspaceRecordsFromFirestore();
        const target = all.find((r) => r.id === id);
        if (!target) {
          return res.status(404).json({ error: 'السجل المطلوب غير موجود.' });
        }
        const totalAmount = target.amount ?? 0;
        const prevPaid = target.paidAmount ?? 0;
        const prevDiscount = target.discountAmount ?? 0;
        const discountProvided = typeof body.discountAmount === 'number';
        const nextDiscount = discountProvided
          ? Math.max(0, Math.round(body.discountAmount! * 100) / 100)
          : prevDiscount;
        if (nextDiscount > 10000000) {
          return res.status(400).json({ error: 'قيمة الخصم المدخلة غير صالحة.' });
        }

        const netAmount = Math.max(0, Math.round((totalAmount - nextDiscount) * 100) / 100);
        const remaining = Math.max(0, Math.round((netAmount - prevPaid) * 100) / 100);
        const collectAmount =
          typeof body.collectedAmount === 'number'
            ? Math.max(0, Math.round(body.collectedAmount * 100) / 100)
            : remaining;
        const discountChanged = discountProvided && Math.abs(nextDiscount - prevDiscount) > 0.001;
        if (collectAmount <= 0 && !discountChanged) {
          return res.status(400).json({ error: 'لا يوجد مبلغ متبقي للتحصيل في هذا السجل.' });
        }
        const nextPaid = Math.round((prevPaid + collectAmount) * 100) / 100;
        const nextStatus = nextPaid >= netAmount && netAmount > 0 ? 'paid' : target.status;

        const updated = await updateWorkspaceRecordInFirestore(id, {
          ...(nextPaid > totalAmount ? { amount: nextPaid } : {}),
          ...(discountProvided ? { discountAmount: nextDiscount } : {}),
          paidAmount: nextPaid,
          ...(target.kind === 'due_entry' && nextStatus ? { status: nextStatus } : {}),
        });

        const treasuryEntry =
          collectAmount > 0
            ? await createTreasuryEntryInFirestore(
                {
                  type: 'income',
                  category: target.kind === 'lab_order' ? 'تحصيل المعمل' : 'تحصيل مبالغ غير مدفوعة',
                  title: `تحصيل ${target.title}${target.secondaryTitle ? ` (${target.secondaryTitle})` : ''}`,
                  amount: collectAmount,
                  paymentMethod: body.paymentMethod ?? 'cash',
                  date: getCairoTodayIso(),
                  recipient: target.title,
                  notes:
                    body.notes?.trim() ||
                    `سداد (${collectAmount} ج.م)${nextDiscount > 0 ? ` · خصم ${nextDiscount} ج.م` : ''}`,
                },
                actor
              )
            : null;

        broadcastAdminEvent('workspace:records-updated', { action: 'updated', record: updated });
        if (treasuryEntry) {
          broadcastAdminEvent('treasury:created', { entry: treasuryEntry });
        }
        return res.json({ record: updated, treasuryEntry });
      } catch (err) {
        return res
          .status(400)
          .json({ error: extractSafeErrorMessage(err, 'تعذر تحصيل المبلغ وتسجيله بالخزنة.') });
      }
    }
  );

  app.delete('/api/workspace-records/:id', requireAdminAuth, async (req, res) => {
    const { id } = req.params;
    const session = requestAuthSessions.get(req);
    try {
      const existing = await fetchWorkspaceRecordByIdFromFirestore(id);
      if (!existing) {
        return res.status(404).json({ error: 'السجل غير موجود.' });
      }
      if (
        existing.kind === 'lab_order' &&
        (session?.actor.role === 'editor' ||
          (Boolean(session?.actor.stationLocked) && session?.actor.stationRole !== 'lab'))
      ) {
        return res.status(403).json({
          error:
            session?.actor.role === 'editor'
              ? 'قسم المعمل مقفول لحساب المحرر. الدخول متاح فقط للإدارة أو محطة المعمل.'
              : 'حذف طلبات المعمل متاح فقط عند تسجيل الدخول كـ (المعمل) أو الإدارة.',
        });
      }
      const removed = await deleteWorkspaceRecordInFirestore(id);
      if (!removed) {
        return res.status(404).json({ error: 'السجل غير موجود.' });
      }
      broadcastAdminEvent('workspace:records-updated', { action: 'deleted', id });
      return res.json({ ok: true });
    } catch {
      return res.status(500).json({ error: 'تعذر حذف السجل.' });
    }
  });

  const distDir = path.resolve(process.cwd(), 'dist');
  const isProductionServer =
    process.env.NODE_ENV === 'production' ||
    (process.env.NODE_ENV !== 'development' && fs.existsSync(path.join(distDir, 'index.html')));

  if (!isProductionServer) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
      },
      appType: 'spa',
    });

    app.get('/@vite/client', async (_req, res, next) => {
      try {
        const result = await vite.transformRequest('/@vite/client');
        if (!result) {
          return next();
        }
        const startMarker = 'const transport = normalizeModuleRunnerTransport((() => {';
        const endMarker = 'let willUnload = false;';
        const startIdx = result.code.indexOf(startMarker);
        const endIdx = result.code.indexOf(endMarker);
        const patchedCode =
          startIdx !== -1 && endIdx > startIdx
            ? `${result.code.slice(0, startIdx)}const transport = normalizeModuleRunnerTransport({ async connect() {}, async disconnect() {}, send() {} });\n${result.code.slice(endIdx)}`
            : result.code;
        res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
        res.setHeader('Cache-Control', 'no-cache');
        return res.send(patchedCode);
      } catch (err) {
        return next(err);
      }
    });

    app.use(vite.middlewares);
  } else {
    app.use(
      express.static(distDir, {
        setHeaders: (res, filePath) => {
          if (
            filePath.endsWith('index.html') ||
            filePath.endsWith('sw.js') ||
            filePath.endsWith('manifest.webmanifest')
          ) {
            res.setHeader('Cache-Control', 'no-cache');
          }
        },
      })
    );
    app.get('*', (_req, res) => {
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Medical clinic booking server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
