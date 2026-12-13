export type ClinicCategory = string;

export interface ClinicSectionOption {
  id: string;
  label: string;
}

export type BookingStatus = 'confirmed' | 'completed' | 'cancelled';

export type ReceptionVisitStage =
  | 'arrived'
  | 'checked_in'
  | 'waiting'
  | 'in_room'
  | 'completed';

export interface Clinic {
  id: string;
  code: string;
  name: string;
  category: ClinicCategory;
  categoryLabel: string;
  shortDescription: string;
  services: string[];
  durationMinutes: number;
  floor: string;
  workingHours: string;
  workingDays?: number[];
  phone?: string;
  availableSlots: string[];
  dailyLimit: number;
  isClosed: boolean;
}

export interface VisitTypeOption {
  id: string;
  label: string;
  note: string;
  enabled: boolean;
}

export interface CustomBookingField {
  id: string;
  label: string;
  type: 'text' | 'number' | 'select';
  required: boolean;
  options?: string[];
}

export type BookingNoticeTone = 'teal' | 'rose' | 'amber';

export type BookingNoticeIcon = 'clock' | 'alert' | 'megaphone';

export interface BookingNotice {
  id: string;
  text: string;
  tone: BookingNoticeTone;
  icon?: BookingNoticeIcon;
  enabled: boolean;
}

export interface AppSettings {
  centerName: string;
  hotline: string;
  logoUrl?: string;
  showGenderField: boolean;
  showNotesField: boolean;
  showNationalIdField: boolean;
  requireNationalIdField: boolean;
  showAddressField: boolean;
  requireAddressField: boolean;
  visitTypes: VisitTypeOption[];
  customFields: CustomBookingField[];
  bookingNotices?: BookingNotice[];
  bookingPageLocked?: boolean;
  bookingPageLockMessage?: string;
  sections?: ClinicSectionOption[];
  updateAlertEnabled?: boolean;
  updateAlertMessage?: string;
  updateAlertAutoOnData?: boolean;
  updateAlertUpdatedAt?: string;
}

export type ActorRole = 'admin' | 'editor' | 'patient';

export type StationRole = 'admin' | 'secretary' | 'doctor' | 'lab' | 'accounting' | 'inventory';

export type StationPasscodeRole = 'secretary' | 'doctor' | 'lab' | 'accounting' | 'inventory';

export type PublicStationConfiguredMap = Record<StationPasscodeRole, boolean>;

export type StationPasscodeStatusMap = Record<
  StationPasscodeRole,
  { configured: boolean; managedByEnv: boolean; updatedAt?: string }
>;

export interface AuthActor {
  role: 'admin' | 'editor';
  name: string;
  editorId?: string;
  title?: string;
  loginAt?: string;
  stationRole?: StationRole;
  stationLocked?: boolean;
}

export interface ConnectedStationInfo {
  connectionId: string;
  stationRole: StationRole;
  stationLabel: string;
  actorName: string;
  deviceName?: string;
  clinicId?: string;
  ip: string;
  connectedAt: string;
  lastSeenAt: string;
  transport: 'websocket' | 'sse';
}

export interface NetworkAddressInfo {
  interfaceName: string;
  address: string;
  url: string;
}

export interface NetworkInfoResponse {
  port: number;
  hostname: string;
  customLoginUrl?: string;
  localUrls: NetworkAddressInfo[];
  connectedStations: ConnectedStationInfo[];
  wsPath: string;
}

export interface CalledPatientEvent {
  id: string;
  bookingId: string;
  referenceCode: string;
  queueNumber?: number;
  patientName: string;
  clinicId: string;
  clinicName: string;
  calledByName: string;
  calledAt: string;
}

export interface EditorAccount {
  id: string;
  name: string;
  title?: string;
  isActive: boolean;
  lastLoginAt?: string;
  loginCount?: number;
  createdAt: string;
  updatedAt: string;
}

