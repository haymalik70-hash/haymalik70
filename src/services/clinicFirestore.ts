import {
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  DEFAULT_BOOKING_LOCK_MESSAGE,
  DEFAULT_BOOKING_NOTICES,
  DEFAULT_CENTER_LOGO,
  DEFAULT_CLINIC_SECTIONS,
  DEFAULT_CLINICS,
  DEFAULT_SETTINGS,
  DEFAULT_UPDATE_ALERT_MESSAGE,
  RADIOLOGY_TYPES,
} from '../data/clinics.ts';
import { DEFAULT_ROOMS } from '../data/rooms.ts';
import { db, handleFirestoreError, OperationType, testFirestoreConnection } from '../firebase.ts';
import type {
  ActorRole,
  AppSettings,
  Booking,
  BookingNotice,
  BookingNoticeIcon,
  BookingNoticeTone,
  BookingStatus,
  Clinic,
  ClinicSectionOption,
  CreateBookingPayload,
  CreateInquiryPayload,
  CreateInventoryItemPayload,
  CreateSystemRequirementPayload,
  CreateTreasuryEntryPayload,
  CreateWorkspaceRecordPayload,
  EditorAccount,
  EditorLoginRecord,
  Inquiry,
  InquiryStatus,
  InventoryCategory,
  InventoryItem,
  ReceptionVisitStage,
  RolePermissionsMap,
  Room,
  SystemRequirement,
  SystemRequirementCategory,
  SystemRequirementPriority,
  SystemRequirementStatus,
  TreasuryEntry,
  TreasuryEntryType,
  TreasuryPaymentMethod,
  UpdateSystemRequirementPayload,
  UpdateWorkspaceRecordPayload,
  WorkspaceRecord,
  WorkspaceRecordKind,
} from '../types.ts';
import {
  formatWorkingDaysArabic,
  getCairoTodayIso,
  getIsoDayOfWeek,
  resolveAutoBookingTimeSlot,
  resolveNextQueueNumber,
} from '../utils/dates.ts';
import { DEFAULT_ROLE_PERMISSIONS, sanitizeRolePermissionsMap } from '../utils/permissions.ts';

export const AUTO_CANCEL_NO_SHOW_REASON = 'ملغي تلقائياً لعدم الحضور في نفس يوم الحجز';

export interface StoredAdminAuthDoc {
  salt: string;
  passwordHash: string;
  updatedAt: string;
}

export interface StoredEditorDoc extends EditorAccount {
  salt: string;
  passwordHash: string;
}

export interface BookingAttributionActor {
  id: string;
  name: string;
  role: ActorRole;
}

export function toPublicEditor(editor: StoredEditorDoc): EditorAccount {
  const { salt: _s, passwordHash: _p, ...publicEditor } = editor;
  return publicEditor;
}

function toIsoString(val: unknown): string {
  if (val instanceof Timestamp) {
    return val.toDate().toISOString();
  }
  if (typeof val === 'string' && val.length > 0) {
    return val;
  }
  return new Date().toISOString();
}

function toOptionalIsoString(val: unknown): string | undefined {
  if (val instanceof Timestamp) {
    return val.toDate().toISOString();
  }
  if (typeof val === 'string' && val.length > 0) {
    return val;
  }
  return undefined;
}

function sanitizeId(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 128);
  return cleaned || `item-${Date.now()}`;
}

function normalizeAsciiDigits(raw: string): string {
  return raw
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)));
}

export function sanitizeClinicForFirestore(clinic: Clinic): Record<string, unknown> {
  const id = sanitizeId(clinic.id);
  const workingDays =
    Array.isArray(clinic.workingDays) && clinic.workingDays.length > 0
      ? clinic.workingDays
          .filter((d) => Number.isInteger(d) && d >= 0 && d <= 6)
          .slice(0, 7)
      : undefined;

  const docData: Record<string, unknown> = {
    id,
    code: (clinic.code || '01').trim().slice(0, 8) || '01',
    name: (clinic.name || '').trim().slice(0, 120) || 'عيادة طبية',
    category:
      typeof clinic.category === 'string' && clinic.category.trim()
        ? sanitizeId(clinic.category.trim()).slice(0, 64)
        : 'specialized',
    categoryLabel: (clinic.categoryLabel || 'تخصصات دقيقة').trim().slice(0, 60) || 'تخصصات دقيقة',
    shortDescription: (clinic.shortDescription || '').trim().slice(0, 500),
    services: Array.isArray(clinic.services)
      ? clinic.services
          .map((s) => String(s).trim().slice(0, 160))
          .filter(Boolean)
          .slice(0, 25)
      : [],
    durationMinutes:
      Number.isFinite(Number(clinic.durationMinutes)) && Number(clinic.durationMinutes) >= 0
        ? Math.min(240, Math.round(Number(clinic.durationMinutes)))
        : 0,
    floor: (clinic.floor || '').trim().slice(0, 120),
    workingHours: typeof clinic.workingHours === 'string' ? clinic.workingHours.trim().slice(0, 80) : '',
    phone: typeof clinic.phone === 'string' ? clinic.phone.trim().slice(0, 24) : '',
    availableSlots: Array.isArray(clinic.availableSlots)
      ? clinic.availableSlots
          .map((s) => String(s).trim().slice(0, 40))
          .filter(Boolean)
          .slice(0, 40)
      : [],
    dailyLimit:
      Number.isFinite(Number(clinic.dailyLimit)) && Number(clinic.dailyLimit) > 0
        ? Math.min(200, Math.round(Number(clinic.dailyLimit)))
        : 30,
    isClosed: Boolean(clinic.isClosed),
    updatedAt: serverTimestamp(),
  };

  if (workingDays && workingDays.length > 0) {
    docData.workingDays = workingDays;
  }

  return docData;
}

export function sanitizeBookingNotices(notices: BookingNotice[]): BookingNotice[] {
  return notices
    .slice(0, 15)
    .map((item, idx) => {
      const tone: BookingNoticeTone =
        item?.tone === 'rose' || item?.tone === 'amber' ? item.tone : 'teal';
      const icon: BookingNoticeIcon =
        item?.icon === 'clock' || item?.icon === 'alert' || item?.icon === 'megaphone'
          ? item.icon
          : tone === 'amber'
          ? 'alert'
          : 'megaphone';
      const text = typeof item?.text === 'string' ? item.text.trim().slice(0, 400) : '';
      return {
        id: sanitizeId(typeof item?.id === 'string' && item.id ? item.id : `notice-${idx + 1}`),
        text,
        tone,
        icon,
        enabled: item?.enabled !== false,
      };
    })
    .filter((item) => item.text.length > 0);
}

export function sanitizeLogoUrl(raw?: string | null): string {
  if (typeof raw !== 'string') return DEFAULT_CENTER_LOGO;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 120000) return DEFAULT_CENTER_LOGO;
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) {
    return trimmed;
  }
  if (/^https?:\/\/[^\s"'<>]+$/i.test(trimmed)) {
    return trimmed;
  }
  if (/^data:image\/(png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(trimmed)) {
    return trimmed;
  }
  return DEFAULT_CENTER_LOGO;
}

export function sanitizeClinicSections(sections?: ClinicSectionOption[]): ClinicSectionOption[] {
  if (!Array.isArray(sections) || sections.length === 0) {
    return DEFAULT_CLINIC_SECTIONS;
  }
  const seen = new Set<string>();
  const normalized: ClinicSectionOption[] = [];
  for (let idx = 0; idx < sections.length && normalized.length < 30; idx += 1) {
    const item = sections[idx];
    const label = typeof item?.label === 'string' ? item.label.trim().slice(0, 60) : '';
    if (!label) continue;
    const rawId = typeof item?.id === 'string' && item.id.trim() ? item.id.trim() : `sec-${idx + 1}`;
    const id = sanitizeId(rawId).slice(0, 64);
    if (seen.has(id)) continue;
    seen.add(id);
    normalized.push({ id, label });
  }
  return normalized.length > 0 ? normalized : DEFAULT_CLINIC_SECTIONS;
}

export function sanitizeSettingsForFirestore(settings: AppSettings): Record<string, unknown> {
  const safeVisitTypes = (
    Array.isArray(settings.visitTypes) && settings.visitTypes.length > 0
      ? settings.visitTypes
      : DEFAULT_SETTINGS.visitTypes
  )
    .slice(0, 15)
    .map((vt, idx) => ({
      id: sanitizeId(vt.id || `vt-${idx + 1}`),
      label: (vt.label || `بند ${idx + 1}`).trim().slice(0, 80),
      note: (vt.note || '').trim().slice(0, 200),
      enabled: Boolean(vt.enabled),
    }));

  const safeCustomFields = (Array.isArray(settings.customFields) ? settings.customFields : [])
    .slice(0, 25)
    .map((f, idx) => {
      const entry: Record<string, unknown> = {
        id: sanitizeId(f.id || `cf-${idx + 1}`),
        label: (f.label || `حقل ${idx + 1}`).trim().slice(0, 80),
        type: f.type === 'number' || f.type === 'select' ? f.type : 'text',
        required: Boolean(f.required),
      };
      if (Array.isArray(f.options) && f.options.length > 0) {
        entry.options = f.options
          .map((o) => String(o).trim().slice(0, 60))
          .filter(Boolean)
          .slice(0, 20);
      }
      return entry;
    });

  const safeNotices = Array.isArray(settings.bookingNotices)
    ? sanitizeBookingNotices(settings.bookingNotices)
    : DEFAULT_BOOKING_NOTICES;

  const safeLockMessage =
    typeof settings.bookingPageLockMessage === 'string' && settings.bookingPageLockMessage.trim()
      ? settings.bookingPageLockMessage.trim().slice(0, 400)
      : DEFAULT_BOOKING_LOCK_MESSAGE;

  const safeSections = sanitizeClinicSections(settings.sections);

  const safeUpdateAlertMessage =
    typeof settings.updateAlertMessage === 'string' && settings.updateAlertMessage.trim()
      ? settings.updateAlertMessage.trim().slice(0, 400)
      : DEFAULT_UPDATE_ALERT_MESSAGE;

  return {
    centerName: (settings.centerName || DEFAULT_SETTINGS.centerName).trim().slice(0, 140),
    hotline: (settings.hotline || DEFAULT_SETTINGS.hotline).trim().slice(0, 30),
    logoUrl: sanitizeLogoUrl(settings.logoUrl),
    showGenderField: settings.showGenderField !== false,
    showNotesField: settings.showNotesField !== false,
    showNationalIdField: settings.showNationalIdField !== false,
    requireNationalIdField: Boolean(settings.requireNationalIdField),
    showAddressField: settings.showAddressField !== false,
    requireAddressField: Boolean(settings.requireAddressField),
    visitTypes: safeVisitTypes,
    customFields: safeCustomFields,
    bookingNotices: safeNotices,
    bookingPageLocked: Boolean(settings.bookingPageLocked),
    bookingPageLockMessage: safeLockMessage,
    sections: safeSections,
    updateAlertEnabled: Boolean(settings.updateAlertEnabled),
    updateAlertMessage: safeUpdateAlertMessage,
    updateAlertAutoOnData: settings.updateAlertAutoOnData !== false,
    updatedAt: serverTimestamp(),
  };
}

function docToClinic(data: Record<string, unknown>): Clinic {
  return {
    id: String(data.id ?? ''),
    code: String(data.code ?? '01'),
    name: String(data.name ?? ''),
    category:
      typeof data.category === 'string' && data.category.trim()
        ? sanitizeId(data.category.trim()).slice(0, 64)
        : 'specialized',
    categoryLabel: String(data.categoryLabel ?? 'تخصصات دقيقة'),
    shortDescription: String(data.shortDescription ?? ''),
    services: Array.isArray(data.services) ? data.services.map(String) : [],
    durationMinutes: Number.isFinite(Number(data.durationMinutes)) ? Number(data.durationMinutes) : 0,
    floor: String(data.floor ?? ''),
    workingHours: typeof data.workingHours === 'string' ? data.workingHours : '',
    workingDays: Array.isArray(data.workingDays)
      ? data.workingDays.map(Number).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6)
      : undefined,
    phone: typeof data.phone === 'string' ? data.phone : '',
    availableSlots: Array.isArray(data.availableSlots) ? data.availableSlots.map(String) : [],
    dailyLimit:
      Number.isFinite(Number(data.dailyLimit)) && Number(data.dailyLimit) > 0
        ? Number(data.dailyLimit)
        : 30,
    isClosed: Boolean(data.isClosed),
  };
}

function docToSettings(data: Record<string, unknown>): AppSettings {
  return {
    centerName: typeof data.centerName === 'string' ? data.centerName : DEFAULT_SETTINGS.centerName,
    hotline: typeof data.hotline === 'string' ? data.hotline : DEFAULT_SETTINGS.hotline,
    logoUrl: typeof data.logoUrl === 'string' ? sanitizeLogoUrl(data.logoUrl) : DEFAULT_CENTER_LOGO,
    showGenderField: data.showGenderField !== false,
    showNotesField: data.showNotesField !== false,
    showNationalIdField: data.showNationalIdField !== false,
    requireNationalIdField: data.requireNationalIdField === true,
    showAddressField: data.showAddressField !== false,
    requireAddressField: data.requireAddressField === true,
    visitTypes: Array.isArray(data.visitTypes)
      ? (data.visitTypes as AppSettings['visitTypes'])
      : DEFAULT_SETTINGS.visitTypes,
    customFields: Array.isArray(data.customFields)
      ? (data.customFields as AppSettings['customFields'])
      : [],
    bookingNotices: Array.isArray(data.bookingNotices)
      ? sanitizeBookingNotices(data.bookingNotices as BookingNotice[])
      : DEFAULT_BOOKING_NOTICES,
    bookingPageLocked: data.bookingPageLocked === true,
    bookingPageLockMessage:
      typeof data.bookingPageLockMessage === 'string' && data.bookingPageLockMessage.trim()
        ? data.bookingPageLockMessage.trim()
        : DEFAULT_BOOKING_LOCK_MESSAGE,
    sections: Array.isArray(data.sections)
      ? sanitizeClinicSections(data.sections as ClinicSectionOption[])
      : DEFAULT_CLINIC_SECTIONS,
    updateAlertEnabled: data.updateAlertEnabled === true,
    updateAlertMessage:
      typeof data.updateAlertMessage === 'string' && data.updateAlertMessage.trim()
        ? data.updateAlertMessage.trim()
        : DEFAULT_UPDATE_ALERT_MESSAGE,
    updateAlertAutoOnData: data.updateAlertAutoOnData !== false,
    updateAlertUpdatedAt: toOptionalIsoString(data.updatedAt),
  };
}

function sortRooms(rooms: Room[]): Room[] {
  return [...rooms].sort((a, b) => {
    const byNumber = a.roomNumber.localeCompare(b.roomNumber, 'en', { numeric: true });
    if (byNumber !== 0) return byNumber;
    return a.sortOrder - b.sortOrder;
  });
}