export interface EditorLoginRecord {
  id: string;
  editorId: string;
  editorName: string;
  editorTitle?: string;
  loginAt: string;
}

export interface PublicEditorOption {
  id: string;
  name: string;
  title?: string;
}

export interface Booking {
  id: string;
  referenceCode: string;
  queueNumber?: number;
  clinicId: string;
  clinicName: string;
  visitType: string;
  date: string;
  timeSlot: string;
  patientName: string;
  patientPhone: string;
  patientAge: number;
  patientGender?: 'ذكر' | 'أنثى';
  nationalId?: string;
  address?: string;
  medicalHistory?: string;
  notes: string;
  customValues?: Record<string, string>;
  status: BookingStatus;
  receptionStage?: ReceptionVisitStage;
  cancelReason?: string;
  createdAt: string;
  paidAmount?: number;
  discountAmount?: number;
  paymentNotes?: string;
  completedAt?: string;
  createdById?: string;
  createdByName?: string;
  createdByRole?: ActorRole;
  updatedById?: string;
  updatedByName?: string;
  completedById?: string;
  completedByName?: string;
}

export interface CreateBookingPayload {
  clinicId: string;
  visitType: string;
  date: string;
  timeSlot: string;
  patientName: string;
  patientPhone: string;
  patientAge: number;
  patientGender?: 'ذكر' | 'أنثى';
  nationalId?: string;
  address?: string;
  medicalHistory?: string;
  notes: string;
  customValues?: Record<string, string>;
  bookingSource?: 'staff_app' | 'public_portal';
}

export type InquiryType = 'complaint' | 'inquiry';

export type InquiryStatus = 'open' | 'replied' | 'closed';

export interface Inquiry {
  id: string;
  referenceCode: string;
  type: InquiryType;
  senderName: string;
  senderPhone: string;
  clinicId?: string;
  clinicName?: string;
  subject: string;
  message: string;
  status: InquiryStatus;
  adminReply?: string;
  repliedAt?: string;
  createdAt: string;
  createdById?: string;
  createdByName?: string;
  repliedById?: string;
  repliedByName?: string;
}

export interface CreateInquiryPayload {
  type: InquiryType;
  senderName: string;
  senderPhone: string;
  clinicId?: string;
  subject: string;
  message: string;
  inquirySource?: 'staff_app' | 'public_portal';
}

export interface Room {
  id: string;
  roomNumber: string;
  price: number;
  isLocked: boolean;
  isBooked: boolean;
  notes?: string;
  patientName?: string;
  patientAge?: number;
  diagnosis?: string;
  address?: string;
  patientPhone?: string;
  nationalId?: string;
  treatingDoctor?: string;
  profession?: string;
  doctorPhone?: string;
  paidAmount?: number;
  discountAmount?: number;
  paymentStatus?: 'unpaid' | 'partial' | 'paid';
  paymentMethod?: TreasuryPaymentMethod;
  paymentNotes?: string;
  paidAt?: string;
  sortOrder: number;
}

export type InventoryCategory =
  | 'consumables'
  | 'medications'
  | 'sterilization'
  | 'equipment'
  | 'lab';

export interface InventoryItem {
  id: string;
  name: string;
  category: InventoryCategory;
  unit: string;
  quantity: number;
  minStock: number;
  unitCost: number;
  supplier?: string;
  expiryDate?: string;
  notes?: string;
  lastMovementNote?: string;
  updatedByName?: string;
  createdAt: string;
  updatedAt: string;
}

export interface CreateInventoryItemPayload {
  name: string;
  category: InventoryCategory;
  unit: string;
  quantity: number;
  minStock: number;
  unitCost: number;
  supplier?: string;
  expiryDate?: string;
  notes?: string;
}

export type TreasuryEntryType = 'expense' | 'income';

export type TreasuryPaymentMethod = 'cash' | 'transfer' | 'card';