export function sanitizeRoomForFirestore(room: Room, fallbackSortOrder = 100): Record<string, unknown> {
  const id = sanitizeId(room.id || `room-${fallbackSortOrder}`);
  const cleanNumber = normalizeAsciiDigits(String(room.roomNumber ?? '')).trim().slice(0, 30);
  const parsedSort = Number(room.sortOrder);
  const sortOrder =
    Number.isFinite(parsedSort) && parsedSort >= 0
      ? Math.min(100000, Math.round(parsedSort))
      : fallbackSortOrder;
  const parsedPrice = Number(room.price);
  const price =
    Number.isFinite(parsedPrice) && parsedPrice >= 0
      ? Math.min(1000000, Math.round(parsedPrice * 100) / 100)
      : 0;
  const notes = typeof room.notes === 'string' ? room.notes.trim().slice(0, 300) : '';

  const docData: Record<string, unknown> = {
    id,
    roomNumber: cleanNumber || String(fallbackSortOrder),
    price,
    isLocked: Boolean(room.isLocked),
    isBooked: Boolean(room.isBooked),
    notes,
    sortOrder,
    updatedAt: serverTimestamp(),
  };

  const cleanPatientName =
    typeof room.patientName === 'string' ? room.patientName.trim().slice(0, 120) : '';
  if (cleanPatientName.length >= 3) {
    docData.patientName = cleanPatientName;
  }
  const parsedAge = Number(room.patientAge);
  if (Number.isFinite(parsedAge) && parsedAge >= 1 && parsedAge <= 120) {
    docData.patientAge = Math.round(parsedAge);
  }
  const cleanDiagnosis =
    typeof room.diagnosis === 'string' ? room.diagnosis.trim().slice(0, 300) : '';
  if (cleanDiagnosis.length >= 2) {
    docData.diagnosis = cleanDiagnosis;
  }
  const cleanAddress =
    typeof room.address === 'string' ? room.address.trim().slice(0, 200) : '';
  if (cleanAddress.length >= 3) {
    docData.address = cleanAddress;
  }
  const cleanPhone =
    typeof room.patientPhone === 'string'
      ? normalizeAsciiDigits(room.patientPhone).trim().slice(0, 20)
      : '';
  if (/^[\d+\-\s]{8,20}$/.test(cleanPhone)) {
    docData.patientPhone = cleanPhone;
  }
  const cleanNationalId =
    typeof room.nationalId === 'string'
      ? normalizeAsciiDigits(room.nationalId).replace(/\s+/g, '')
      : '';
  if (/^\d{14}$/.test(cleanNationalId)) {
    docData.nationalId = cleanNationalId;
  }
  const cleanTreatingDoctor =
    typeof room.treatingDoctor === 'string' ? room.treatingDoctor.trim().slice(0, 120) : '';
  if (cleanTreatingDoctor) {
    docData.treatingDoctor = cleanTreatingDoctor;
  }
  const cleanProfession =
    typeof room.profession === 'string' ? room.profession.trim().slice(0, 120) : '';
  if (cleanProfession) {
    docData.profession = cleanProfession;
  }
  const cleanDoctorPhone =
    typeof room.doctorPhone === 'string'
      ? normalizeAsciiDigits(room.doctorPhone).trim().slice(0, 40)
      : '';
  if (cleanDoctorPhone) {
    docData.doctorPhone = cleanDoctorPhone;
  }
  const parsedPaidAmount = Number(room.paidAmount);
  if (Number.isFinite(parsedPaidAmount) && parsedPaidAmount >= 0 && parsedPaidAmount <= 1000000) {
    docData.paidAmount = Math.round(parsedPaidAmount * 100) / 100;
  }
  const parsedDiscountAmount = Number(room.discountAmount);
  if (Number.isFinite(parsedDiscountAmount) && parsedDiscountAmount >= 0 && parsedDiscountAmount <= 1000000) {
    docData.discountAmount = Math.round(parsedDiscountAmount * 100) / 100;
  }
  if (room.paymentStatus === 'unpaid' || room.paymentStatus === 'partial' || room.paymentStatus === 'paid') {
    docData.paymentStatus = room.paymentStatus;
  }
  if (room.paymentMethod === 'cash' || room.paymentMethod === 'transfer' || room.paymentMethod === 'card') {
    docData.paymentMethod = room.paymentMethod;
  }
  const cleanPaymentNotes =
    typeof room.paymentNotes === 'string' ? room.paymentNotes.trim().slice(0, 300) : '';
  if (cleanPaymentNotes) {
    docData.paymentNotes = cleanPaymentNotes;
  }
  if (typeof room.paidAt === 'string' && room.paidAt.trim()) {
    const parsedPaidDate = new Date(room.paidAt);
    if (!Number.isNaN(parsedPaidDate.getTime())) {
      docData.paidAt = Timestamp.fromDate(parsedPaidDate);
    }
  }

  return docData;
}

function docToRoom(id: string, data: Record<string, unknown>): Room {
  const sortOrder =
    Number.isFinite(Number(data.sortOrder)) && Number(data.sortOrder) >= 0
      ? Number(data.sortOrder)
      : 100;
  const price =
    Number.isFinite(Number(data.price)) && Number(data.price) >= 0
      ? Number(data.price)
      : 0;
  const patientAge =
    Number.isFinite(Number(data.patientAge)) &&
    Number(data.patientAge) >= 1 &&
    Number(data.patientAge) <= 120
      ? Number(data.patientAge)
      : undefined;
  const paidAmount =
    typeof data.paidAmount === 'number' && Number.isFinite(data.paidAmount) && data.paidAmount >= 0
      ? Math.round(data.paidAmount * 100) / 100
      : undefined;
  const discountAmount =
    typeof data.discountAmount === 'number' &&
    Number.isFinite(data.discountAmount) &&
    data.discountAmount >= 0
      ? Math.round(data.discountAmount * 100) / 100
      : undefined;
  const paymentStatus =
    data.paymentStatus === 'paid' || data.paymentStatus === 'partial' || data.paymentStatus === 'unpaid'
      ? data.paymentStatus
      : undefined;
  const paymentMethod =
    data.paymentMethod === 'cash' || data.paymentMethod === 'transfer' || data.paymentMethod === 'card'
      ? data.paymentMethod
      : undefined;

  return {
    id: String(data.id ?? id),
    roomNumber:
      typeof data.roomNumber === 'string' && data.roomNumber.trim()
        ? data.roomNumber.trim()
        : String(sortOrder),
    price,
    isLocked: Boolean(data.isLocked),
    isBooked: Boolean(data.isBooked),
    notes: typeof data.notes === 'string' ? data.notes.trim() : '',
    patientName:
      typeof data.patientName === 'string' && data.patientName.trim()
        ? data.patientName.trim()
        : undefined,
    patientAge,
    diagnosis:
      typeof data.diagnosis === 'string' && data.diagnosis.trim()
        ? data.diagnosis.trim()
        : undefined,
    address:
      typeof data.address === 'string' && data.address.trim()
        ? data.address.trim()
        : undefined,
    patientPhone:
      typeof data.patientPhone === 'string' && data.patientPhone.trim()
        ? data.patientPhone.trim()
        : undefined,
    nationalId:
      typeof data.nationalId === 'string' && /^\d{14}$/.test(data.nationalId)
        ? data.nationalId
        : undefined,
    treatingDoctor:
      typeof data.treatingDoctor === 'string' && data.treatingDoctor.trim()
        ? data.treatingDoctor.trim()
        : undefined,
    profession:
      typeof data.profession === 'string' && data.profession.trim()
        ? data.profession.trim()
        : undefined,
    doctorPhone:
      typeof data.doctorPhone === 'string' && data.doctorPhone.trim()
        ? data.doctorPhone.trim()
        : undefined,
    paidAmount,
    discountAmount,
    paymentStatus,
    paymentMethod,
    paymentNotes:
      typeof data.paymentNotes === 'string' && data.paymentNotes.trim()
        ? data.paymentNotes.trim()
        : undefined,
    paidAt: toOptionalIsoString(data.paidAt),
    sortOrder,
  };
}

function docToBooking(id: string, data: Record<string, unknown>): Booking {
  return {
    id,
    referenceCode: String(data.referenceCode ?? ''),
    queueNumber: Number.isFinite(Number(data.queueNumber)) ? Number(data.queueNumber) : undefined,
    clinicId: String(data.clinicId ?? ''),
    clinicName: String(data.clinicName ?? ''),
    visitType: String(data.visitType ?? ''),
    date: String(data.date ?? ''),
    timeSlot: String(data.timeSlot ?? ''),
    patientName: String(data.patientName ?? ''),
    patientPhone: String(data.patientPhone ?? ''),
    patientAge: Number(data.patientAge ?? 0),
    patientGender:
      data.patientGender === 'ذكر' || data.patientGender === 'أنثى' ? data.patientGender : undefined,
    nationalId:
      typeof data.nationalId === 'string' && /^\d{14}$/.test(data.nationalId)
        ? data.nationalId
        : undefined,
    address:
      typeof data.address === 'string' && data.address.trim() ? data.address.trim() : undefined,
    medicalHistory:
      typeof data.medicalHistory === 'string' && data.medicalHistory.trim()
        ? data.medicalHistory.trim()
        : undefined,
    notes: typeof data.notes === 'string' ? data.notes : '',
    customValues:
      data.customValues && typeof data.customValues === 'object'
        ? (data.customValues as Record<string, string>)
        : undefined,
    status:
      data.status === 'completed' || data.status === 'cancelled' ? data.status : 'confirmed',
    receptionStage:
      data.receptionStage === 'arrived' ||
      data.receptionStage === 'checked_in' ||
      data.receptionStage === 'waiting' ||
      data.receptionStage === 'in_room' ||
      data.receptionStage === 'completed'
        ? data.receptionStage
        : data.status === 'completed'
        ? 'completed'
        : undefined,
    cancelReason:
      typeof data.cancelReason === 'string' && data.cancelReason.trim()
        ? data.cancelReason.trim()
        : undefined,
    paidAmount:
      typeof data.paidAmount === 'number' && Number.isFinite(data.paidAmount)
        ? data.paidAmount
        : undefined,
    discountAmount:
      typeof data.discountAmount === 'number' && Number.isFinite(data.discountAmount)
        ? data.discountAmount
        : undefined,
    paymentNotes: typeof data.paymentNotes === 'string' ? data.paymentNotes : undefined,
    createdAt: toIsoString(data.createdAt),
    completedAt: data.completedAt ? toIsoString(data.completedAt) : undefined,
    createdById:
      typeof data.createdById === 'string' && data.createdById.trim()
        ? data.createdById.trim()
        : undefined,
    createdByName:
      typeof data.createdByName === 'string' && data.createdByName.trim()
        ? data.createdByName.trim()
        : undefined,
    createdByRole:
      data.createdByRole === 'admin' ||
      data.createdByRole === 'editor' ||
      data.createdByRole === 'patient'
        ? data.createdByRole
        : undefined,
    updatedById:
      typeof data.updatedById === 'string' && data.updatedById.trim()
        ? data.updatedById.trim()
        : undefined,
    updatedByName:
      typeof data.updatedByName === 'string' && data.updatedByName.trim()
        ? data.updatedByName.trim()
        : undefined,
    completedById:
      typeof data.completedById === 'string' && data.completedById.trim()
        ? data.completedById.trim()
        : undefined,
    completedByName:
      typeof data.completedByName === 'string' && data.completedByName.trim()
        ? data.completedByName.trim()
        : undefined,
  };
}

const ADDED_DEFAULT_CLINIC_IDS = [
  'neurosurgery',
  'cardiology',
  'oncology',
  'gastroenterology',
  'animal-bite',
  'blood-bank',
] as const;

export async function bootstrapClinicDefaultsIfEmpty(): Promise<void> {
  await testFirestoreConnection();
  const clinicsPath = 'clinics';
  try {
    const [clinicsSnap, settingsSnap, seedsSnap, roomsSnap] = await Promise.all([
      getDocs(query(collection(db, clinicsPath), limit(100))),
      getDoc(doc(db, 'appConfig', 'settings')),
      getDoc(doc(db, 'appConfig', 'clinicSeeds')),
      getDocs(query(collection(db, 'rooms'), limit(200))),
    ]);

    const batch = writeBatch(db);
    let hasWrites = false;

    const existingSeededIds: string[] =
      seedsSnap.exists() && Array.isArray((seedsSnap.data() as Record<string, unknown>).seededIds)
        ? ((seedsSnap.data() as Record<string, unknown>).seededIds as unknown[])
            .map(String)
            .filter(Boolean)
            .slice(0, 50)
        : [];

    if (clinicsSnap.empty) {
      for (const clinic of DEFAULT_CLINICS) {
        const sanitized = sanitizeClinicForFirestore(clinic);
        batch.set(doc(db, clinicsPath, String(sanitized.id)), sanitized);
      }
      const nextSeeded = Array.from(
        new Set([...existingSeededIds, ...ADDED_DEFAULT_CLINIC_IDS])
      ).slice(0, 50);
      batch.set(doc(db, 'appConfig', 'clinicSeeds'), {
        seededIds: nextSeeded,
        updatedAt: serverTimestamp(),
      });
      hasWrites = true;
    } else {
      const existingClinicIds = new Set(clinicsSnap.docs.map((d) => d.id));
      let maxCodeNum = clinicsSnap.docs.reduce((max, d) => {
        const parsed = Number.parseInt(String((d.data() as Record<string, unknown>).code ?? '0'), 10);
        return Number.isFinite(parsed) && parsed > max ? parsed : max;
      }, 0);

      const newlySeeded: string[] = [];
      for (const targetId of ADDED_DEFAULT_CLINIC_IDS) {
        const alreadyRecorded = existingSeededIds.includes(targetId);
        if (!alreadyRecorded) {
          newlySeeded.push(targetId);
          if (!existingClinicIds.has(targetId)) {
            const defClinic = DEFAULT_CLINICS.find((c) => c.id === targetId);
            if (defClinic) {
              maxCodeNum += 1;
              const clinicToSeed: Clinic = {
                ...defClinic,
                code: String(maxCodeNum).padStart(2, '0'),
              };
              const sanitized = sanitizeClinicForFirestore(clinicToSeed);
              batch.set(doc(db, clinicsPath, String(sanitized.id)), sanitized);
              hasWrites = true;
            }
          }
        }
      }

      if (newlySeeded.length > 0) {
        const nextSeeded = Array.from(new Set([...existingSeededIds, ...newlySeeded])).slice(0, 50);
        batch.set(doc(db, 'appConfig', 'clinicSeeds'), {
          seededIds: nextSeeded,
          updatedAt: serverTimestamp(),
        });
        hasWrites = true;
      }
    }

    if (!settingsSnap.exists()) {
      batch.set(doc(db, 'appConfig', 'settings'), sanitizeSettingsForFirestore(DEFAULT_SETTINGS));
      hasWrites = true;
    } else if (
      (settingsSnap.data() as Record<string, unknown>).centerName ===
      'جمعية رعاية المرضى بهبيت الحجارة'
    ) {
      const migratedSettings = {
        ...docToSettings(settingsSnap.data() as Record<string, unknown>),
        centerName: DEFAULT_SETTINGS.centerName,
      };
      batch.set(doc(db, 'appConfig', 'settings'), sanitizeSettingsForFirestore(migratedSettings));
      hasWrites = true;
    }

    if (roomsSnap.empty) {
      for (const room of DEFAULT_ROOMS) {
        const sanitizedRoom = sanitizeRoomForFirestore(room, room.sortOrder);
        batch.set(doc(db, 'rooms', String(sanitizedRoom.id)), sanitizedRoom);
      }
      hasWrites = true;
    }

    if (hasWrites) {
      await batch.commit();
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, clinicsPath);
  }
}