export interface TreasuryEntry {
  id: string;
  type: TreasuryEntryType;
  category: string;
  title: string;
  amount: number;
  paymentMethod: TreasuryPaymentMethod;
  date: string;
  recipient?: string;
  notes?: string;
  createdById?: string;
  createdByName?: string;
  createdAt: string;
  updatedAt: string;
}

export interface CreateTreasuryEntryPayload {
  type: TreasuryEntryType;
  category: string;
  title: string;
  amount: number;
  paymentMethod: TreasuryPaymentMethod;
  date: string;
  recipient?: string;
  notes?: string;
}

export type UserPermissionRole = 'secretary' | 'doctor' | 'lab' | 'accounting' | 'inventory' | 'editor';

export type RolePermissionKey =
  | 'viewAppointments'
  | 'createBooking'
  | 'completeVisit'
  | 'cancelOrDeleteBooking'
  | 'callPatient'
  | 'manageRooms'
  | 'viewAccounting'
  | 'manageTreasury'
  | 'viewInventory'
  | 'manageInventory'
  | 'viewReports'
  | 'manageComplaints';

export type RolePermissionsSet = Record<RolePermissionKey, boolean>;

export type RolePermissionsMap = Record<UserPermissionRole, RolePermissionsSet>;

export type SystemRequirementCategory =
  | 'clinical'
  | 'security'
  | 'operations'
  | 'ui'
  | 'performance';

export type SystemRequirementPriority = 'low' | 'medium' | 'high' | 'critical';

export type SystemRequirementStatus = 'proposed' | 'in_progress' | 'released';

export interface SystemRequirement {
  id: string;
  title: string;
  details?: string;
  category: SystemRequirementCategory;
  priority: SystemRequirementPriority;
  status: SystemRequirementStatus;
  requestedByName?: string;
  targetVersion?: string;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export interface CreateSystemRequirementPayload {
  title: string;
  details?: string;
  category: SystemRequirementCategory;
  priority: SystemRequirementPriority;
  targetVersion?: string;
  notes?: string;
}

export interface UpdateSystemRequirementPayload {
  title?: string;
  details?: string;
  category?: SystemRequirementCategory;
  priority?: SystemRequirementPriority;
  status?: SystemRequirementStatus;
  targetVersion?: string;
  notes?: string;
}

export type WorkspaceRecordKind =
  | 'doctor'
  | 'employee'
  | 'medication'
  | 'lab_order'
  | 'due_entry'
  | 'branch'
  | 'partner_lab';

export interface WorkspaceRecord {
  id: string;
  kind: WorkspaceRecordKind;
  title: string;
  secondaryTitle?: string;
  phone?: string;
  address?: string;
  clinicId?: string;
  relatedId?: string;
  status?: string;
  amount?: number;
  paidAmount?: number;
  discountAmount?: number;
  date?: string;
  schedule?: string;
  notes?: string;
  isActive: boolean;
  createdByName?: string;
  createdAt: string;
  updatedAt: string;
}

export interface CreateWorkspaceRecordPayload {
  kind: WorkspaceRecordKind;
  title: string;
  secondaryTitle?: string;
  phone?: string;
  address?: string;
  clinicId?: string;
  relatedId?: string;
  status?: string;
  amount?: number;
  paidAmount?: number;
  discountAmount?: number;
  date?: string;
  schedule?: string;
  notes?: string;
  isActive?: boolean;
  paymentMethod?: TreasuryPaymentMethod;
}

export interface UpdateWorkspaceRecordPayload {
  title?: string;
  secondaryTitle?: string;
  phone?: string;
  address?: string;
  clinicId?: string;
  relatedId?: string;
  status?: string;
  amount?: number;
  paidAmount?: number;
  discountAmount?: number;
  date?: string;
  schedule?: string;
  notes?: string;
  isActive?: boolean;
  paymentMethod?: TreasuryPaymentMethod;
}