export async function readConfigFromFirestore(): Promise<{
  clinics: Clinic[];
  settings: AppSettings;
  rooms: Room[];
}> {
  const path = 'clinics';
  try {
    const [clinicsSnap, settingsSnap, roomsSnap] = await Promise.all([
      getDocs(query(collection(db, 'clinics'), limit(100))),
      getDoc(doc(db, 'appConfig', 'settings')),
      getDocs(query(collection(db, 'rooms'), limit(200))),
    ]);

    const clinics = clinicsSnap.empty
      ? DEFAULT_CLINICS
      : clinicsSnap.docs
          .map((d) => docToClinic(d.data() as Record<string, unknown>))
          .sort((a, b) => a.code.localeCompare(b.code, 'en', { numeric: true }));

    const settings = settingsSnap.exists()
      ? docToSettings(settingsSnap.data() as Record<string, unknown>)
      : DEFAULT_SETTINGS;

    const rooms = roomsSnap.empty
      ? DEFAULT_ROOMS
      : sortRooms(roomsSnap.docs.map((d) => docToRoom(d.id, d.data() as Record<string, unknown>)));

    return { clinics, settings, rooms };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function readAdminAuthFromFirestore(): Promise<StoredAdminAuthDoc | null> {
  const path = 'appConfig/adminAuth';
  try {
    const snap = await getDoc(doc(db, 'appConfig', 'adminAuth'));
    if (!snap.exists()) return null;
    const data = snap.data() as Record<string, unknown>;
    if (
      typeof data.salt === 'string' &&
      typeof data.passwordHash === 'string' &&
      data.salt.length >= 16 &&
      data.passwordHash.length >= 64
    ) {
      return {
        salt: data.salt,
        passwordHash: data.passwordHash,
        updatedAt: toIsoString(data.updatedAt),
      };
    }
    return null;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function saveAdminAuthInFirestore(
  salt: string,
  passwordHash: string
): Promise<void> {
  const path = 'appConfig/adminAuth';
  try {
    await setDoc(doc(db, 'appConfig', 'adminAuth'), {
      salt: salt.slice(0, 64),
      passwordHash: passwordHash.slice(0, 256),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function readSettingsAuthFromFirestore(): Promise<StoredAdminAuthDoc | null> {
  const path = 'appConfig/settingsAuth';
  try {
    const snap = await getDoc(doc(db, 'appConfig', 'settingsAuth'));
    if (!snap.exists()) return null;
    const data = snap.data() as Record<string, unknown>;
    if (
      typeof data.salt === 'string' &&
      typeof data.passwordHash === 'string' &&
      data.salt.length >= 16 &&
      data.passwordHash.length >= 64
    ) {
      return {
        salt: data.salt,
        passwordHash: data.passwordHash,
        updatedAt: toIsoString(data.updatedAt),
      };
    }
    return null;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function saveSettingsAuthInFirestore(
  salt: string,
  passwordHash: string
): Promise<void> {
  const path = 'appConfig/settingsAuth';
  try {
    await setDoc(doc(db, 'appConfig', 'settingsAuth'), {
      salt: salt.slice(0, 64),
      passwordHash: passwordHash.slice(0, 256),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export type StationAuthDocKey = 'secretary' | 'doctor' | 'lab' | 'accounting' | 'inventory';

function getStationAuthDocId(role: StationAuthDocKey): string {
  if (role === 'secretary') return 'secretaryAuth';
  if (role === 'doctor') return 'doctorAuth';
  if (role === 'lab') return 'labAuth';
  if (role === 'inventory') return 'inventoryAuth';
  return 'accountingAuth';
}

export async function readStationAuthFromFirestore(
  role: StationAuthDocKey
): Promise<StoredAdminAuthDoc | null> {
  const docId = getStationAuthDocId(role);
  const path = `appConfig/${docId}`;
  try {
    const snap = await getDoc(doc(db, 'appConfig', docId));
    if (!snap.exists()) return null;
    const data = snap.data() as Record<string, unknown>;
    if (
      typeof data.salt === 'string' &&
      typeof data.passwordHash === 'string' &&
      data.salt.length >= 16 &&
      data.passwordHash.length >= 64
    ) {
      return {
        salt: data.salt,
        passwordHash: data.passwordHash,
        updatedAt: toIsoString(data.updatedAt),
      };
    }
    return null;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function saveStationAuthInFirestore(
  role: StationAuthDocKey,
  salt: string,
  passwordHash: string
): Promise<void> {
  const docId = getStationAuthDocId(role);
  const path = `appConfig/${docId}`;
  try {
    await setDoc(doc(db, 'appConfig', docId), {
      salt: salt.slice(0, 64),
      passwordHash: passwordHash.slice(0, 256),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function deleteStationAuthFromFirestore(
  role: StationAuthDocKey
): Promise<void> {
  const docId = getStationAuthDocId(role);
  const path = `appConfig/${docId}`;
  try {
    await deleteDoc(doc(db, 'appConfig', docId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

function docToEditor(id: string, data: Record<string, unknown>): StoredEditorDoc {
  return {
    id,
    name: typeof data.name === 'string' ? data.name.trim() : '',
    title: typeof data.title === 'string' && data.title.trim() ? data.title.trim() : undefined,
    isActive: data.isActive !== false,
    salt: typeof data.salt === 'string' ? data.salt : '',
    passwordHash: typeof data.passwordHash === 'string' ? data.passwordHash : '',
    lastLoginAt: toOptionalIsoString(data.lastLoginAt),
    loginCount:
      typeof data.loginCount === 'number' && Number.isFinite(data.loginCount) && data.loginCount >= 0
        ? data.loginCount
        : 0,
    createdAt: toIsoString(data.createdAt),
    updatedAt: toIsoString(data.updatedAt),
  };
}

export async function fetchAllEditorsFromFirestore(): Promise<StoredEditorDoc[]> {
  const path = 'editors';
  try {
    const snap = await getDocs(
      query(collection(db, path), orderBy('createdAt', 'asc'), limit(100))
    );
    return snap.docs
      .map((d) => docToEditor(d.id, d.data() as Record<string, unknown>))
      .filter((e) => e.id && e.name && e.salt.length >= 16 && e.passwordHash.length >= 64);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchEditorByIdFromFirestore(id: string): Promise<StoredEditorDoc | null> {
  const path = `editors/${id}`;
  try {
    const snap = await getDoc(doc(db, 'editors', id));
    if (!snap.exists()) return null;
    return docToEditor(snap.id, snap.data() as Record<string, unknown>);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function createEditorInFirestore(input: {
  name: string;
  title?: string;
  salt: string;
  passwordHash: string;
}): Promise<StoredEditorDoc> {
  const cleanName = input.name.trim().slice(0, 100);
  if (cleanName.length < 2) {
    throw new Error('يرجى إدخال اسم المحرر (حرفان على الأقل).');
  }
  const cleanTitle = typeof input.title === 'string' ? input.title.trim().slice(0, 80) : '';
  const editorId = sanitizeId(`ed-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`);
  const editorDoc: Record<string, unknown> = {
    id: editorId,
    name: cleanName,
    isActive: true,
    salt: input.salt.slice(0, 64),
    passwordHash: input.passwordHash.slice(0, 256),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (cleanTitle) {
    editorDoc.title = cleanTitle;
  }

  const path = `editors/${editorId}`;
  try {
    await setDoc(doc(db, 'editors', editorId), editorDoc);
    const created = await fetchEditorByIdFromFirestore(editorId);
    if (created) return created;
    const nowIso = new Date().toISOString();
    return {
      id: editorId,
      name: cleanName,
      title: cleanTitle || undefined,
      isActive: true,
      salt: input.salt,
      passwordHash: input.passwordHash,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateEditorInFirestore(
  id: string,
  updates: {
    name?: string;
    title?: string;
    isActive?: boolean;
    salt?: string;
    passwordHash?: string;
  }
): Promise<StoredEditorDoc> {
  const existing = await fetchEditorByIdFromFirestore(id);
  if (!existing) {
    throw new Error('لم يتم العثور على المحرر المطلوب.');
  }

  const patch: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };

  if (typeof updates.name === 'string') {
    const cleanName = updates.name.trim().slice(0, 100);
    if (cleanName.length < 2) {
      throw new Error('اسم المحرر يجب أن لا يقل عن حرفين.');
    }
    patch.name = cleanName;
  }
  if (typeof updates.title === 'string') {
    patch.title = updates.title.trim().slice(0, 80);
  }
  if (typeof updates.isActive === 'boolean') {
    patch.isActive = updates.isActive;
  }
  if (typeof updates.salt === 'string' && typeof updates.passwordHash === 'string') {
    patch.salt = updates.salt.slice(0, 64);
    patch.passwordHash = updates.passwordHash.slice(0, 256);
  }

  const path = `editors/${id}`;
  try {
    await updateDoc(doc(db, 'editors', id), patch);
    const refreshed = await fetchEditorByIdFromFirestore(id);
    return refreshed ?? existing;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteEditorInFirestore(id: string): Promise<boolean> {
  const existing = await fetchEditorByIdFromFirestore(id);
  if (!existing) return false;
  const path = `editors/${id}`;
  try {
    await deleteDoc(doc(db, 'editors', id));
    return true;
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function recordEditorLoginInFirestore(
  editor: StoredEditorDoc
): Promise<{ editor: StoredEditorDoc; loginRecord: EditorLoginRecord }> {
  const logId = sanitizeId(`edlog-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`);
  const nextCount =
    typeof editor.loginCount === 'number' &&
    Number.isFinite(editor.loginCount) &&
    editor.loginCount >= 0
      ? Math.min(1000000, Math.floor(editor.loginCount) + 1)
      : 1;
  const cleanName = editor.name.trim().slice(0, 100);
  const cleanTitle = editor.title ? editor.title.trim().slice(0, 80) : '';

  const loginDoc: Record<string, unknown> = {
    id: logId,
    editorId: editor.id,
    editorName: cleanName,
    loginAt: serverTimestamp(),
  };
  if (cleanTitle) {
    loginDoc.editorTitle = cleanTitle;
  }

  const batch = writeBatch(db);
  batch.update(doc(db, 'editors', editor.id), {
    lastLoginAt: serverTimestamp(),
    loginCount: nextCount,
    updatedAt: serverTimestamp(),
  });
  batch.set(doc(db, 'editorLogins', logId), loginDoc);

  const path = `editors/${editor.id}`;
  try {
    await batch.commit();
    const refreshed = await fetchEditorByIdFromFirestore(editor.id).catch(() => null);
    const nowIso = new Date().toISOString();
    const resolvedLoginAt = refreshed?.lastLoginAt ?? nowIso;
    const updatedEditor: StoredEditorDoc = refreshed ?? {
      ...editor,
      lastLoginAt: resolvedLoginAt,
      loginCount: nextCount,
      updatedAt: resolvedLoginAt,
    };
    return {
      editor: updatedEditor,
      loginRecord: {
        id: logId,
        editorId: editor.id,
        editorName: cleanName,
        ...(cleanTitle ? { editorTitle: cleanTitle } : {}),
        loginAt: resolvedLoginAt,
      },
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function fetchEditorLoginsFromFirestore(
  maxEntries = 150
): Promise<EditorLoginRecord[]> {
  const path = 'editorLogins';
  const safeLimit = Math.min(200, Math.max(1, Math.floor(maxEntries)));
  try {
    const snap = await getDocs(
      query(collection(db, path), orderBy('loginAt', 'desc'), limit(safeLimit))
    );
    return snap.docs
      .map((d) => {
        const data = d.data() as Record<string, unknown>;
        return {
          id: d.id,
          editorId: typeof data.editorId === 'string' ? data.editorId : '',
          editorName: typeof data.editorName === 'string' ? data.editorName.trim() : '',
          editorTitle:
            typeof data.editorTitle === 'string' && data.editorTitle.trim()
              ? data.editorTitle.trim()
              : undefined,
          loginAt: toIsoString(data.loginAt),
        };
      })
      .filter((entry) => entry.id && entry.editorId && entry.editorName);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function toggleClinicLockInFirestore(
  clinicId: string,
  isClosed: boolean
): Promise<{ clinic: Clinic; clinics: Clinic[]; settings: AppSettings }> {
  const path = `clinics/${clinicId}`;
  try {
    await updateDoc(doc(db, 'clinics', clinicId), {
      isClosed: Boolean(isClosed),
      updatedAt: serverTimestamp(),
    });
    const config = await readConfigFromFirestore();
    const updated = config.clinics.find((c) => c.id === clinicId);
    if (!updated) {
      throw new Error('العيادة غير موجودة.');
    }
    return { clinic: updated, clinics: config.clinics, settings: config.settings };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function saveConfigInFirestore(
  nextClinics: Clinic[],
  nextSettings: AppSettings,
  nextRooms?: Room[]
): Promise<{ clinics: Clinic[]; settings: AppSettings; rooms: Room[] }> {
  const path = 'clinics';
  try {
    const [existingSnap, existingRoomsSnap] = await Promise.all([
      getDocs(query(collection(db, 'clinics'), limit(100))),
      Array.isArray(nextRooms)
        ? getDocs(query(collection(db, 'rooms'), limit(200)))
        : Promise.resolve(null),
    ]);
    const batch = writeBatch(db);
    const nextIds = new Set(nextClinics.map((c) => sanitizeId(c.id)));

    for (const prevDoc of existingSnap.docs) {
      if (!nextIds.has(prevDoc.id)) {
        batch.delete(doc(db, 'clinics', prevDoc.id));
      }
    }

    const normalizedClinics: Clinic[] = nextClinics.map((item, idx) => ({
      ...item,
      code: item.code || String(idx + 1).padStart(2, '0'),
    }));

    for (const clinic of normalizedClinics) {
      const sanitized = sanitizeClinicForFirestore(clinic);
      batch.set(doc(db, 'clinics', String(sanitized.id)), sanitized);
    }

    batch.set(doc(db, 'appConfig', 'settings'), sanitizeSettingsForFirestore(nextSettings));

    if (Array.isArray(nextRooms) && existingRoomsSnap) {
      const nextRoomIds = new Set(nextRooms.map((r, idx) => sanitizeId(r.id || `room-${100 + idx}`)));
      for (const prevRoomDoc of existingRoomsSnap.docs) {
        if (!nextRoomIds.has(prevRoomDoc.id)) {
          batch.delete(doc(db, 'rooms', prevRoomDoc.id));
        }
      }
      nextRooms.forEach((room, idx) => {
        const sanitizedRoom = sanitizeRoomForFirestore(room, 100 + idx);
        batch.set(doc(db, 'rooms', String(sanitizedRoom.id)), sanitizedRoom);
      });
    }

    await batch.commit();
    return readConfigFromFirestore();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function saveRoomsInFirestore(nextRooms: Room[]): Promise<Room[]> {
  const path = 'rooms';
  try {
    const existingSnap = await getDocs(query(collection(db, path), limit(200)));
    const batch = writeBatch(db);
    const nextIds = new Set(nextRooms.map((r, idx) => sanitizeId(r.id || `room-${100 + idx}`)));

    for (const prevDoc of existingSnap.docs) {
      if (!nextIds.has(prevDoc.id)) {
        batch.delete(doc(db, path, prevDoc.id));
      }
    }

    nextRooms.forEach((room, idx) => {
      const sanitized = sanitizeRoomForFirestore(room, 100 + idx);
      batch.set(doc(db, path, String(sanitized.id)), sanitized);
    });

    await batch.commit();
    const config = await readConfigFromFirestore();
    return config.rooms;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function updateRoomInFirestore(
  roomId: string,
  updates: {
    roomNumber?: string;
    price?: number;
    isLocked?: boolean;
    isBooked?: boolean;
    notes?: string;
  }
): Promise<{ room: Room; rooms: Room[] }> {
  const cleanId = sanitizeId(roomId);
  const path = `rooms/${cleanId}`;
  try {
    const snap = await getDoc(doc(db, 'rooms', cleanId));
    if (!snap.exists()) {
      throw new Error('الغرفة المطلوبة غير موجودة.');
    }
    const existingData = snap.data() as Record<string, unknown>;
    const wasBooked = existingData.isBooked === true;

    const patch: Record<string, unknown> = {
      updatedAt: serverTimestamp(),
    };

    if (typeof updates.roomNumber === 'string') {
      const cleanNumber = normalizeAsciiDigits(updates.roomNumber).trim().slice(0, 30);
      if (!cleanNumber) {
        throw new Error('يرجى إدخال رقم الغرفة.');
      }
      patch.roomNumber = cleanNumber;
    }
    if (updates.price !== undefined) {
      const numericPrice = Number(updates.price);
      if (!Number.isFinite(numericPrice) || numericPrice < 0 || numericPrice > 1000000) {
        throw new Error('يرجى إدخال سعر الغرفة بشكل صحيح.');
      }
      patch.price = Math.round(numericPrice * 100) / 100;
    }
    if (typeof updates.isLocked === 'boolean') {
      patch.isLocked = updates.isLocked;
    }
    if (typeof updates.isBooked === 'boolean') {
      patch.isBooked = updates.isBooked;
      if (!wasBooked && updates.isBooked === true) {
        patch.paidAmount = 0;
        patch.discountAmount = deleteField();
        patch.paymentStatus = 'unpaid';
        patch.paymentMethod = deleteField();
        patch.paymentNotes = deleteField();
        patch.paidAt = deleteField();
      } else if (updates.isBooked === false) {
        patch.paidAmount = deleteField();
        patch.discountAmount = deleteField();
        patch.paymentStatus = deleteField();
        patch.paymentMethod = deleteField();
        patch.paymentNotes = deleteField();
        patch.paidAt = deleteField();
      }
    }
    if (typeof updates.notes === 'string') {
      patch.notes = updates.notes.trim().slice(0, 300);
    }

    await updateDoc(doc(db, 'rooms', cleanId), patch);
    const config = await readConfigFromFirestore();
    const updated = config.rooms.find((r) => r.id === cleanId);
    if (!updated) {
      throw new Error('الغرفة المطلوبة غير موجودة.');
    }

    return {
      room: updated,
      rooms: config.rooms,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function resetRoomsDefaultsInFirestore(): Promise<Room[]> {
  return saveRoomsInFirestore(DEFAULT_ROOMS);
}

export async function saveRoomPatientInFirestore(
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
): Promise<{ room: Room; rooms: Room[] }> {
  const cleanId = sanitizeId(roomId);
  const path = `rooms/${cleanId}`;
  const patientName = (payload.patientName ?? '').trim().slice(0, 120);
  const patientAge = Number(payload.patientAge);
  const diagnosis = (payload.diagnosis ?? '').trim().slice(0, 300);
  const address = (payload.address ?? '').trim().slice(0, 200);
  const patientPhone = normalizeAsciiDigits((payload.patientPhone ?? '').trim()).slice(0, 20);
  const nationalId = normalizeAsciiDigits(payload.nationalId ?? '').replace(/\s+/g, '');
  const treatingDoctor = (payload.treatingDoctor ?? '').trim().slice(0, 120);
  const profession = (payload.profession ?? '').trim().slice(0, 120);
  const doctorPhone = normalizeAsciiDigits((payload.doctorPhone ?? '').trim()).slice(0, 40);

  if (patientName.length < 3) {
    throw new Error('يرجى إدخال اسم المريض كاملاً (3 أحرف على الأقل).');
  }
  if (!Number.isFinite(patientAge) || patientAge < 1 || patientAge > 120) {
    throw new Error('يرجى إدخال سن المريض بشكل صحيح (من 1 إلى 120).');
  }
  if (diagnosis.length < 2) {
    throw new Error('يرجى إدخال التشخيص الطبي (حرفان على الأقل).');
  }
  if (address.length < 3) {
    throw new Error('يرجى إدخال عنوان المريض (3 أحرف على الأقل).');
  }
  if (!/^[\d+\-\s]{8,20}$/.test(patientPhone) || patientPhone.replace(/\D/g, '').length < 8) {
    throw new Error('يرجى إدخال رقم تليفون صحيح (8 أرقام على الأقل).');
  }
  if (!/^\d{14}$/.test(nationalId)) {
    throw new Error('يرجى إدخال رقم البطاقة المكون من 14 رقماً بالضبط.');
  }

  try {
    const snap = await getDoc(doc(db, 'rooms', cleanId));
    if (!snap.exists()) {
      throw new Error('الغرفة المطلوبة غير موجودة.');
    }
    const existingData = snap.data() as Record<string, unknown>;
    if (existingData.isLocked === true) {
      throw new Error('هذه الغرفة مقفولة من الإعدادات ولا يمكن تسجيل مريض بها حالياً.');
    }
    const wasAlreadyBooked = existingData.isBooked === true;

    const patch: Record<string, unknown> = {
      isBooked: true,
      patientName,
      patientAge: Math.round(patientAge),
      diagnosis,
      address,
      patientPhone,
      nationalId,
      treatingDoctor: treatingDoctor ? treatingDoctor : deleteField(),
      profession: profession ? profession : deleteField(),
      doctorPhone: doctorPhone ? doctorPhone : deleteField(),
      updatedAt: serverTimestamp(),
    };

    if (!wasAlreadyBooked) {
      patch.paidAmount = 0;
      patch.discountAmount = deleteField();
      patch.paymentStatus = 'unpaid';
      patch.paymentMethod = deleteField();
      patch.paymentNotes = deleteField();
      patch.paidAt = deleteField();
    }

    await updateDoc(doc(db, 'rooms', cleanId), patch);

    const config = await readConfigFromFirestore();
    const updated = config.rooms.find((r) => r.id === cleanId);
    if (!updated) {
      throw new Error('الغرفة المطلوبة غير موجودة.');
    }

    return {
      room: updated,
      rooms: config.rooms,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function clearRoomPatientInFirestore(
  roomId: string
): Promise<{ room: Room; rooms: Room[] }> {
  const cleanId = sanitizeId(roomId);
  const path = `rooms/${cleanId}`;
  try {
    const snap = await getDoc(doc(db, 'rooms', cleanId));
    if (!snap.exists()) {
      throw new Error('الغرفة المطلوبة غير موجودة.');
    }

    await updateDoc(doc(db, 'rooms', cleanId), {
      isBooked: false,
      patientName: deleteField(),
      patientAge: deleteField(),
      diagnosis: deleteField(),
      address: deleteField(),
      patientPhone: deleteField(),
      nationalId: deleteField(),
      treatingDoctor: deleteField(),
      profession: deleteField(),
      doctorPhone: deleteField(),
      paidAmount: deleteField(),
      discountAmount: deleteField(),
      paymentStatus: deleteField(),
      paymentMethod: deleteField(),
      paymentNotes: deleteField(),
      paidAt: deleteField(),
      updatedAt: serverTimestamp(),
    });

    const config = await readConfigFromFirestore();
    const updated = config.rooms.find((r) => r.id === cleanId);
    if (!updated) {
      throw new Error('الغرفة المطلوبة غير موجودة.');
    }
    return { room: updated, rooms: config.rooms };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function collectRoomPaymentInFirestore(
  roomId: string,
  payload: {
    collectedAmount?: number;
    discountAmount?: number;
    paymentMethod: TreasuryPaymentMethod;
    notes?: string;
  },
  actor?: { id: string; name: string }
): Promise<{ room: Room; rooms: Room[]; treasuryEntry: TreasuryEntry | null }> {
  const cleanId = sanitizeId(roomId);
  const path = `rooms/${cleanId}`;
  try {
    const snap = await getDoc(doc(db, 'rooms', cleanId));
    if (!snap.exists()) {
      throw new Error('الغرفة المطلوبة غير موجودة.');
    }
    const existing = docToRoom(cleanId, snap.data() as Record<string, unknown>);
    if (!existing.isBooked) {
      throw new Error('لا يمكن تحصيل رسوم لغرفة غير محجوزة.');
    }

    const totalPrice = existing.price ?? 0;
    const prevPaid = existing.paidAmount ?? 0;
    const prevDiscount = existing.discountAmount ?? 0;

    let nextDiscount = prevDiscount;
    const discountProvided = payload.discountAmount !== undefined && payload.discountAmount !== null;
    if (discountProvided) {
      const parsedDiscount = Number(payload.discountAmount);
      if (!Number.isFinite(parsedDiscount) || parsedDiscount < 0 || parsedDiscount > 1000000) {
        throw new Error('يرجى إدخال قيمة الخصم بشكل صحيح.');
      }
      nextDiscount = Math.round(parsedDiscount * 100) / 100;
    }

    const netPayable = Math.max(0, Math.round((totalPrice - nextDiscount) * 100) / 100);
    const defaultRemaining = Math.max(0, Math.round((netPayable - prevPaid) * 100) / 100);
    const amount = Number(
      payload.collectedAmount !== undefined ? payload.collectedAmount : defaultRemaining
    );

    if (!Number.isFinite(amount) || amount < 0 || amount > 10000000) {
      throw new Error('يرجى إدخال قيمة مدفوعة صحيحة.');
    }

    const roundedPaidNow = Math.round(amount * 100) / 100;
    const discountChanged = discountProvided && Math.abs(nextDiscount - prevDiscount) > 0.001;
    if (roundedPaidNow <= 0 && !discountChanged) {
      throw new Error('يرجى إدخال قيمة مدفوعة صحيحة أكبر من صفر.');
    }

    const newPaidAmount = Math.round((prevPaid + roundedPaidNow) * 100) / 100;
    const nextPaymentStatus: 'unpaid' | 'partial' | 'paid' =
      netPayable <= 0
        ? newPaidAmount > 0 || nextDiscount > 0
          ? 'paid'
          : 'unpaid'
        : newPaidAmount >= netPayable - 0.01
        ? 'paid'
        : newPaidAmount > 0
        ? 'partial'
        : 'unpaid';

    const method = normalizeTreasuryPaymentMethod(payload.paymentMethod);
    const cleanNotes = typeof payload.notes === 'string' ? payload.notes.trim().slice(0, 300) : '';

    const treasuryEntry =
      roundedPaidNow > 0
        ? await createTreasuryEntryInFirestore(
            {
              type: 'income',
              category: 'حجز غرف المركز',
              title: `تحصيل غرفة ${existing.roomNumber}${existing.patientName ? ` - ${existing.patientName}` : ''}`,
              amount: roundedPaidNow,
              paymentMethod: method,
              date: getCairoTodayIso(),
              ...(existing.patientName ? { recipient: existing.patientName } : {}),
              notes:
                cleanNotes ||
                `تأكيد دفع حجز غرفة رقم ${existing.roomNumber}${
                  nextDiscount > 0 ? ` (خصم ${nextDiscount} ج.م)` : ''
                }${existing.patientPhone ? ` · هاتف: ${existing.patientPhone}` : ''}`,
            },
            actor
          )
        : null;

    const patch: Record<string, unknown> = {
      paidAmount: newPaidAmount,
      paymentStatus: nextPaymentStatus,
      paymentMethod: method,
      updatedAt: serverTimestamp(),
    };
    if (discountProvided) {
      patch.discountAmount = nextDiscount;
    }
    if (roundedPaidNow > 0 || !existing.paidAt) {
      patch.paidAt = serverTimestamp();
    }
    if (cleanNotes) {
      patch.paymentNotes = cleanNotes;
    }

    await updateDoc(doc(db, 'rooms', cleanId), patch);
    const config = await readConfigFromFirestore();
    const updated = config.rooms.find((r) => r.id === cleanId);
    if (!updated) {
      throw new Error('الغرفة المطلوبة غير موجودة.');
    }

    return {
      room: updated,
      rooms: config.rooms,
      treasuryEntry,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function saveBookingNoticesInFirestore(
  notices: BookingNotice[]
): Promise<{ clinics: Clinic[]; settings: AppSettings }> {
  const path = 'appConfig/settings';
  try {
    const current = await readConfigFromFirestore();
    const nextSettings: AppSettings = {
      ...current.settings,
      bookingNotices: sanitizeBookingNotices(notices),
    };
    await setDoc(doc(db, 'appConfig', 'settings'), sanitizeSettingsForFirestore(nextSettings));
    return readConfigFromFirestore();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function saveBookingPageLockInFirestore(
  locked: boolean,
  message?: string
): Promise<{ clinics: Clinic[]; settings: AppSettings }> {
  const path = 'appConfig/settings';
  try {
    const current = await readConfigFromFirestore();
    const nextSettings: AppSettings = {
      ...current.settings,
      bookingPageLocked: Boolean(locked),
      ...(typeof message === 'string'
        ? {
            bookingPageLockMessage: message.trim()
              ? message.trim().slice(0, 400)
              : DEFAULT_BOOKING_LOCK_MESSAGE,
          }
        : {}),
    };
    await setDoc(doc(db, 'appConfig', 'settings'), sanitizeSettingsForFirestore(nextSettings));
    return readConfigFromFirestore();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function saveUpdateAlertInFirestore(
  enabled: boolean,
  message?: string,
  autoOnData?: boolean
): Promise<{ clinics: Clinic[]; settings: AppSettings }> {
  const path = 'appConfig/settings';
  try {
    const current = await readConfigFromFirestore();
    const nextSettings: AppSettings = {
      ...current.settings,
      updateAlertEnabled: Boolean(enabled),
      ...(typeof message === 'string'
        ? {
            updateAlertMessage: message.trim()
              ? message.trim().slice(0, 400)
              : DEFAULT_UPDATE_ALERT_MESSAGE,
          }
        : {}),
      ...(typeof autoOnData === 'boolean' ? { updateAlertAutoOnData: autoOnData } : {}),
    };
    await setDoc(doc(db, 'appConfig', 'settings'), sanitizeSettingsForFirestore(nextSettings));
    return readConfigFromFirestore();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function resetDefaultsInFirestore(): Promise<{
  clinics: Clinic[];
  settings: AppSettings;
}> {
  return saveConfigInFirestore(DEFAULT_CLINICS, DEFAULT_SETTINGS);
}

export async function fetchAllBookingsFromFirestore(): Promise<Booking[]> {
  const path = 'bookings';
  try {
    const snap = await getDocs(query(collection(db, path), orderBy('createdAt', 'desc'), limit(500)));
    return snap.docs.map((d) => docToBooking(d.id, d.data() as Record<string, unknown>));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export function subscribeToBookingsFromFirestore(
  onUpdate: (bookings: Booking[]) => void,
  onError?: (error: unknown) => void
): () => void {
  const path = 'bookings';
  const q = query(collection(db, path), orderBy('createdAt', 'desc'), limit(500));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs.map((d) => docToBooking(d.id, d.data() as Record<string, unknown>));
      onUpdate(list);
    },
    (error) => {
      console.error('Firestore bookings listener error:', error);
      onError?.(error);
    }
  );
}

export function subscribeToInquiriesFromFirestore(
  onUpdate: (inquiries: Inquiry[]) => void,
  onError?: (error: unknown) => void
): () => void {
  const path = 'inquiries';
  const q = query(collection(db, path), orderBy('createdAt', 'desc'), limit(500));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs.map((d) => docToInquiry(d.id, d.data() as Record<string, unknown>));
      onUpdate(list);
    },
    (error) => {
      console.error('Firestore inquiries listener error:', error);
      onError?.(error);
    }
  );
}

export function subscribeToConfigFromFirestore(
  onClinics: (clinics: Clinic[]) => void,
  onSettings: (settings: AppSettings) => void,
  onRooms?: (rooms: Room[]) => void
): () => void {
  const unsubClinics = onSnapshot(
    query(collection(db, 'clinics'), limit(100)),
    (snap) => {
      if (snap.empty) return;
      const list = snap.docs
        .map((d) => docToClinic(d.data() as Record<string, unknown>))
        .sort((a, b) => a.code.localeCompare(b.code, 'en', { numeric: true }));
      onClinics(list);
    },
    (error) => {
      console.error('Firestore clinics listener error:', error);
    }
  );

  const unsubSettings = onSnapshot(
    doc(db, 'appConfig', 'settings'),
    (snap) => {
      if (!snap.exists()) return;
      onSettings(docToSettings(snap.data() as Record<string, unknown>));
    },
    (error) => {
      console.error('Firestore settings listener error:', error);
    }
  );

  const unsubRooms = onRooms
    ? onSnapshot(
        query(collection(db, 'rooms'), limit(200)),
        (snap) => {
          if (snap.empty) return;
          const list = sortRooms(
            snap.docs.map((d) => docToRoom(d.id, d.data() as Record<string, unknown>))
          );
          onRooms(list);
        },
        (error) => {
          console.error('Firestore rooms listener error:', error);
        }
      )
    : () => {};

  return () => {
    unsubClinics();
    unsubSettings();
    unsubRooms();
  };
}

export async function fetchBookingByIdFromFirestore(id: string): Promise<Booking | null> {
  const path = `bookings/${id}`;
  try {
    const snap = await getDoc(doc(db, 'bookings', id));
    if (!snap.exists()) return null;
    return docToBooking(snap.id, snap.data() as Record<string, unknown>);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function fetchBookingByRefFromFirestore(refCode: string): Promise<Booking | null> {
  const path = 'bookings';
  try {
    const all = await fetchAllBookingsFromFirestore();
    const target = refCode.trim().toLowerCase();
    return all.find((b) => b.referenceCode.toLowerCase() === target) ?? null;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchBookingsByPhoneFromFirestore(phoneDigits: string): Promise<Booking[]> {
  const path = 'bookings';
  try {
    const all = await fetchAllBookingsFromFirestore();
    return all.filter((b) => {
      const bDigits = b.patientPhone.replace(/[^\d]/g, '');
      return (
        bDigits === phoneDigits ||
        (bDigits.length >= 8 &&
          (bDigits.endsWith(phoneDigits) || phoneDigits.endsWith(bDigits)))
      );
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchDailySlotAvailabilityFromFirestore(
  clinicId: string,
  date: string
): Promise<{ bookedCount: number; slotCounts: Record<string, number>; usedQueueNumbers: number[] }> {
  if (!clinicId || !date) return { bookedCount: 0, slotCounts: {}, usedQueueNumbers: [] };
  const path = 'bookings';
  try {
    const q = query(
      collection(db, path),
      where('date', '==', date),
      limit(500)
    );
    const snap = await getDocs(q);
    const cleanClinicId = sanitizeId(clinicId);
    let bookedCount = 0;
    const slotCounts: Record<string, number> = {};
    const usedQueueNumbers: number[] = [];
    for (const d of snap.docs) {
      const data = d.data();
      if (data?.clinicId === cleanClinicId && data?.status !== 'cancelled') {
        bookedCount++;
        const qNum = Number(data?.queueNumber);
        if (Number.isFinite(qNum) && qNum >= 1) {
          usedQueueNumbers.push(Math.floor(qNum));
        }
        const slot = typeof data?.timeSlot === 'string' ? data.timeSlot.trim() : '';
        if (slot) {
          slotCounts[slot] = (slotCounts[slot] ?? 0) + 1;
        }
      }
    }
    return { bookedCount, slotCounts, usedQueueNumbers };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchDailyBookedCountFromFirestore(
  clinicId: string,
  date: string
): Promise<number> {
  const { bookedCount } = await fetchDailySlotAvailabilityFromFirestore(clinicId, date);
  return bookedCount;
}

export async function createBookingInFirestore(
  payload: Partial<CreateBookingPayload>,
  actor?: BookingAttributionActor
): Promise<Booking> {
  if (!payload.clinicId || !payload.date) {
    throw new Error('يرجى تحديد العيادة والتاريخ.');
  }

  const { clinics, settings } = await readConfigFromFirestore();
  if (settings.bookingPageLocked) {
    throw new Error(
      settings.bookingPageLockMessage || DEFAULT_BOOKING_LOCK_MESSAGE
    );
  }
  const clinic = clinics.find((c) => c.id === payload.clinicId);
  if (!clinic) {
    throw new Error('بيانات العيادة المختارة غير صالحة.');
  }
  if (clinic.isClosed) {
    throw new Error(`${clinic.name} مغلقة حالياً ولا تقبل حجوزات جديدة.`);
  }

  const resolvedTimeSlot = resolveAutoBookingTimeSlot(clinic, payload.date, new Date()).slice(0, 60);

  const todayIso = getCairoTodayIso();
  if (payload.date < todayIso) {
    throw new Error('لا يمكن تسجيل حجز بتاريخ سابق لليوم. يرجى اختيار تاريخ اليوم أو يوم قادم.');
  }

  if (clinic.workingDays && clinic.workingDays.length > 0) {
    const dayOfWeek = getIsoDayOfWeek(payload.date);
    if (dayOfWeek === null || !clinic.workingDays.includes(dayOfWeek)) {
      throw new Error(
        `${clinic.name} تعمل فقط أيام: ${formatWorkingDaysArabic(clinic.workingDays)}. يرجى اختيار يوم عمل متاح.`
      );
    }
  }

  const patientName = (payload.patientName ?? '').trim().slice(0, 120);
  const patientPhone = normalizeAsciiDigits((payload.patientPhone ?? '').trim()).slice(0, 20);
  const patientAge = Number(payload.patientAge);

  if (patientName.length < 3) {
    throw new Error('يرجى إدخال اسم المريض كاملاً (3 أحرف على الأقل).');
  }
  if (!/^[\d+\-\s]{8,16}$/.test(patientPhone)) {
    throw new Error('يرجى إدخال رقم تليفون صحيح.');
  }
  if (!Number.isFinite(patientAge) || patientAge < 1 || patientAge > 120) {
    throw new Error('يرجى إدخال سن المريض بشكل صحيح.');
  }

  const rawNationalId =
    typeof payload.nationalId === 'string'
      ? normalizeAsciiDigits(payload.nationalId).replace(/\s+/g, '')
      : '';
  let validNationalId: string | undefined;
  if (settings.showNationalIdField) {
    if (settings.requireNationalIdField && !rawNationalId) {
      throw new Error('يرجى إدخال رقم البطاقة المكون من 14 رقماً.');
    }
    if (rawNationalId.length > 0) {
      if (!/^\d{14}$/.test(rawNationalId)) {
        throw new Error('رقم البطاقة يجب أن يكون مكوناً من 14 رقماً بالضبط.');
      }
      validNationalId = rawNationalId;
    }
  }

  const rawAddress = typeof payload.address === 'string' ? payload.address.trim().slice(0, 200) : '';
  let validAddress: string | undefined;
  if (settings.showAddressField) {
    if (settings.requireAddressField && rawAddress.length < 3) {
      throw new Error('يرجى إدخال عنوان المريض (3 أحرف على الأقل).');
    }
    if (rawAddress.length > 0) {
      if (rawAddress.length < 3) {
        throw new Error('يرجى كتابة العنوان بشكل أوضح (3 أحرف على الأقل).');
      }
      validAddress = rawAddress;
    }
  }

  const customValues = payload.customValues ?? {};
  for (const field of settings.customFields) {
    if (field.required && !(customValues[field.id] ?? '').trim()) {
      throw new Error(`يرجى استيفاء بند: ${field.label}`);
    }
  }

  const dailyLimit = clinic.dailyLimit ?? 30;
  const { bookedCount: activeCount, usedQueueNumbers } =
    await fetchDailySlotAvailabilityFromFirestore(clinic.id, payload.date);
  if (activeCount >= dailyLimit) {
    throw new Error(
      `اكتمل العدد اليومي للحجز (${dailyLimit} فرداً) في ${clinic.name} لهذا اليوم. يرجى اختيار يوم آخر.`
    );
  }

  const enabledVisitTypes = settings.visitTypes.filter((v) => v.enabled);
  const radiologyOptions = RADIOLOGY_TYPES.map((r) => r.label);
  const visitType =
    clinic.id === 'radiology'
      ? payload.visitType && radiologyOptions.includes(payload.visitType)
        ? payload.visitType
        : radiologyOptions[0]
      : payload.visitType && enabledVisitTypes.some((v) => v.label === payload.visitType)
      ? payload.visitType
      : enabledVisitTypes[0]?.label || 'أول مرة';

  const bookingId = sanitizeId(`bk-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`);
  const queueNumber = resolveNextQueueNumber(dailyLimit, usedQueueNumbers, activeCount);
  const referenceCode = `SHF-2026-${String(1000 + Math.floor(Math.random() * 8999))}-${queueNumber}`;

  const bookingDoc: Record<string, unknown> = {
    id: bookingId,
    referenceCode: referenceCode.slice(0, 40),
    queueNumber,
    clinicId: sanitizeId(clinic.id),
    clinicName: clinic.name.slice(0, 120),
    visitType: visitType.slice(0, 120),
    date: payload.date,
    timeSlot: resolvedTimeSlot,
    patientName,
    patientPhone,
    patientAge: Math.round(patientAge),
    status: 'confirmed',
    receptionStage: 'arrived',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  if (settings.showGenderField) {
    bookingDoc.patientGender = payload.patientGender === 'أنثى' ? 'أنثى' : 'ذكر';
  }
  if (validNationalId) {
    bookingDoc.nationalId = validNationalId;
  }
  if (validAddress) {
    bookingDoc.address = validAddress;
  }
  const cleanMedicalHistory =
    typeof payload.medicalHistory === 'string' ? payload.medicalHistory.trim().slice(0, 500) : '';
  if (cleanMedicalHistory) {
    bookingDoc.medicalHistory = cleanMedicalHistory;
  }
  const cleanNotes = settings.showNotesField ? (payload.notes ?? '').trim().slice(0, 300) : '';
  if (cleanNotes) {
    bookingDoc.notes = cleanNotes;
  }
  if (Object.keys(customValues).length > 0) {
    bookingDoc.customValues = customValues;
  }

  const cleanActorId = actor?.id?.trim().slice(0, 128);
  const cleanActorName = actor?.name?.trim().slice(0, 120);
  const cleanActorRole = actor?.role;
  if (cleanActorId && cleanActorName && cleanActorRole) {
    bookingDoc.createdById = cleanActorId;
    bookingDoc.createdByName = cleanActorName;
    bookingDoc.createdByRole = cleanActorRole;
  }

  const statId = `${sanitizeId(clinic.id)}__${payload.date}`;
  const path = `bookings/${bookingId}`;
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'bookings', bookingId), bookingDoc);
    batch.set(doc(db, 'dailyStats', statId), {
      clinicId: sanitizeId(clinic.id),
      date: payload.date,
      count: activeCount + 1,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }

  return {
    id: bookingId,
    referenceCode,
    queueNumber,
    clinicId: clinic.id,
    clinicName: clinic.name,
    visitType,
    date: payload.date,
    timeSlot: resolvedTimeSlot,
    patientName,
    patientPhone,
    patientAge: Math.round(patientAge),
    patientGender: settings.showGenderField
      ? payload.patientGender === 'أنثى'
        ? 'أنثى'
        : 'ذكر'
      : undefined,
    nationalId: validNationalId,
    address: validAddress,
    medicalHistory: cleanMedicalHistory || undefined,
    notes: cleanNotes,
    customValues: Object.keys(customValues).length > 0 ? customValues : undefined,
    status: 'confirmed',
    receptionStage: 'arrived',
    createdAt: new Date().toISOString(),
    createdById: cleanActorId || undefined,
    createdByName: cleanActorName || undefined,
    createdByRole: cleanActorRole || undefined,
  };
}

export async function updateBookingInFirestore(
  id: string,
  updates: {
    status?: BookingStatus;
    receptionStage?: ReceptionVisitStage;
    cancelReason?: string;
    date?: string;
    timeSlot?: string;
    paidAmount?: number;
    discountAmount?: number;
    paymentNotes?: string;
  },
  actor?: BookingAttributionActor
): Promise<Booking> {
  const existing = await fetchBookingByIdFromFirestore(id);
  if (!existing) {
    throw new Error('لم يتم العثور على الحجز المطلوب.');
  }

  const nextStatus: BookingStatus =
    updates.status ??
    (updates.receptionStage === 'completed' ? 'completed' : existing.status);
  const nextDate = updates.date || existing.date;

  if (updates.date && updates.date !== existing.date && nextStatus !== 'cancelled') {
    const { clinics } = await readConfigFromFirestore();
    const clinic = clinics.find((c) => c.id === existing.clinicId);
    if (clinic?.workingDays && clinic.workingDays.length > 0) {
      const dayOfWeek = getIsoDayOfWeek(nextDate);
      if (dayOfWeek === null || !clinic.workingDays.includes(dayOfWeek)) {
        throw new Error(
          `${clinic.name} تعمل فقط أيام: ${formatWorkingDaysArabic(clinic.workingDays)}. يرجى اختيار يوم عمل متاح.`
        );
      }
    }
    const dailyLimit = clinic?.dailyLimit ?? 30;
    const count = await fetchDailyBookedCountFromFirestore(existing.clinicId, nextDate);
    if (count >= dailyLimit) {
      throw new Error(`اكتمل العدد اليومي (${dailyLimit} فرداً) في اليوم المختار.`);
    }
  }

  const patch: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };

  const cleanActorId = actor?.id?.trim().slice(0, 128);
  const cleanActorName = actor?.name?.trim().slice(0, 120);
  if (cleanActorId && cleanActorName) {
    patch.updatedById = cleanActorId;
    patch.updatedByName = cleanActorName;
  }

  const validStages: ReceptionVisitStage[] = [
    'arrived',
    'checked_in',
    'waiting',
    'in_room',
    'completed',
  ];

  if (updates.status !== undefined) {
    patch.status = updates.status;
    if (updates.status === 'completed') {
      if (!existing.completedAt) {
        patch.completedAt = serverTimestamp();
      }
      if (!updates.receptionStage) {
        patch.receptionStage = 'completed';
      }
    }
    if (updates.status === 'confirmed' && updates.cancelReason === undefined) {
      patch.cancelReason = '';
      if (!updates.receptionStage && existing.receptionStage === 'completed') {
        patch.receptionStage = 'arrived';
      }
    }
  }
  if (updates.receptionStage !== undefined) {
    if (!validStages.includes(updates.receptionStage)) {
      throw new Error('مرحلة الاستقبال المحددة غير صالحة.');
    }
    patch.receptionStage = updates.receptionStage;
    if (updates.receptionStage === 'completed' && updates.status === undefined) {
      patch.status = 'completed';
      if (!existing.completedAt) {
        patch.completedAt = serverTimestamp();
      }
    }
  }
  if (updates.cancelReason !== undefined) {
    patch.cancelReason = updates.cancelReason.trim().slice(0, 200);
  }
  if (updates.date !== undefined) {
    patch.date = updates.date;
  }
  if (updates.timeSlot !== undefined) {
    patch.timeSlot = updates.timeSlot.trim().slice(0, 60);
  }
  if (updates.paidAmount !== undefined && updates.paidAmount !== null) {
    const numeric = Number(updates.paidAmount);
    if (!Number.isFinite(numeric) || numeric < 0 || numeric > 1000000) {
      throw new Error('يرجى إدخال المبلغ المدفوع بشكل صحيح.');
    }
    patch.paidAmount = Math.round(numeric * 100) / 100;
  }
  if (updates.discountAmount !== undefined && updates.discountAmount !== null) {
    const numericDiscount = Number(updates.discountAmount);
    if (!Number.isFinite(numericDiscount) || numericDiscount < 0 || numericDiscount > 1000000) {
      throw new Error('يرجى إدخال قيمة الخصم بشكل صحيح.');
    }
    patch.discountAmount = Math.round(numericDiscount * 100) / 100;
  }
  if (updates.paymentNotes !== undefined) {
    patch.paymentNotes = updates.paymentNotes.trim().slice(0, 300);
  }
  if (
    cleanActorId &&
    cleanActorName &&
    (nextStatus === 'completed' ||
      updates.paidAmount !== undefined ||
      updates.discountAmount !== undefined)
  ) {
    patch.completedById = cleanActorId;
    patch.completedByName = cleanActorName;
  }

  const path = `bookings/${id}`;
  try {
    await updateDoc(doc(db, 'bookings', id), patch);
    const refreshed = await fetchBookingByIdFromFirestore(id);
    return refreshed ?? { ...existing, status: nextStatus, date: nextDate };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

async function findBookingByPhoneMatch(
  rawPhone: string,
  options?: { bookingId?: string; referenceCode?: string }
): Promise<Booking> {
  const digits = normalizeAsciiDigits(rawPhone).replace(/[^\d]/g, '');
  if (digits.length < 8) {
    throw new Error('يرجى إدخال رقم تليفون صحيح (8 أرقام على الأقل).');
  }

  const matches = await fetchBookingsByPhoneFromFirestore(digits);
  if (matches.length === 0) {
    throw new Error('لم يتم العثور على حجز مسجل برقم التليفون هذا.');
  }

  const bookingId = options?.bookingId?.trim();
  const refCode = options?.referenceCode?.trim().toLowerCase();

  let target: Booking | undefined;
  if (bookingId) {
    target = matches.find((b) => b.id === bookingId);
  }
  if (!target && refCode) {
    target = matches.find((b) => b.referenceCode.trim().toLowerCase() === refCode);
  }
  if (!target && !bookingId && !refCode) {
    target = matches.find((b) => b.status === 'confirmed') ?? matches[0];
  }

  if (!target) {
    throw new Error('لم يتم العثور على الحجز المطلوب لرقم التليفون هذا.');
  }
  return target;
}

export async function cancelBookingByPhoneInFirestore(
  rawPhone: string,
  options?: {
    bookingId?: string;
    referenceCode?: string;
    cancelReason?: string;
  }
): Promise<Booking> {
  const target = await findBookingByPhoneMatch(rawPhone, options);
  if (target.status === 'completed') {
    throw new Error('تم إتمام هذا الكشف بالفعل ولا يمكن إلغاؤه.');
  }
  if (target.status === 'cancelled') {
    throw new Error('هذا الكشف ملغي بالفعل.');
  }

  const cleanReason =
    options?.cancelReason && options.cancelReason.trim()
      ? options.cancelReason.trim().slice(0, 200)
      : 'تم إلغاء الكشف برقم التليفون';

  return updateBookingInFirestore(target.id, {
    status: 'cancelled',
    cancelReason: cleanReason,
  });
}

export async function confirmBookingByPhoneInFirestore(
  rawPhone: string,
  options?: {
    bookingId?: string;
    referenceCode?: string;
  }
): Promise<Booking> {
  const target = await findBookingByPhoneMatch(rawPhone, options);
  if (target.status === 'completed') {
    throw new Error('تم إتمام هذا الكشف بالفعل.');
  }
  if (target.status === 'cancelled') {
    throw new Error('هذا الكشف ملغي ولا يمكن تأكيده.');
  }

  return updateBookingInFirestore(target.id, {
    status: 'confirmed',
  });
}

export async function rescheduleBookingByPhoneInFirestore(
  rawPhone: string,
  newDate: string,
  options?: {
    bookingId?: string;
    referenceCode?: string;
  }
): Promise<Booking> {
  const cleanDate = typeof newDate === 'string' ? newDate.trim() : '';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(cleanDate)) {
    throw new Error('يرجى اختيار تاريخ موعد صحيح.');
  }
  const todayIso = getCairoTodayIso();
  if (cleanDate < todayIso) {
    throw new Error('لا يمكن تغيير الموعد إلى تاريخ ماضٍ.');
  }

  const target = await findBookingByPhoneMatch(rawPhone, options);
  if (target.status === 'completed') {
    throw new Error('تم إتمام هذا الكشف بالفعل ولا يمكن تغيير موعده.');
  }
  if (target.status === 'cancelled') {
    throw new Error('هذا الكشف ملغي ولا يمكن تغيير موعده.');
  }

  const { clinics } = await readConfigFromFirestore();
  const clinic = clinics.find((c) => c.id === target.clinicId);
  const nextTimeSlot = resolveAutoBookingTimeSlot(clinic, cleanDate, new Date());

  return updateBookingInFirestore(target.id, {
    date: cleanDate,
    timeSlot: nextTimeSlot,
    status: 'confirmed',
  });
}

export async function autoCancelExpiredBookingsInFirestore(): Promise<Booking[]> {
  const todayIso = getCairoTodayIso();
  const path = 'bookings';
  try {
    const q = query(
      collection(db, path),
      where('status', '==', 'confirmed'),
      limit(500)
    );
    const snap = await getDocs(q);
    const expiredDocs = snap.docs.filter((d) => {
      const dateVal = d.data()?.date;
      return (
        typeof dateVal === 'string' &&
        /^\d{4}-\d{2}-\d{2}$/.test(dateVal) &&
        dateVal < todayIso
      );
    });

    if (expiredDocs.length === 0) {
      return [];
    }

    const updatedBookings: Booking[] = [];
    const batchSize = 400;
    for (let i = 0; i < expiredDocs.length; i += batchSize) {
      const chunk = expiredDocs.slice(i, i + batchSize);
      const batch = writeBatch(db);
      for (const d of chunk) {
        batch.update(doc(db, path, d.id), {
          status: 'cancelled',
          cancelReason: AUTO_CANCEL_NO_SHOW_REASON,
          updatedAt: serverTimestamp(),
        });
        const mapped = docToBooking(d.id, d.data() as Record<string, unknown>);
        updatedBookings.push({
          ...mapped,
          status: 'cancelled',
          cancelReason: AUTO_CANCEL_NO_SHOW_REASON,
        });
      }
      await batch.commit();
    }

    return updatedBookings;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteBookingInFirestore(id: string): Promise<Booking | null> {
  const existing = await fetchBookingByIdFromFirestore(id);
  if (!existing) return null;
  const path = `bookings/${id}`;
  try {
    await deleteDoc(doc(db, 'bookings', id));
    return existing;
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function clearAllBookingsInFirestore(): Promise<void> {
  try {
    // Delete all bookings in batches of 400
    while (true) {
      const snap = await getDocs(query(collection(db, 'bookings'), limit(400)));
      if (snap.empty) break;
      const batch = writeBatch(db);
      for (const d of snap.docs) {
        batch.delete(doc(db, 'bookings', d.id));
      }
      await batch.commit();
      if (snap.docs.length < 400) break;
    }

    // Delete all dailyStats counters in batches of 100 (firestore.rules enforces list limit <= 100)
    while (true) {
      const statsSnap = await getDocs(query(collection(db, 'dailyStats'), limit(100)));
      if (statsSnap.empty) break;
      const batch = writeBatch(db);
      for (const d of statsSnap.docs) {
        batch.delete(doc(db, 'dailyStats', d.id));
      }
      await batch.commit();
      if (statsSnap.docs.length < 100) break;
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, 'bookings');
  }
}

function docToInquiry(id: string, data: Record<string, unknown>): Inquiry {
  return {
    id,
    referenceCode: String(data.referenceCode ?? ''),
    type: data.type === 'complaint' ? 'complaint' : 'inquiry',
    senderName: String(data.senderName ?? ''),
    senderPhone: String(data.senderPhone ?? ''),
    clinicId: typeof data.clinicId === 'string' && data.clinicId ? data.clinicId : undefined,
    clinicName: typeof data.clinicName === 'string' && data.clinicName ? data.clinicName : undefined,
    subject: String(data.subject ?? ''),
    message: String(data.message ?? ''),
    status: data.status === 'replied' || data.status === 'closed' ? data.status : 'open',
    adminReply:
      typeof data.adminReply === 'string' && data.adminReply.trim()
        ? data.adminReply.trim()
        : undefined,
    repliedAt: data.repliedAt ? toIsoString(data.repliedAt) : undefined,
    createdAt: toIsoString(data.createdAt),
    createdById:
      typeof data.createdById === 'string' && data.createdById.trim()
        ? data.createdById.trim()
        : undefined,
    createdByName:
      typeof data.createdByName === 'string' && data.createdByName.trim()
        ? data.createdByName.trim()
        : undefined,
    repliedById:
      typeof data.repliedById === 'string' && data.repliedById.trim()
        ? data.repliedById.trim()
        : undefined,
    repliedByName:
      typeof data.repliedByName === 'string' && data.repliedByName.trim()
        ? data.repliedByName.trim()
        : undefined,
  };
}

export async function fetchAllInquiriesFromFirestore(): Promise<Inquiry[]> {
  const path = 'inquiries';
  try {
    const snap = await getDocs(
      query(collection(db, path), orderBy('createdAt', 'desc'), limit(500))
    );
    return snap.docs.map((d) => docToInquiry(d.id, d.data() as Record<string, unknown>));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchInquiryByIdFromFirestore(id: string): Promise<Inquiry | null> {
  const path = `inquiries/${id}`;
  try {
    const snap = await getDoc(doc(db, 'inquiries', id));
    if (!snap.exists()) return null;
    return docToInquiry(snap.id, snap.data() as Record<string, unknown>);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function lookupInquiryByRefAndPhoneFromFirestore(
  refCode: string,
  phone: string
): Promise<Inquiry | null> {
  const cleanRef = normalizeAsciiDigits(refCode).trim().toLowerCase();
  const digits = normalizeAsciiDigits(phone).replace(/[^\d]/g, '');
  if (!cleanRef || digits.length < 8) {
    throw new Error('يرجى إدخال كود المتابعة ورقم التليفون الصحيح (8 أرقام على الأقل).');
  }

  const all = await fetchAllInquiriesFromFirestore();
  const isNumericQuery = /^\d+$/.test(cleanRef);
  const matched = all.find((item) => {
    const itemRef = item.referenceCode.trim().toLowerCase();
    if (itemRef === cleanRef) return true;
    if (isNumericQuery && /^\d+$/.test(itemRef)) {
      return Number.parseInt(itemRef, 10) === Number.parseInt(cleanRef, 10);
    }
    return false;
  });
  if (!matched) return null;

  const itemDigits = matched.senderPhone.replace(/[^\d]/g, '');
  const phoneMatches =
    itemDigits === digits ||
    (itemDigits.length >= 8 && (itemDigits.endsWith(digits) || digits.endsWith(itemDigits)));

  return phoneMatches ? matched : null;
}

export async function createInquiryInFirestore(
  payload: Partial<CreateInquiryPayload>,
  actor?: { id: string; name: string }
): Promise<Inquiry> {
  const type = payload.type === 'complaint' ? 'complaint' : 'inquiry';
  const senderName = (payload.senderName ?? '').trim().slice(0, 120);
  const senderPhone = normalizeAsciiDigits((payload.senderPhone ?? '').trim()).slice(0, 20);
  const subject = (payload.subject ?? '').trim().slice(0, 160);
  const message = (payload.message ?? '').trim().slice(0, 1500);

  if (senderName.length < 3) {
    throw new Error('يرجى إدخال الاسم كاملاً (3 أحرف على الأقل).');
  }
  if (!/^[\d+\-\s]{8,16}$/.test(senderPhone)) {
    throw new Error('يرجى إدخال رقم تليفون صحيح.');
  }
  if (subject.length < 3) {
    throw new Error('يرجى كتابة عنوان مختصر للشكوى أو الاستفسار (3 أحرف على الأقل).');
  }
  if (message.length < 5) {
    throw new Error('يرجى كتابة تفاصيل الشكوى أو الاستفسار (5 أحرف على الأقل).');
  }

  let clinicId: string | undefined;
  let clinicName: string | undefined;
  if (typeof payload.clinicId === 'string' && payload.clinicId.trim()) {
    const { clinics } = await readConfigFromFirestore();
    const found = clinics.find((c) => c.id === payload.clinicId!.trim());
    if (!found) {
      throw new Error('العيادة المحددة غير موجودة.');
    }
    clinicId = sanitizeId(found.id);
    clinicName = found.name.slice(0, 120);
  }

  const existingInquiries = await fetchAllInquiriesFromFirestore();
  let maxNumericRef = 0;
  for (const item of existingInquiries) {
    const trimmed = item.referenceCode.trim();
    if (/^\d+$/.test(trimmed)) {
      const parsed = Number.parseInt(trimmed, 10);
      if (Number.isFinite(parsed) && parsed > maxNumericRef) {
        maxNumericRef = parsed;
      }
    }
  }
  const referenceCode = String(maxNumericRef + 1).padStart(2, '0');
  const inquiryId = sanitizeId(`inq-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`);

  const inquiryDoc: Record<string, unknown> = {
    id: inquiryId,
    referenceCode,
    type,
    senderName,
    senderPhone,
    subject,
    message,
    status: 'open',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  if (clinicId && clinicName) {
    inquiryDoc.clinicId = clinicId;
    inquiryDoc.clinicName = clinicName;
  }

  const cleanCreatorId = actor?.id?.trim().slice(0, 128);
  const cleanCreatorName = actor?.name?.trim().slice(0, 120);
  if (cleanCreatorId && cleanCreatorName) {
    inquiryDoc.createdById = cleanCreatorId;
    inquiryDoc.createdByName = cleanCreatorName;
  }

  const path = `inquiries/${inquiryId}`;
  try {
    await setDoc(doc(db, 'inquiries', inquiryId), inquiryDoc);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }

  return {
    id: inquiryId,
    referenceCode,
    type,
    senderName,
    senderPhone,
    clinicId,
    clinicName,
    subject,
    message,
    status: 'open',
    createdAt: new Date().toISOString(),
    createdById: cleanCreatorId || undefined,
    createdByName: cleanCreatorName || undefined,
  };
}

export async function updateInquiryInFirestore(
  id: string,
  updates: {
    status?: InquiryStatus;
    adminReply?: string;
  },
  actor?: { id: string; name: string }
): Promise<Inquiry> {
  const existing = await fetchInquiryByIdFromFirestore(id);
  if (!existing) {
    throw new Error('لم يتم العثور على الشكوى أو الاستفسار المطلوب.');
  }

  const patch: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };

  const trimmedReply =
    typeof updates.adminReply === 'string' ? updates.adminReply.trim().slice(0, 1500) : undefined;

  if (trimmedReply !== undefined) {
    patch.adminReply = trimmedReply;
    if (trimmedReply.length > 0) {
      patch.repliedAt = serverTimestamp();
    }
  }

  const cleanActorId = actor?.id?.trim().slice(0, 128);
  const cleanActorName = actor?.name?.trim().slice(0, 120);
  if (cleanActorId && cleanActorName && (trimmedReply !== undefined || updates.status !== undefined)) {
    patch.repliedById = cleanActorId;
    patch.repliedByName = cleanActorName;
  }

  if (updates.status === 'open' || updates.status === 'replied' || updates.status === 'closed') {
    patch.status = updates.status;
  } else if (trimmedReply && trimmedReply.length > 0 && existing.status === 'open') {
    patch.status = 'replied';
  }

  const path = `inquiries/${id}`;
  try {
    await updateDoc(doc(db, 'inquiries', id), patch);
    const refreshed = await fetchInquiryByIdFromFirestore(id);
    return refreshed ?? existing;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteInquiryInFirestore(id: string): Promise<boolean> {
  const existing = await fetchInquiryByIdFromFirestore(id);
  if (!existing) return false;
  const path = `inquiries/${id}`;
  try {
    await deleteDoc(doc(db, 'inquiries', id));
    return true;
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

/* ==================== Role Permissions (appConfig/rolePermissions) ==================== */

export async function readRolePermissionsFromFirestore(): Promise<RolePermissionsMap> {
  const path = 'appConfig/rolePermissions';
  try {
    const snap = await getDoc(doc(db, 'appConfig', 'rolePermissions'));
    if (!snap.exists()) {
      return DEFAULT_ROLE_PERMISSIONS;
    }
    const data = snap.data() as Record<string, unknown>;
    return sanitizeRolePermissionsMap(data.roles);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function saveRolePermissionsInFirestore(
  roles: RolePermissionsMap,
  updatedByName?: string
): Promise<RolePermissionsMap> {
  const path = 'appConfig/rolePermissions';
  const sanitized = sanitizeRolePermissionsMap(roles);
  const payload: Record<string, unknown> = {
    roles: sanitized,
    updatedAt: serverTimestamp(),
  };
  const cleanName = typeof updatedByName === 'string' ? updatedByName.trim().slice(0, 120) : '';
  if (cleanName) {
    payload.updatedByName = cleanName;
  }
  try {
    await setDoc(doc(db, 'appConfig', 'rolePermissions'), payload);
    return sanitized;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export function subscribeToRolePermissionsFromFirestore(
  onUpdate: (roles: RolePermissionsMap) => void,
  onError?: (error: unknown) => void
): () => void {
  return onSnapshot(
    doc(db, 'appConfig', 'rolePermissions'),
    (snap) => {
      if (!snap.exists()) {
        onUpdate(DEFAULT_ROLE_PERMISSIONS);
        return;
      }
      const data = snap.data() as Record<string, unknown>;
      onUpdate(sanitizeRolePermissionsMap(data.roles));
    },
    (error) => {
      console.error('Firestore rolePermissions listener error:', error);
      onError?.(error);
    }
  );
}

/* ==================== Medical Inventory (/inventoryItems) ==================== */

function normalizeInventoryCategory(raw: unknown): InventoryCategory {
  if (
    raw === 'consumables' ||
    raw === 'medications' ||
    raw === 'sterilization' ||
    raw === 'equipment' ||
    raw === 'lab'
  ) {
    return raw;
  }
  return 'consumables';
}

function docToInventoryItem(id: string, data: Record<string, unknown>): InventoryItem {
  return {
    id,
    name: String(data.name ?? ''),
    category: normalizeInventoryCategory(data.category),
    unit: String(data.unit ?? 'قطعة'),
    quantity: Number.isFinite(Number(data.quantity)) ? Number(data.quantity) : 0,
    minStock: Number.isFinite(Number(data.minStock)) ? Number(data.minStock) : 0,
    unitCost: Number.isFinite(Number(data.unitCost)) ? Number(data.unitCost) : 0,
    supplier:
      typeof data.supplier === 'string' && data.supplier.trim() ? data.supplier.trim() : undefined,
    expiryDate:
      typeof data.expiryDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(data.expiryDate)
        ? data.expiryDate
        : undefined,
    notes: typeof data.notes === 'string' && data.notes.trim() ? data.notes.trim() : undefined,
    lastMovementNote:
      typeof data.lastMovementNote === 'string' && data.lastMovementNote.trim()
        ? data.lastMovementNote.trim()
        : undefined,
    updatedByName:
      typeof data.updatedByName === 'string' && data.updatedByName.trim()
        ? data.updatedByName.trim()
        : undefined,
    createdAt: toIsoString(data.createdAt),
    updatedAt: toIsoString(data.updatedAt),
  };
}

export async function fetchAllInventoryFromFirestore(): Promise<InventoryItem[]> {
  const path = 'inventoryItems';
  try {
    const snap = await getDocs(
      query(collection(db, path), orderBy('updatedAt', 'desc'), limit(500))
    );
    return snap.docs.map((d) => docToInventoryItem(d.id, d.data() as Record<string, unknown>));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export function subscribeToInventoryFromFirestore(
  onUpdate: (items: InventoryItem[]) => void,
  onError?: (error: unknown) => void
): () => void {
  const path = 'inventoryItems';
  const q = query(collection(db, path), orderBy('updatedAt', 'desc'), limit(500));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs.map((d) =>
        docToInventoryItem(d.id, d.data() as Record<string, unknown>)
      );
      onUpdate(list);
    },
    (error) => {
      console.error('Firestore inventory listener error:', error);
      onError?.(error);
    }
  );
}

export async function fetchInventoryItemByIdFromFirestore(
  id: string
): Promise<InventoryItem | null> {
  const cleanId = sanitizeId(id);
  const path = `inventoryItems/${cleanId}`;
  try {
    const snap = await getDoc(doc(db, 'inventoryItems', cleanId));
    if (!snap.exists()) return null;
    return docToInventoryItem(snap.id, snap.data() as Record<string, unknown>);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function createInventoryItemInFirestore(
  payload: Partial<CreateInventoryItemPayload>,
  actorName?: string
): Promise<InventoryItem> {
  const name = (payload.name ?? '').trim().slice(0, 140);
  const unit = (payload.unit ?? 'قطعة').trim().slice(0, 40) || 'قطعة';
  const category = normalizeInventoryCategory(payload.category);
  const quantity = Number(payload.quantity ?? 0);
  const minStock = Number(payload.minStock ?? 0);
  const unitCost = Number(payload.unitCost ?? 0);

  if (name.length < 2) {
    throw new Error('يرجى إدخال اسم الصنف أو المستلزم الطبي (حرفان على الأقل).');
  }
  if (!Number.isFinite(quantity) || quantity < 0 || quantity > 1000000) {
    throw new Error('يرجى إدخال كمية صحيحة (0 أو أكثر).');
  }
  if (!Number.isFinite(minStock) || minStock < 0 || minStock > 1000000) {
    throw new Error('يرجى إدخال حد تنبيه صحيح للنواقص (0 أو أكثر).');
  }
  if (!Number.isFinite(unitCost) || unitCost < 0 || unitCost > 1000000) {
    throw new Error('يرجى إدخال تكلفة الوحدة بشكل صحيح.');
  }

  const supplier =
    typeof payload.supplier === 'string' ? payload.supplier.trim().slice(0, 140) : '';
  const expiryDateRaw =
    typeof payload.expiryDate === 'string' ? payload.expiryDate.trim() : '';
  if (expiryDateRaw && !/^\d{4}-\d{2}-\d{2}$/.test(expiryDateRaw)) {
    throw new Error('صيغة تاريخ الصلاحية غير صالحة.');
  }
  const notes = typeof payload.notes === 'string' ? payload.notes.trim().slice(0, 300) : '';
  const cleanActor = typeof actorName === 'string' ? actorName.trim().slice(0, 120) : '';

  const itemId = sanitizeId(`inv-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`);
  const roundedQty = Math.round(quantity * 100) / 100;
  const roundedMin = Math.round(minStock * 100) / 100;
  const roundedCost = Math.round(unitCost * 100) / 100;

  const docData: Record<string, unknown> = {
    id: itemId,
    name,
    category,
    unit,
    quantity: roundedQty,
    minStock: roundedMin,
    unitCost: roundedCost,
    lastMovementNote: `إضافة صنف برصيد ابتدائي (${roundedQty} ${unit})`.slice(0, 200),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  if (supplier) docData.supplier = supplier;
  if (expiryDateRaw) docData.expiryDate = expiryDateRaw;
  if (notes) docData.notes = notes;
  if (cleanActor) docData.updatedByName = cleanActor;

  const path = `inventoryItems/${itemId}`;
  try {
    await setDoc(doc(db, 'inventoryItems', itemId), docData);
    const created = await fetchInventoryItemByIdFromFirestore(itemId);
    if (created) return created;
    const nowIso = new Date().toISOString();
    return {
      id: itemId,
      name,
      category,
      unit,
      quantity: roundedQty,
      minStock: roundedMin,
      unitCost: roundedCost,
      ...(supplier ? { supplier } : {}),
      ...(expiryDateRaw ? { expiryDate: expiryDateRaw } : {}),
      ...(notes ? { notes } : {}),
      lastMovementNote: String(docData.lastMovementNote),
      ...(cleanActor ? { updatedByName: cleanActor } : {}),
      createdAt: nowIso,
      updatedAt: nowIso,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateInventoryItemInFirestore(
  id: string,
  updates: Partial<CreateInventoryItemPayload> & { lastMovementNote?: string },
  actorName?: string
): Promise<InventoryItem> {
  const cleanId = sanitizeId(id);
  const existing = await fetchInventoryItemByIdFromFirestore(cleanId);
  if (!existing) {
    throw new Error('الصنف المطلوب غير موجود في المخزون.');
  }

  const patch: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };

  if (typeof updates.name === 'string') {
    const cleanName = updates.name.trim().slice(0, 140);
    if (cleanName.length < 2) {
      throw new Error('اسم الصنف يجب أن لا يقل عن حرفين.');
    }
    patch.name = cleanName;
  }
  if (updates.category !== undefined) {
    patch.category = normalizeInventoryCategory(updates.category);
  }
  if (typeof updates.unit === 'string') {
    const cleanUnit = updates.unit.trim().slice(0, 40);
    if (!cleanUnit) {
      throw new Error('يرجى تحديد وحدة القياس.');
    }
    patch.unit = cleanUnit;
  }
  if (updates.quantity !== undefined) {
    const qty = Number(updates.quantity);
    if (!Number.isFinite(qty) || qty < 0 || qty > 1000000) {
      throw new Error('الكمية المدخلة غير صالحة.');
    }
    patch.quantity = Math.round(qty * 100) / 100;
  }
  if (updates.minStock !== undefined) {
    const min = Number(updates.minStock);
    if (!Number.isFinite(min) || min < 0 || min > 1000000) {
      throw new Error('حد النواقص المدخل غير صالح.');
    }
    patch.minStock = Math.round(min * 100) / 100;
  }
  if (updates.unitCost !== undefined) {
    const cost = Number(updates.unitCost);
    if (!Number.isFinite(cost) || cost < 0 || cost > 1000000) {
      throw new Error('سعر الوحدة المدخل غير صالح.');
    }
    patch.unitCost = Math.round(cost * 100) / 100;
  }
  if (typeof updates.supplier === 'string') {
    const cleanSup = updates.supplier.trim().slice(0, 140);
    patch.supplier = cleanSup ? cleanSup : deleteField();
  }
  if (typeof updates.expiryDate === 'string') {
    const cleanExp = updates.expiryDate.trim();
    if (cleanExp && !/^\d{4}-\d{2}-\d{2}$/.test(cleanExp)) {
      throw new Error('صيغة تاريخ الصلاحية غير صالحة.');
    }
    patch.expiryDate = cleanExp ? cleanExp : deleteField();
  }
  if (typeof updates.notes === 'string') {
    const cleanNotes = updates.notes.trim().slice(0, 300);
    patch.notes = cleanNotes ? cleanNotes : deleteField();
  }
  if (typeof updates.lastMovementNote === 'string' && updates.lastMovementNote.trim()) {
    patch.lastMovementNote = updates.lastMovementNote.trim().slice(0, 200);
  }
  const cleanActor = typeof actorName === 'string' ? actorName.trim().slice(0, 120) : '';
  if (cleanActor) {
    patch.updatedByName = cleanActor;
  }

  const path = `inventoryItems/${cleanId}`;
  try {
    await updateDoc(doc(db, 'inventoryItems', cleanId), patch);
    const refreshed = await fetchInventoryItemByIdFromFirestore(cleanId);
    return refreshed ?? existing;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function adjustInventoryQuantityInFirestore(
  id: string,
  delta: number,
  note?: string,
  actorName?: string
): Promise<InventoryItem> {
  const cleanId = sanitizeId(id);
  const existing = await fetchInventoryItemByIdFromFirestore(cleanId);
  if (!existing) {
    throw new Error('الصنف المطلوب غير موجود في المخزون.');
  }
  if (!Number.isFinite(delta) || delta === 0) {
    throw new Error('يرجى إدخال كمية صحيحة للحركة.');
  }
  const nextQty = Math.round((existing.quantity + delta) * 100) / 100;
  if (nextQty < 0) {
    throw new Error(
      `الكمية المتاحة حالياً (${existing.quantity} ${existing.unit}) لا تكفي لصرف ${Math.abs(delta)}.`
    );
  }
  if (nextQty > 1000000) {
    throw new Error('الكمية الإجمالية تتجاوز الحد الأقصى المسموح.');
  }

  const actionLabel = delta > 0 ? `وارد (+${delta})` : `منصرف (${delta})`;
  const movementNote = note?.trim()
    ? `${actionLabel}: ${note.trim()}`
    : `${actionLabel} — الرصيد الحالي ${nextQty} ${existing.unit}`;

  return updateInventoryItemInFirestore(
    cleanId,
    {
      quantity: nextQty,
      lastMovementNote: movementNote.slice(0, 200),
    },
    actorName
  );
}

export async function deleteInventoryItemInFirestore(id: string): Promise<boolean> {
  const cleanId = sanitizeId(id);
  const existing = await fetchInventoryItemByIdFromFirestore(cleanId);
  if (!existing) return false;
  const path = `inventoryItems/${cleanId}`;
  try {
    await deleteDoc(doc(db, 'inventoryItems', cleanId));
    return true;
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

/* ==================== Treasury & Expenses (/treasuryEntries) ==================== */

function normalizeTreasuryType(raw: unknown): TreasuryEntryType {
  return raw === 'income' ? 'income' : 'expense';
}

function normalizeTreasuryPaymentMethod(raw: unknown): TreasuryPaymentMethod {
  if (raw === 'transfer' || raw === 'card') return raw;
  return 'cash';
}

function docToTreasuryEntry(id: string, data: Record<string, unknown>): TreasuryEntry {
  return {
    id,
    type: normalizeTreasuryType(data.type),
    category: String(data.category ?? 'مصروفات عامة'),
    title: String(data.title ?? ''),
    amount: Number.isFinite(Number(data.amount)) ? Number(data.amount) : 0,
    paymentMethod: normalizeTreasuryPaymentMethod(data.paymentMethod),
    date: typeof data.date === 'string' && data.date ? data.date : getCairoTodayIso(),
    recipient:
      typeof data.recipient === 'string' && data.recipient.trim()
        ? data.recipient.trim()
        : undefined,
    notes: typeof data.notes === 'string' && data.notes.trim() ? data.notes.trim() : undefined,
    createdById:
      typeof data.createdById === 'string' && data.createdById.trim()
        ? data.createdById.trim()
        : undefined,
    createdByName:
      typeof data.createdByName === 'string' && data.createdByName.trim()
        ? data.createdByName.trim()
        : undefined,
    createdAt: toIsoString(data.createdAt),
    updatedAt: toIsoString(data.updatedAt),
  };
}

export async function fetchAllTreasuryEntriesFromFirestore(): Promise<TreasuryEntry[]> {
  const path = 'treasuryEntries';
  try {
    const snap = await getDocs(
      query(collection(db, path), orderBy('createdAt', 'desc'), limit(500))
    );
    return snap.docs.map((d) => docToTreasuryEntry(d.id, d.data() as Record<string, unknown>));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export function subscribeToTreasuryFromFirestore(
  onUpdate: (entries: TreasuryEntry[]) => void,
  onError?: (error: unknown) => void
): () => void {
  const path = 'treasuryEntries';
  const q = query(collection(db, path), orderBy('createdAt', 'desc'), limit(500));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs.map((d) =>
        docToTreasuryEntry(d.id, d.data() as Record<string, unknown>)
      );
      onUpdate(list);
    },
    (error) => {
      console.error('Firestore treasury listener error:', error);
      onError?.(error);
    }
  );
}

export async function fetchTreasuryEntryByIdFromFirestore(
  id: string
): Promise<TreasuryEntry | null> {
  const cleanId = sanitizeId(id);
  const path = `treasuryEntries/${cleanId}`;
  try {
    const snap = await getDoc(doc(db, 'treasuryEntries', cleanId));
    if (!snap.exists()) return null;
    return docToTreasuryEntry(snap.id, snap.data() as Record<string, unknown>);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function createTreasuryEntryInFirestore(
  payload: Partial<CreateTreasuryEntryPayload>,
  actor?: { id: string; name: string }
): Promise<TreasuryEntry> {
  const type = normalizeTreasuryType(payload.type);
  const category = (payload.category ?? '').trim().slice(0, 80);
  const title = (payload.title ?? '').trim().slice(0, 160);
  const amount = Number(payload.amount);
  const paymentMethod = normalizeTreasuryPaymentMethod(payload.paymentMethod);
  const date = (payload.date ?? '').trim() || getCairoTodayIso();

  if (category.length < 2) {
    throw new Error('يرجى تحديد بند أو تصنيف الحركة المالية.');
  }
  if (title.length < 2) {
    throw new Error('يرجى إدخال بيان أو وصف الحركة المالية (حرفان على الأقل).');
  }
  if (!Number.isFinite(amount) || amount <= 0 || amount > 10000000) {
    throw new Error('يرجى إدخال مبلغ صحيح أكبر من 0.');
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    throw new Error('صيغة التاريخ غير صالحة.');
  }

  const recipient =
    typeof payload.recipient === 'string' ? payload.recipient.trim().slice(0, 140) : '';
  const notes = typeof payload.notes === 'string' ? payload.notes.trim().slice(0, 400) : '';
  const cleanActorId = actor?.id?.trim().slice(0, 128) ?? '';
  const cleanActorName = actor?.name?.trim().slice(0, 120) ?? '';
  const roundedAmount = Math.round(amount * 100) / 100;
  const entryId = sanitizeId(`trs-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`);

  const docData: Record<string, unknown> = {
    id: entryId,
    type,
    category,
    title,
    amount: roundedAmount,
    paymentMethod,
    date,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  if (recipient) docData.recipient = recipient;
  if (notes) docData.notes = notes;
  if (cleanActorId && cleanActorName) {
    docData.createdById = cleanActorId;
    docData.createdByName = cleanActorName;
  }

  const path = `treasuryEntries/${entryId}`;
  try {
    await setDoc(doc(db, 'treasuryEntries', entryId), docData);
    const created = await fetchTreasuryEntryByIdFromFirestore(entryId);
    if (created) return created;
    const nowIso = new Date().toISOString();
    return {
      id: entryId,
      type,
      category,
      title,
      amount: roundedAmount,
      paymentMethod,
      date,
      ...(recipient ? { recipient } : {}),
      ...(notes ? { notes } : {}),
      ...(cleanActorId ? { createdById: cleanActorId } : {}),
      ...(cleanActorName ? { createdByName: cleanActorName } : {}),
      createdAt: nowIso,
      updatedAt: nowIso,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteTreasuryEntryInFirestore(id: string): Promise<boolean> {
  const cleanId = sanitizeId(id);
  const existing = await fetchTreasuryEntryByIdFromFirestore(cleanId);
  if (!existing) return false;
  const path = `treasuryEntries/${cleanId}`;
  try {
    await deleteDoc(doc(db, 'treasuryEntries', cleanId));
    return true;
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

/* ==================== System Requirements & Development Tracker (/systemRequirements) ==================== */

function normalizeSystemRequirementCategory(raw: unknown): SystemRequirementCategory {
  if (
    raw === 'clinical' ||
    raw === 'security' ||
    raw === 'operations' ||
    raw === 'ui' ||
    raw === 'performance'
  ) {
    return raw;
  }
  return 'operations';
}

function normalizeSystemRequirementPriority(raw: unknown): SystemRequirementPriority {
  if (raw === 'low' || raw === 'medium' || raw === 'high' || raw === 'critical') {
    return raw;
  }
  return 'medium';
}

function normalizeSystemRequirementStatus(raw: unknown): SystemRequirementStatus {
  if (raw === 'proposed' || raw === 'in_progress' || raw === 'released') {
    return raw;
  }
  return 'proposed';
}

function docToSystemRequirement(
  id: string,
  data: Record<string, unknown>
): SystemRequirement {
  return {
    id,
    title: typeof data.title === 'string' ? data.title.trim() : '',
    details:
      typeof data.details === 'string' && data.details.trim() ? data.details.trim() : undefined,
    category: normalizeSystemRequirementCategory(data.category),
    priority: normalizeSystemRequirementPriority(data.priority),
    status: normalizeSystemRequirementStatus(data.status),
    requestedByName:
      typeof data.requestedByName === 'string' && data.requestedByName.trim()
        ? data.requestedByName.trim()
        : undefined,
    targetVersion:
      typeof data.targetVersion === 'string' && data.targetVersion.trim()
        ? data.targetVersion.trim()
        : undefined,
    notes: typeof data.notes === 'string' && data.notes.trim() ? data.notes.trim() : undefined,
    createdAt: toIsoString(data.createdAt),
    updatedAt: toIsoString(data.updatedAt),
  };
}

export async function fetchAllSystemRequirementsFromFirestore(): Promise<SystemRequirement[]> {
  const path = 'systemRequirements';
  try {
    const snap = await getDocs(
      query(collection(db, path), orderBy('createdAt', 'desc'), limit(200))
    );
    return snap.docs.map((d) => docToSystemRequirement(d.id, d.data() as Record<string, unknown>));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchSystemRequirementByIdFromFirestore(
  id: string
): Promise<SystemRequirement | null> {
  const cleanId = sanitizeId(id);
  const path = `systemRequirements/${cleanId}`;
  try {
    const snap = await getDoc(doc(db, 'systemRequirements', cleanId));
    if (!snap.exists()) return null;
    return docToSystemRequirement(snap.id, snap.data() as Record<string, unknown>);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function createSystemRequirementInFirestore(
  payload: Partial<CreateSystemRequirementPayload>,
  requestedByName?: string
): Promise<SystemRequirement> {
  const cleanTitle = (payload.title ?? '').trim().slice(0, 160);
  if (cleanTitle.length < 3) {
    throw new Error('يرجى كتابة عنوان واضح للمتطلب أو التطوير (3 أحرف على الأقل).');
  }
  const cleanDetails =
    typeof payload.details === 'string' ? payload.details.trim().slice(0, 1500) : '';
  const cleanTargetVersion =
    typeof payload.targetVersion === 'string' ? payload.targetVersion.trim().slice(0, 40) : '';
  const cleanNotes = typeof payload.notes === 'string' ? payload.notes.trim().slice(0, 800) : '';
  const cleanRequester =
    typeof requestedByName === 'string' ? requestedByName.trim().slice(0, 120) : '';

  const category = normalizeSystemRequirementCategory(payload.category);
  const priority = normalizeSystemRequirementPriority(payload.priority);
  const reqId = sanitizeId(`req-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`);

  const docData: Record<string, unknown> = {
    id: reqId,
    title: cleanTitle,
    category,
    priority,
    status: 'proposed',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  if (cleanDetails) docData.details = cleanDetails;
  if (cleanRequester) docData.requestedByName = cleanRequester;
  if (cleanTargetVersion) docData.targetVersion = cleanTargetVersion;
  if (cleanNotes) docData.notes = cleanNotes;

  const path = `systemRequirements/${reqId}`;
  try {
    await setDoc(doc(db, 'systemRequirements', reqId), docData);
    const created = await fetchSystemRequirementByIdFromFirestore(reqId);
    if (created) return created;
    const nowIso = new Date().toISOString();
    return {
      id: reqId,
      title: cleanTitle,
      ...(cleanDetails ? { details: cleanDetails } : {}),
      category,
      priority,
      status: 'proposed',
      ...(cleanRequester ? { requestedByName: cleanRequester } : {}),
      ...(cleanTargetVersion ? { targetVersion: cleanTargetVersion } : {}),
      ...(cleanNotes ? { notes: cleanNotes } : {}),
      createdAt: nowIso,
      updatedAt: nowIso,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateSystemRequirementInFirestore(
  id: string,
  updates: UpdateSystemRequirementPayload
): Promise<SystemRequirement> {
  const cleanId = sanitizeId(id);
  const existing = await fetchSystemRequirementByIdFromFirestore(cleanId);
  if (!existing) {
    throw new Error('لم يتم العثور على المتطلب المطلوب.');
  }

  const patch: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };

  if (typeof updates.title === 'string') {
    const cleanTitle = updates.title.trim().slice(0, 160);
    if (cleanTitle.length < 3) {
      throw new Error('عنوان المتطلب يجب أن لا يقل عن 3 أحرف.');
    }
    patch.title = cleanTitle;
  }
  if (typeof updates.details === 'string') {
    const cleanDetails = updates.details.trim().slice(0, 1500);
    patch.details = cleanDetails ? cleanDetails : deleteField();
  }
  if (updates.category !== undefined) {
    patch.category = normalizeSystemRequirementCategory(updates.category);
  }
  if (updates.priority !== undefined) {
    patch.priority = normalizeSystemRequirementPriority(updates.priority);
  }
  if (updates.status !== undefined) {
    patch.status = normalizeSystemRequirementStatus(updates.status);
  }
  if (typeof updates.targetVersion === 'string') {
    const cleanVer = updates.targetVersion.trim().slice(0, 40);
    patch.targetVersion = cleanVer ? cleanVer : deleteField();
  }
  if (typeof updates.notes === 'string') {
    const cleanNotes = updates.notes.trim().slice(0, 800);
    patch.notes = cleanNotes ? cleanNotes : deleteField();
  }

  const path = `systemRequirements/${cleanId}`;
  try {
    await updateDoc(doc(db, 'systemRequirements', cleanId), patch);
    const refreshed = await fetchSystemRequirementByIdFromFirestore(cleanId);
    return refreshed ?? existing;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteSystemRequirementInFirestore(id: string): Promise<boolean> {
  const cleanId = sanitizeId(id);
  const existing = await fetchSystemRequirementByIdFromFirestore(cleanId);
  if (!existing) return false;
  const path = `systemRequirements/${cleanId}`;
  try {
    await deleteDoc(doc(db, 'systemRequirements', cleanId));
    return true;
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

/* ==================== Workspace Operations Modules (/workspaceRecords) ==================== */

const VALID_WORKSPACE_KINDS: readonly WorkspaceRecordKind[] = [
  'doctor',
  'employee',
  'medication',
  'lab_order',
  'due_entry',
  'branch',
  'partner_lab',
];

function normalizeWorkspaceRecordKind(raw: unknown): WorkspaceRecordKind | null {
  if (typeof raw === 'string' && VALID_WORKSPACE_KINDS.includes(raw as WorkspaceRecordKind)) {
    return raw as WorkspaceRecordKind;
  }
  return null;
}

function docToWorkspaceRecord(id: string, data: Record<string, unknown>): WorkspaceRecord {
  const kind = normalizeWorkspaceRecordKind(data.kind) ?? 'doctor';
  return {
    id,
    kind,
    title: typeof data.title === 'string' ? data.title.trim() : '',
    secondaryTitle:
      typeof data.secondaryTitle === 'string' && data.secondaryTitle.trim()
        ? data.secondaryTitle.trim()
        : undefined,
    phone: typeof data.phone === 'string' && data.phone.trim() ? data.phone.trim() : undefined,
    address:
      typeof data.address === 'string' && data.address.trim() ? data.address.trim() : undefined,
    clinicId:
      typeof data.clinicId === 'string' && data.clinicId.trim() ? data.clinicId.trim() : undefined,
    relatedId:
      typeof data.relatedId === 'string' && data.relatedId.trim()
        ? data.relatedId.trim()
        : undefined,
    status: typeof data.status === 'string' && data.status.trim() ? data.status.trim() : undefined,
    amount:
      typeof data.amount === 'number' && Number.isFinite(data.amount) ? data.amount : undefined,
    paidAmount:
      typeof data.paidAmount === 'number' && Number.isFinite(data.paidAmount)
        ? data.paidAmount
        : undefined,
    discountAmount:
      typeof data.discountAmount === 'number' && Number.isFinite(data.discountAmount)
        ? data.discountAmount
        : undefined,
    date: typeof data.date === 'string' && data.date.trim() ? data.date.trim() : undefined,
    schedule:
      typeof data.schedule === 'string' && data.schedule.trim() ? data.schedule.trim() : undefined,
    notes: typeof data.notes === 'string' && data.notes.trim() ? data.notes.trim() : undefined,
    isActive: data.isActive !== false,
    createdByName:
      typeof data.createdByName === 'string' && data.createdByName.trim()
        ? data.createdByName.trim()
        : undefined,
    createdAt: toIsoString(data.createdAt),
    updatedAt: toIsoString(data.updatedAt),
  };
}

export async function fetchAllWorkspaceRecordsFromFirestore(
  kind?: WorkspaceRecordKind
): Promise<WorkspaceRecord[]> {
  const path = 'workspaceRecords';
  try {
    const q = kind
      ? query(
          collection(db, path),
          where('kind', '==', kind),
          orderBy('createdAt', 'desc'),
          limit(500)
        )
      : query(collection(db, path), orderBy('createdAt', 'desc'), limit(500));
    const snap = await getDocs(q);
    return snap.docs.map((d) => docToWorkspaceRecord(d.id, d.data() as Record<string, unknown>));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchWorkspaceRecordByIdFromFirestore(
  id: string
): Promise<WorkspaceRecord | null> {
  const cleanId = sanitizeId(id);
  const path = `workspaceRecords/${cleanId}`;
  try {
    const snap = await getDoc(doc(db, 'workspaceRecords', cleanId));
    if (!snap.exists()) return null;
    return docToWorkspaceRecord(snap.id, snap.data() as Record<string, unknown>);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export function subscribeToWorkspaceRecordsFromFirestore(
  onRecords: (records: WorkspaceRecord[]) => void,
  onError?: (err: unknown) => void
): () => void {
  const q = query(collection(db, 'workspaceRecords'), orderBy('createdAt', 'desc'), limit(500));
  return onSnapshot(
    q,
    (snapshot) => {
      const records = snapshot.docs.map((d) =>
        docToWorkspaceRecord(d.id, d.data() as Record<string, unknown>)
      );
      onRecords(records);
    },
    (error) => {
      onError?.(error);
    }
  );
}

export async function createWorkspaceRecordInFirestore(
  payload: Partial<CreateWorkspaceRecordPayload>,
  createdByName?: string
): Promise<WorkspaceRecord> {
  const kind = normalizeWorkspaceRecordKind(payload.kind);
  if (!kind) {
    throw new Error('نوع السجل غير صالح.');
  }
  const title = (payload.title ?? '').trim().slice(0, 160);
  if (title.length < 2) {
    throw new Error('يرجى إدخال الاسم أو العنوان (حرفان على الأقل).');
  }

  const secondaryTitle =
    typeof payload.secondaryTitle === 'string' ? payload.secondaryTitle.trim().slice(0, 160) : '';
  const phone =
    typeof payload.phone === 'string'
      ? normalizeAsciiDigits(payload.phone).trim().slice(0, 40)
      : '';
  const address = typeof payload.address === 'string' ? payload.address.trim().slice(0, 240) : '';
  const clinicId =
    typeof payload.clinicId === 'string' ? payload.clinicId.trim().slice(0, 128) : '';
  const relatedId =
    typeof payload.relatedId === 'string' ? payload.relatedId.trim().slice(0, 128) : '';
  const status = typeof payload.status === 'string' ? payload.status.trim().slice(0, 40) : '';
  const date = typeof payload.date === 'string' ? payload.date.trim().slice(0, 20) : '';
  const schedule = typeof payload.schedule === 'string' ? payload.schedule.trim().slice(0, 200) : '';
  const notes = typeof payload.notes === 'string' ? payload.notes.trim().slice(0, 800) : '';
  const isActive = payload.isActive !== false;
  const cleanCreator =
    typeof createdByName === 'string' ? createdByName.trim().slice(0, 120) : '';

  let amount: number | undefined;
  if (payload.amount !== undefined) {
    const n = Number(payload.amount);
    if (!Number.isFinite(n) || n < 0 || n > 10000000) {
      throw new Error('يرجى إدخال مبلغ صحيح (من 0 إلى 10,000,000).');
    }
    amount = Math.round(n * 100) / 100;
  }

  let paidAmount: number | undefined;
  if (payload.paidAmount !== undefined) {
    const n = Number(payload.paidAmount);
    if (!Number.isFinite(n) || n < 0 || n > 10000000) {
      throw new Error('يرجى إدخال المبلغ المدفوع بشكل صحيح.');
    }
    paidAmount = Math.round(n * 100) / 100;
  }

  let discountAmount: number | undefined;
  if (payload.discountAmount !== undefined) {
    const n = Number(payload.discountAmount);
    if (!Number.isFinite(n) || n < 0 || n > 10000000) {
      throw new Error('يرجى إدخال قيمة الخصم بشكل صحيح.');
    }
    discountAmount = Math.round(n * 100) / 100;
  }

  const recordId = sanitizeId(`wr-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`);
  const docData: Record<string, unknown> = {
    id: recordId,
    kind,
    title,
    isActive,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  if (secondaryTitle) docData.secondaryTitle = secondaryTitle;
  if (phone) docData.phone = phone;
  if (address) docData.address = address;
  if (clinicId) docData.clinicId = clinicId;
  if (relatedId) docData.relatedId = relatedId;
  if (status) docData.status = status;
  if (amount !== undefined) docData.amount = amount;
  if (paidAmount !== undefined) docData.paidAmount = paidAmount;
  if (discountAmount !== undefined) docData.discountAmount = discountAmount;
  if (date) docData.date = date;
  if (schedule) docData.schedule = schedule;
  if (notes) docData.notes = notes;
  if (cleanCreator) docData.createdByName = cleanCreator;

  const path = `workspaceRecords/${recordId}`;
  try {
    await setDoc(doc(db, 'workspaceRecords', recordId), docData);
    const created = await fetchWorkspaceRecordByIdFromFirestore(recordId);
    if (created) return created;
    const nowIso = new Date().toISOString();
    return {
      id: recordId,
      kind,
      title,
      ...(secondaryTitle ? { secondaryTitle } : {}),
      ...(phone ? { phone } : {}),
      ...(address ? { address } : {}),
      ...(clinicId ? { clinicId } : {}),
      ...(relatedId ? { relatedId } : {}),
      ...(status ? { status } : {}),
      ...(amount !== undefined ? { amount } : {}),
      ...(paidAmount !== undefined ? { paidAmount } : {}),
      ...(discountAmount !== undefined ? { discountAmount } : {}),
      ...(date ? { date } : {}),
      ...(schedule ? { schedule } : {}),
      ...(notes ? { notes } : {}),
      isActive,
      ...(cleanCreator ? { createdByName: cleanCreator } : {}),
      createdAt: nowIso,
      updatedAt: nowIso,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateWorkspaceRecordInFirestore(
  id: string,
  updates: UpdateWorkspaceRecordPayload
): Promise<WorkspaceRecord> {
  const cleanId = sanitizeId(id);
  const existing = await fetchWorkspaceRecordByIdFromFirestore(cleanId);
  if (!existing) {
    throw new Error('لم يتم العثور على السجل المطلوب.');
  }

  const patch: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };

  if (typeof updates.title === 'string') {
    const cleanTitle = updates.title.trim().slice(0, 160);
    if (cleanTitle.length < 2) {
      throw new Error('الاسم أو العنوان يجب أن لا يقل عن حرفين.');
    }
    patch.title = cleanTitle;
  }
  if (typeof updates.secondaryTitle === 'string') {
    const v = updates.secondaryTitle.trim().slice(0, 160);
    patch.secondaryTitle = v ? v : deleteField();
  }
  if (typeof updates.phone === 'string') {
    const v = normalizeAsciiDigits(updates.phone).trim().slice(0, 40);
    patch.phone = v ? v : deleteField();
  }
  if (typeof updates.address === 'string') {
    const v = updates.address.trim().slice(0, 240);
    patch.address = v ? v : deleteField();
  }
  if (typeof updates.clinicId === 'string') {
    const v = updates.clinicId.trim().slice(0, 128);
    patch.clinicId = v ? v : deleteField();
  }
  if (typeof updates.relatedId === 'string') {
    const v = updates.relatedId.trim().slice(0, 128);
    patch.relatedId = v ? v : deleteField();
  }
  if (typeof updates.status === 'string') {
    const v = updates.status.trim().slice(0, 40);
    patch.status = v ? v : deleteField();
  }
  if (updates.amount !== undefined) {
    const n = Number(updates.amount);
    if (!Number.isFinite(n) || n < 0 || n > 10000000) {
      throw new Error('يرجى إدخال مبلغ صحيح.');
    }
    patch.amount = Math.round(n * 100) / 100;
  }
  if (updates.paidAmount !== undefined) {
    const n = Number(updates.paidAmount);
    if (!Number.isFinite(n) || n < 0 || n > 10000000) {
      throw new Error('يرجى إدخال المبلغ المدفوع بشكل صحيح.');
    }
    patch.paidAmount = Math.round(n * 100) / 100;
  }
  if (updates.discountAmount !== undefined) {
    const n = Number(updates.discountAmount);
    if (!Number.isFinite(n) || n < 0 || n > 10000000) {
      throw new Error('يرجى إدخال قيمة الخصم بشكل صحيح.');
    }
    patch.discountAmount = Math.round(n * 100) / 100;
  }
  if (typeof updates.date === 'string') {
    const v = updates.date.trim().slice(0, 20);
    patch.date = v ? v : deleteField();
  }
  if (typeof updates.schedule === 'string') {
    const v = updates.schedule.trim().slice(0, 200);
    patch.schedule = v ? v : deleteField();
  }
  if (typeof updates.notes === 'string') {
    const v = updates.notes.trim().slice(0, 800);
    patch.notes = v ? v : deleteField();
  }
  if (typeof updates.isActive === 'boolean') {
    patch.isActive = updates.isActive;
  }

  const path = `workspaceRecords/${cleanId}`;
  try {
    await updateDoc(doc(db, 'workspaceRecords', cleanId), patch);
    const refreshed = await fetchWorkspaceRecordByIdFromFirestore(cleanId);
    return refreshed ?? existing;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteWorkspaceRecordInFirestore(id: string): Promise<boolean> {
  const cleanId = sanitizeId(id);
  const existing = await fetchWorkspaceRecordByIdFromFirestore(cleanId);
  if (!existing) return false;
  const path = `workspaceRecords/${cleanId}`;
  try {
    await deleteDoc(doc(db, 'workspaceRecords', cleanId));
    return true;
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

