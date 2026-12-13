import { useMemo, useState, type FormEvent } from 'react';
import {
  CheckCircle2,
  Clock,
  Edit3,
  FileText,
  FlaskConical,
  MapPin,
  Phone,
  Pill,
  Plus,
  Search,
  Stethoscope,
  Trash2,
  UserCog,
  Users,
  X,
} from 'lucide-react';
import type {
  Booking,
  Clinic,
  CreateWorkspaceRecordPayload,
  Room,
  TreasuryEntry,
  TreasuryPaymentMethod,
  UpdateWorkspaceRecordPayload,
  WorkspaceRecord,
  WorkspaceRecordKind,
} from '../types.ts';
import { formatIsoDateArabic, getCairoTodayIso } from '../utils/dates.ts';
import { PatientReportModal } from './PatientReportModal.tsx';

export type WorkspaceModuleMode =
  | 'patients'
  | 'doctors'
  | 'employees'
  | 'medications'
  | 'lab-orders';

interface WorkspaceModulesViewProps {
  mode: WorkspaceModuleMode;
  records: WorkspaceRecord[];
  clinics: Clinic[];
  bookings: Booking[];
  rooms: Room[];
  centerName: string;
  hotline: string;
  loading: boolean;
  onCreateRecord: (payload: CreateWorkspaceRecordPayload) => Promise<WorkspaceRecord>;
  onUpdateRecord: (id: string, payload: UpdateWorkspaceRecordPayload) => Promise<WorkspaceRecord>;
  onDeleteRecord: (id: string) => Promise<void>;
  onCollectDue: (
    id: string,
    payload: { collectedAmount?: number; paymentMethod: TreasuryPaymentMethod; notes?: string }
  ) => Promise<{ record: WorkspaceRecord; treasuryEntry?: TreasuryEntry } | void>;
  onDeliverLabOrder?: (
    id: string,
    paymentMethod?: TreasuryPaymentMethod
  ) => Promise<{ record: WorkspaceRecord; treasuryEntry?: TreasuryEntry }>;
  onJumpToBooking?: () => void;
}

interface PatientSummaryRow {
  key: string;
  patientName: string;
  patientPhone: string;
  patientAge: number;
  patientGender?: 'ذكر' | 'أنثى';
  nationalId?: string;
  address?: string;
  medicalHistory?: string;
  bookings: Booking[];
  totalVisits: number;
  completedVisits: number;
  lastVisitDate: string;
  activeRoomNumber?: string;
}

const MODE_KIND_MAP: Record<Exclude<WorkspaceModuleMode, 'patients'>, WorkspaceRecordKind> = {
  doctors: 'doctor',
  employees: 'employee',
  medications: 'medication',
  'lab-orders': 'lab_order',
};

const MODULE_META: Record<
  WorkspaceModuleMode,
  {
    title: string;
    subtitle: string;
    addButtonLabel: string;
    searchPlaceholder: string;
    icon: typeof Users;
  }
> = {
  patients: {
    title: 'ملفات المرضى',
    subtitle: 'قاعدة بيانات المرضى الموحدة — البحث بالاسم أو الهاتف أو الرقم القومي واستعراض السجل الطبي والمالي.',
    addButtonLabel: 'حجز موعد لمريض',
    searchPlaceholder: 'ابحث باسم المريض، التليفون، الرقم القومي، أو العنوان...',
    icon: Users,
  },
  doctors: {
    title: 'إدارة الدكاترة والأطباء',
    subtitle: 'بيانات الأطباء، التخصصات، أرقام التواصل، مواعيد العمل، وأسعار الكشف بالمركز.',
    addButtonLabel: 'إضافة طبيب جديد',
    searchPlaceholder: 'ابحث باسم الطبيب، التخصص، أو الهاتف...',
    icon: Stethoscope,
  },
  employees: {
    title: 'شؤون الموظفين وطاقم العمل',
    subtitle: 'سجل الموظفين والتمريض والإداريين بمواعيد الشيفت والرواتب الشهرية.',
    addButtonLabel: 'إضافة موظف جديد',
    searchPlaceholder: 'ابحث باسم الموظف، الوظيفة، أو الهاتف...',
    icon: UserCog,
  },
  medications: {
    title: 'أدوية للروشتات',
    subtitle: 'قائمة الأدوية المعتمدة والجرعات الافتراضية لتسهيل الإدخال السريع في روشتات الأطباء.',
    addButtonLabel: 'إضافة دواء للروشتات',
    searchPlaceholder: 'ابحث باسم الدواء، التركيز، أو الجرعة...',
    icon: Pill,
  },
  'lab-orders': {
    title: 'المعمل وطلبات التحاليل',
    subtitle: 'متابعة طلبات التحاليل، وحالة النتائج وتأكيد الدفع من الحسابات.',
    addButtonLabel: 'تسجيل طلب تحليل',
    searchPlaceholder: 'ابحث باسم المريض، التحليل، أو التليفون...',
    icon: FlaskConical,
  },
};

const LAB_STATUS_LABELS: Record<string, { label: string; cls: string }> = {
  pending: {
    label: 'قيد التنفيذ',
    cls: 'bg-amber-50 text-amber-800 border-amber-200',
  },
  ready: {
    label: 'النتيجة جاهزة',
    cls: 'bg-sky-50 text-sky-800 border-sky-200',
  },
  delivered: {
    label: 'تم التسليم',
    cls: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  },
};

function getPatientKey(phone: string, name: string): string {
  const digits = phone.replace(/[^\d]/g, '');
  if (digits.length >= 8) return digits.slice(-10);
  return name.trim().toLowerCase();
}

export function WorkspaceModulesView({
  mode,
  records,
  clinics,
  bookings,
  rooms,
  centerName,
  hotline,
  loading,
  onCreateRecord,
  onUpdateRecord,
  onDeleteRecord,
  onCollectDue: _onCollectDue,
  onDeliverLabOrder,
  onJumpToBooking,
}: WorkspaceModulesViewProps) {
  const todayIso = useMemo(() => getCairoTodayIso(), []);
  const meta = MODULE_META[mode];
  const HeaderIcon = meta.icon;

  const [searchQuery, setSearchQuery] = useState('');
  const [patientFilter, setPatientFilter] = useState<'all' | 'this-month' | 'completed' | 'waiting' | 'due'>('all');
  const [patientSort, setPatientSort] = useState<'recent' | 'visits' | 'name'>('recent');
  const [labStatusFilter, setLabStatusFilter] = useState<'all' | 'pending' | 'ready' | 'delivered'>('all');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState('');
  const [noticeMsg, setNoticeMsg] = useState('');

  // Patient report modal (for patients mode)
  const [selectedReportPatientKey, setSelectedReportPatientKey] = useState<string | null>(null);

  // Add / Edit modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editingRecord, setEditingRecord] = useState<WorkspaceRecord | null>(null);
  const [formTitle, setFormTitle] = useState('');
  const [formSecondary, setFormSecondary] = useState('');
  const [formPhone, setFormPhone] = useState('');
  const [formAddress, setFormAddress] = useState('');
  const [formClinicId, setFormClinicId] = useState('');
  const [formRelatedId, setFormRelatedId] = useState('');
  const [formStatus, setFormStatus] = useState('pending');
  const [formAmount, setFormAmount] = useState('');
  const [formDate, setFormDate] = useState(todayIso);
  const [formSchedule, setFormSchedule] = useState('');
  const [formNotes, setFormNotes] = useState('');
  const [formActive, setFormActive] = useState(true);
  const [savingForm, setSavingForm] = useState(false);
  const [formError, setFormError] = useState('');

  const partnerLabs = useMemo(
    () => records.filter((r) => r.kind === 'partner_lab'),
    [records]
  );

  const partnerLabNameMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const lab of partnerLabs) {
      map.set(lab.id, lab.title);
    }
    return map;
  }, [partnerLabs]);

  const clinicNameMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const c of clinics) {
      map.set(c.id, c.name);
    }
    return map;
  }, [clinics]);

  // Unified patients directory (bookings + active room patients)
  const patientRows = useMemo<PatientSummaryRow[]>(() => {
    const map = new Map<string, PatientSummaryRow>();
    const sorted = [...bookings].sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
    for (const b of sorted) {
      const key = getPatientKey(b.patientPhone, b.patientName);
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
          totalVisits: b.status === 'cancelled' ? 0 : 1,
          completedVisits: isCompleted ? 1 : 0,
          lastVisitDate: b.date,
        });
      } else {
        existing.bookings.push(b);
        if (b.status !== 'cancelled') existing.totalVisits += 1;
        if (isCompleted) existing.completedVisits += 1;
        if (!existing.nationalId && b.nationalId) existing.nationalId = b.nationalId;
        if (!existing.address && b.address) existing.address = b.address;
        if (!existing.medicalHistory && b.medicalHistory) existing.medicalHistory = b.medicalHistory;
        if (b.date > existing.lastVisitDate) existing.lastVisitDate = b.date;
      }
    }

    for (const r of rooms) {
      if (!r.isBooked || !r.patientName) continue;
      const key = getPatientKey(r.patientPhone ?? '', r.patientName);
      const existing = map.get(key);
      if (existing) {
        existing.activeRoomNumber = r.roomNumber;
        if (!existing.nationalId && r.nationalId) existing.nationalId = r.nationalId;
        if (!existing.address && r.address) existing.address = r.address;
      } else {
        map.set(key, {
          key,
          patientName: r.patientName,
          patientPhone: r.patientPhone ?? '—',
          patientAge: r.patientAge ?? 0,
          nationalId: r.nationalId,
          address: r.address,
          medicalHistory: r.diagnosis,
          bookings: [],
          totalVisits: 1,
          completedVisits: 0,
          lastVisitDate: todayIso,
          activeRoomNumber: r.roomNumber,
        });
      }
    }

    return Array.from(map.values());
  }, [bookings, rooms, todayIso]);

  const patientCounts = useMemo(() => {
    const monthPrefix = todayIso.slice(0, 7);
    let thisMonth = 0;
    let completed = 0;
    let waiting = 0;
    let due = 0;
    for (const p of patientRows) {
      if (p.lastVisitDate.startsWith(monthPrefix)) thisMonth += 1;
      if (p.completedVisits > 0) completed += 1;
      if (p.bookings.some((b) => b.status === 'confirmed')) waiting += 1;
      if (p.bookings.some((b) => b.status !== 'cancelled' && (b.paidAmount ?? 0) <= 0)) due += 1;
    }
    return { all: patientRows.length, thisMonth, completed, waiting, due };
  }, [patientRows, todayIso]);

  const filteredPatients = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const monthPrefix = todayIso.slice(0, 7);
    const list = patientRows.filter((p) => {
      if (patientFilter === 'this-month' && !p.lastVisitDate.startsWith(monthPrefix)) return false;
      if (patientFilter === 'completed' && p.completedVisits === 0) return false;
      if (patientFilter === 'waiting' && !p.bookings.some((b) => b.status === 'confirmed')) return false;
      if (patientFilter === 'due' && !p.bookings.some((b) => b.status !== 'cancelled' && (b.paidAmount ?? 0) <= 0)) {
        return false;
      }
      if (!q) return true;
      return (
        p.patientName.toLowerCase().includes(q) ||
        p.patientPhone.toLowerCase().includes(q) ||
        (p.nationalId ?? '').toLowerCase().includes(q) ||
        (p.address ?? '').toLowerCase().includes(q) ||
        (p.medicalHistory ?? '').toLowerCase().includes(q)
      );
    });

    return [...list].sort((a, b) => {
      if (patientSort === 'visits') return b.totalVisits - a.totalVisits;
      if (patientSort === 'name') return a.patientName.localeCompare(b.patientName, 'ar');
      return b.lastVisitDate.localeCompare(a.lastVisitDate);
    });
  }, [patientRows, searchQuery, patientFilter, patientSort, todayIso]);

  const activeReportPatient = useMemo(
    () => patientRows.find((p) => p.key === selectedReportPatientKey) ?? null,
    [patientRows, selectedReportPatientKey]
  );

  // Scoped records for standard workspace modes
  const modeRecords = useMemo(() => {
    if (mode === 'patients') return [];
    const targetKind = MODE_KIND_MAP[mode];
    const q = searchQuery.trim().toLowerCase();

    const baseList = records.filter((r) => r.kind === targetKind);

    return baseList.filter((r) => {
      if (mode === 'lab-orders' && labStatusFilter !== 'all') {
        const st = r.status || 'pending';
        if (st !== labStatusFilter) return false;
      }
      if (!q) return true;
      const relatedLabName = r.relatedId ? partnerLabNameMap.get(r.relatedId) ?? '' : '';
      const relatedClinicName = r.clinicId ? clinicNameMap.get(r.clinicId) ?? '' : '';
      return (
        r.title.toLowerCase().includes(q) ||
        (r.secondaryTitle ?? '').toLowerCase().includes(q) ||
        (r.phone ?? '').toLowerCase().includes(q) ||
        (r.address ?? '').toLowerCase().includes(q) ||
        (r.schedule ?? '').toLowerCase().includes(q) ||
        (r.notes ?? '').toLowerCase().includes(q) ||
        relatedLabName.toLowerCase().includes(q) ||
        relatedClinicName.toLowerCase().includes(q)
      );
    });
  }, [mode, records, searchQuery, labStatusFilter, partnerLabNameMap, clinicNameMap]);

  function openCreateModal() {
    if (mode === 'patients') {
      onJumpToBooking?.();
      return;
    }
    setEditingRecord(null);
    setFormTitle('');
    setFormSecondary('');
    setFormPhone('');
    setFormAddress('');
    setFormClinicId(clinics[0]?.id ?? '');
    setFormRelatedId(partnerLabs[0]?.id ?? '');
    setFormStatus('pending');
    setFormAmount('');
    setFormDate(todayIso);
    setFormSchedule('');
    setFormNotes('');
    setFormActive(true);
    setFormError('');
    setModalOpen(true);
  }

  function openEditModal(record: WorkspaceRecord) {
    setEditingRecord(record);
    setFormTitle(record.title);
    setFormSecondary(record.secondaryTitle ?? '');
    setFormPhone(record.phone ?? '');
    setFormAddress(record.address ?? '');
    setFormClinicId(record.clinicId ?? '');
    setFormRelatedId(record.relatedId ?? '');
    setFormStatus(record.status ?? 'pending');
    setFormAmount(typeof record.amount === 'number' ? String(record.amount) : '');
    setFormDate(record.date ?? todayIso);
    setFormSchedule(record.schedule ?? '');
    setFormNotes(record.notes ?? '');
    setFormActive(record.isActive);
    setFormError('');
    setModalOpen(true);
  }

  async function handleSaveForm(e: FormEvent) {
    e.preventDefault();
    if (mode === 'patients') return;
    setFormError('');

    const cleanTitle = formTitle.trim();
    if (cleanTitle.length < 2) {
      setFormError('يرجى إدخال الاسم أو العنوان (حرفان على الأقل).');
      return;
    }

    const parsedAmount = formAmount.trim() === '' ? undefined : Number(formAmount);
    if (
      parsedAmount !== undefined &&
      (!Number.isFinite(parsedAmount) || parsedAmount < 0 || parsedAmount > 10000000)
    ) {
      setFormError('يرجى إدخال مبلغ صحيح.');
      return;
    }

    setSavingForm(true);
    try {
      const targetKind = editingRecord?.kind ?? MODE_KIND_MAP[mode];
      if (editingRecord) {
        await onUpdateRecord(editingRecord.id, {
          title: cleanTitle,
          secondaryTitle: formSecondary.trim(),
          phone: formPhone.trim(),
          address: formAddress.trim(),
          clinicId: formClinicId,
          relatedId: formRelatedId,
          status: targetKind === 'lab_order' || targetKind === 'due_entry' ? formStatus : '',
          ...(parsedAmount !== undefined && targetKind !== 'lab_order' ? { amount: parsedAmount } : {}),
          date: formDate.trim(),
          schedule: formSchedule.trim(),
          notes: formNotes.trim(),
          isActive: formActive,
        });
        setNoticeMsg('تم تحديث البيانات بنجاح.');
      } else {
        await onCreateRecord({
          kind: targetKind,
          title: cleanTitle,
          ...(formSecondary.trim() ? { secondaryTitle: formSecondary.trim() } : {}),
          ...(formPhone.trim() ? { phone: formPhone.trim() } : {}),
          ...(formAddress.trim() ? { address: formAddress.trim() } : {}),
          ...(formClinicId ? { clinicId: formClinicId } : {}),
          ...(formRelatedId ? { relatedId: formRelatedId } : {}),
          ...(targetKind === 'lab_order'
            ? { status: formStatus || 'pending' }
            : targetKind === 'due_entry'
            ? { status: 'open' }
            : {}),
          ...(parsedAmount !== undefined && targetKind !== 'lab_order' ? { amount: parsedAmount } : {}),
          ...(formDate.trim() ? { date: formDate.trim() } : {}),
          ...(formSchedule.trim() ? { schedule: formSchedule.trim() } : {}),
          ...(formNotes.trim() ? { notes: formNotes.trim() } : {}),
          isActive: formActive,
        });
        setNoticeMsg('تمت الإضافة والحفظ بنجاح.');
      }
      setModalOpen(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'تعذر حفظ البيانات.');
    } finally {
      setSavingForm(false);
    }
  }

  async function handleToggleActive(record: WorkspaceRecord) {
    setBusyId(record.id);
    setErrorMsg('');
    try {
      await onUpdateRecord(record.id, { isActive: !record.isActive });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر تغيير الحالة.');
    } finally {
      setBusyId(null);
    }
  }

  async function handleChangeLabStatus(record: WorkspaceRecord, nextStatus: string) {
    setBusyId(record.id);
    setErrorMsg('');
    try {
      if (nextStatus === 'delivered' && onDeliverLabOrder) {
        await onDeliverLabOrder(record.id);
        setNoticeMsg('تم تسليم نتيجة التحليل بنجاح.');
      } else {
        await onUpdateRecord(record.id, { status: nextStatus });
        setNoticeMsg('تم تحديث حالة التحليل.');
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر تحديث حالة التحليل.');
    } finally {
      setBusyId(null);
    }
  }

  async function handleDelete(id: string) {
    setBusyId(id);
    setErrorMsg('');
    try {
      await onDeleteRecord(id);
      setNoticeMsg('تم حذف السجل.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر حذف السجل.');
    } finally {
      setBusyId(null);
    }
  }

  return (
    <section aria-label={meta.title} className="max-w-7xl mx-auto p-4 sm:p-6 space-y-5">
      {/* Mint-Sage Header Banner */}
      <div className="bg-[#E9F3F0] border border-[#D0E4DD] rounded-2xl p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-start gap-3.5">
          <div className="w-11 h-11 rounded-xl bg-white text-[#155E53] border border-[#C6DDD5] flex items-center justify-center shrink-0 shadow-2xs">
            <HeaderIcon className="w-5 h-5" aria-hidden="true" />
          </div>
          <div>
            <h1 className="font-display text-xl sm:text-2xl font-extrabold text-[#12433C]">
              {meta.title}
            </h1>
            <p className="text-xs sm:text-sm text-[#4A6B63] mt-0.5">{meta.subtitle}</p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {mode !== 'patients' && (
            <div className="relative flex-1 sm:flex-initial">
              <Search
                className="w-4 h-4 text-[#5A7A72] absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={meta.searchPlaceholder}
                className="w-full sm:w-64 bg-white border border-[#C6DDD5] rounded-xl pr-9 pl-3 py-2 text-xs sm:text-sm text-[#12433C] placeholder:text-slate-400 focus:outline-none focus:border-[#155E53]"
              />
            </div>
          )}

          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs sm:text-sm font-bold text-white bg-[#155E53] hover:bg-[#12433C] rounded-xl transition-colors whitespace-nowrap shrink-0 cursor-pointer shadow-xs"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            <span>{meta.addButtonLabel}</span>
          </button>
        </div>
      </div>

      {noticeMsg && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs sm:text-sm text-emerald-900 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" aria-hidden="true" />
            <span>{noticeMsg}</span>
          </div>
          <button
            type="button"
            onClick={() => setNoticeMsg('')}
            className="p-1 text-emerald-700 hover:text-emerald-950 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {errorMsg && (
        <div role="alert" className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs sm:text-sm text-rose-800">
          {errorMsg}
        </div>
      )}

      {/* Mode-specific filters / summary */}
      {mode === 'lab-orders' && (
        <div className="bg-white border border-[#D9E5E1] rounded-2xl p-3 flex flex-wrap items-center justify-between gap-3">
          <div role="tablist" className="inline-flex items-center gap-1 p-1 bg-[#F4F7F6] rounded-xl">
            {(
              [
                { id: 'all', label: 'الكل' },
                { id: 'pending', label: 'قيد التنفيذ' },
                { id: 'ready', label: 'النتيجة جاهزة' },
                { id: 'delivered', label: 'تم التسليم' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={labStatusFilter === tab.id}
                onClick={() => setLabStatusFilter(tab.id)}
                className={`px-3.5 py-1.5 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                  labStatusFilter === tab.id
                    ? 'bg-[#155E53] text-white shadow-2xs'
                    : 'text-[#4A6B63] hover:text-[#12433C]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
          <p className="text-xs text-[#4A6B63] tabular-nums">
            إجمالي الطلبات المعروضة: <strong className="text-[#12433C]">{modeRecords.length}</strong>
          </p>
        </div>
      )}

      {/* PATIENTS DIRECTORY VIEW */}
      {mode === 'patients' ? (
        <div className="space-y-4">
          {/* Search + Sort Bar */}
          <div className="bg-white border border-[#D9E5E1] rounded-2xl p-3.5 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
            <div className="relative flex-1">
              <Search
                className="w-4 h-4 text-[#5A7A72] absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={meta.searchPlaceholder}
                className="w-full bg-[#F8FBFA] border border-[#D0E4DD] rounded-xl pr-10 pl-3 py-2.5 text-xs sm:text-sm text-[#12433C] placeholder:text-slate-400 focus:outline-none focus:border-[#155E53]"
              />
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <label htmlFor="patient-sort-select" className="text-xs font-semibold text-[#4A6B63] whitespace-nowrap">
                ترتيب:
              </label>
              <select
                id="patient-sort-select"
                value={patientSort}
                onChange={(e) => setPatientSort(e.target.value as 'recent' | 'visits' | 'name')}
                className="bg-[#F8FBFA] border border-[#D0E4DD] rounded-xl px-3 py-2 text-xs font-semibold text-[#12433C] focus:outline-none focus:border-[#155E53]"
              >
                <option value="recent">الأحدث زيارة</option>
                <option value="visits">الأكثر زيارات</option>
                <option value="name">الاسم (أ-ي)</option>
              </select>
            </div>
          </div>

          {/* Signature Gold-Framed Filter Bar */}
          <div className="bg-white border-2 border-[#C8A44D]/75 rounded-2xl p-2 flex flex-wrap items-center justify-between gap-2">
            <div role="tablist" aria-label="تصفية ملفات المرضى" className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: 'all', label: 'الكل', count: patientCounts.all },
                  { id: 'this-month', label: 'جدد هذا الشهر', count: patientCounts.thisMonth },
                  { id: 'completed', label: 'كشوفات مكتملة', count: patientCounts.completed },
                  { id: 'waiting', label: 'بانتظار الكشف', count: patientCounts.waiting },
                  { id: 'due', label: 'بانتظار السداد بالحسابات', count: patientCounts.due },
                ] as const
              ).map((tab) => {
                const active = patientFilter === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setPatientFilter(tab.id)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-colors cursor-pointer whitespace-nowrap tabular-nums ${
                      active
                        ? 'bg-[#155E53] text-white shadow-2xs'
                        : 'bg-[#F4F7F6] text-[#355A52] hover:bg-[#E9F3F0]'
                    }`}
                  >
                    {tab.label} ({tab.count})
                  </button>
                );
              })}
            </div>
            <span className="text-xs font-semibold text-[#4A6B63] px-2 tabular-nums">
              قائمة المرضى: <strong className="text-[#12433C]">{filteredPatients.length}</strong> مريض
            </span>
          </div>

          {/* Patients Cards Grid */}
          {filteredPatients.length === 0 ? (
            <div className="bg-white border border-[#D9E5E1] rounded-2xl p-10 text-center text-sm text-[#4A6B63]">
              لا توجد ملفات مرضى مطابقة للتصفية أو البحث الحالي.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {filteredPatients.map((patient) => {
                const hasPaid = patient.bookings.some((b) => (b.paidAmount ?? 0) > 0);
                const hasPendingPayment = patient.bookings.some(
                  (b) => b.status !== 'cancelled' && (b.paidAmount ?? 0) <= 0
                );
                const initials = patient.patientName
                  .trim()
                  .split(/\s+/)
                  .slice(0, 2)
                  .map((w) => w[0] ?? '')
                  .join(' ');
                return (
                  <article
                    key={patient.key}
                    className="bg-white border border-[#D9E5E1] hover:border-[#155E53]/40 rounded-2xl p-4 flex flex-col justify-between gap-3.5 transition-colors shadow-2xs"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-start gap-3 min-w-0">
                        <div className="w-11 h-11 rounded-full bg-[#E9F3F0] border border-[#C6DDD5] text-[#155E53] font-bold text-sm flex items-center justify-center shrink-0">
                          {initials || 'م'}
                        </div>
                        <div className="min-w-0">
                          <h2 className="font-bold text-sm sm:text-base text-[#12433C] truncate">
                            {patient.patientName}
                          </h2>
                          <p dir="ltr" className="text-xs font-mono text-[#4A6B63] tabular-nums text-right mt-0.5">
                            {patient.patientPhone}
                          </p>
                          <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
                            {patient.patientAge > 0 && (
                              <span className="text-[11px] font-semibold text-[#355A52] bg-[#F4F7F6] px-2 py-0.5 rounded-md tabular-nums">
                                {patient.patientAge} سنة
                              </span>
                            )}
                            {patient.activeRoomNumber && (
                              <span className="text-[11px] font-bold text-[#155E53] bg-[#E9F3F0] border border-[#C6DDD5] px-2 py-0.5 rounded-md">
                                غرفة {patient.activeRoomNumber}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="text-left shrink-0">
                        {hasPaid && !hasPendingPayment ? (
                          <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-800 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-md">
                            مؤكد السداد
                          </span>
                        ) : hasPendingPayment ? (
                          <span className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-800 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-md">
                            بانتظار الحسابات
                          </span>
                        ) : null}
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2 text-xs bg-[#F8FBFA] border border-[#E5EEEC] rounded-xl p-2.5 tabular-nums">
                      <div>
                        <p className="text-[11px] text-[#5A7A72]">عدد الزيارات</p>
                        <p className="font-bold text-[#12433C]">
                          {patient.totalVisits} زيارة
                          {patient.completedVisits > 0 && (
                            <span className="text-[11px] text-emerald-700 font-semibold mr-1">
                              ({patient.completedVisits} مكتمل)
                            </span>
                          )}
                        </p>
                      </div>
                      <div>
                        <p className="text-[11px] text-[#5A7A72]">آخر زيارة</p>
                        <p className="font-bold text-[#12433C] truncate">
                          {formatIsoDateArabic(patient.lastVisitDate)}
                        </p>
                      </div>
                      {(patient.address || patient.nationalId) && (
                        <div className="col-span-2 pt-1.5 border-t border-[#E5EEEC] text-[11px] text-[#4A6B63] truncate">
                          {[patient.address, patient.nationalId ? `قومي: ${patient.nationalId}` : '']
                            .filter(Boolean)
                            .join(' · ')}
                        </div>
                      )}
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-1">
                      {patient.bookings.length > 0 ? (
                        <button
                          type="button"
                          onClick={() => setSelectedReportPatientKey(patient.key)}
                          className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-bold text-white bg-[#155E53] hover:bg-[#12433C] rounded-xl transition-colors cursor-pointer"
                        >
                          <FileText className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>فتح ملف المريض</span>
                        </button>
                      ) : (
                        <span className="text-[11px] text-[#5A7A72]">ملف غرفة إقامة</span>
                      )}
                      {onJumpToBooking && (
                        <button
                          type="button"
                          onClick={onJumpToBooking}
                          className="inline-flex items-center justify-center gap-1 px-3 py-2 text-xs font-bold text-[#155E53] bg-[#E9F3F0] hover:bg-[#D8EAE4] border border-[#C6DDD5] rounded-xl transition-colors cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>حجز موعد</span>
                        </button>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      ) : loading && modeRecords.length === 0 ? (
        <div className="bg-white border border-[#D9E5E1] rounded-2xl p-10 text-center text-sm text-[#4A6B63]">
          جاري تحميل البيانات...
        </div>
      ) : modeRecords.length === 0 ? (
        <div className="bg-white border border-[#D9E5E1] rounded-2xl p-10 text-center space-y-3">
          <p className="text-sm font-semibold text-[#12433C]">لا توجد سجلات مضافة في هذا القسم حتى الآن.</p>
          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-[#155E53] hover:bg-[#12433C] rounded-xl cursor-pointer"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            <span>{meta.addButtonLabel}</span>
          </button>
        </div>
      ) : (
        /* STANDARD WORKSPACE RECORDS TABLE */
        <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-right border-collapse text-xs sm:text-sm">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <th className="py-3 px-4 font-bold">
                    {mode === 'doctors'
                      ? 'اسم الطبيب'
                      : mode === 'employees'
                      ? 'اسم الموظف'
                      : mode === 'medications'
                      ? 'اسم الدواء والتركيز'
                      : 'اسم المريض'}
                  </th>
                  <th className="py-3 px-4 font-bold">
                    {mode === 'doctors'
                      ? 'التخصص / العيادة'
                      : mode === 'employees'
                      ? 'المسمى الوظيفي'
                      : mode === 'medications'
                      ? 'الجرعة الافتراضية'
                      : 'التحليل المطلوب'}
                  </th>
                  <th className="py-3 px-4 font-bold">
                    {mode === 'medications' ? 'المدة والتعليمات' : 'التواصل والمواعيد'}
                  </th>
                  {(mode === 'doctors' || mode === 'employees') && (
                    <th className="py-3 px-4 font-bold">
                      {mode === 'doctors' ? 'سعر الكشف' : 'الراتب'}
                    </th>
                  )}
                  <th className="py-3 px-4 font-bold">الحالة</th>
                  <th className="py-3 px-4 font-bold text-left">إجراءات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {modeRecords.map((record) => {
                  const total = record.amount ?? 0;
                  const paid = record.paidAmount ?? 0;
                  const remaining = Math.max(0, Math.round((total - paid) * 100) / 100);
                  const labMeta = LAB_STATUS_LABELS[record.status || 'pending'] ?? LAB_STATUS_LABELS.pending;
                  const linkedLabName = record.relatedId ? partnerLabNameMap.get(record.relatedId) : undefined;
                  const linkedClinicName = record.clinicId ? clinicNameMap.get(record.clinicId) : undefined;

                  return (
                    <tr key={record.id} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-3 px-4 align-top">
                        <p
                          dir={mode === 'medications' ? 'ltr' : undefined}
                          className={`font-bold text-slate-900 ${
                            mode === 'medications' ? 'text-right font-mono sm:font-sans' : ''
                          }`}
                        >
                          {record.title}
                        </p>
                      </td>

                      <td className="py-3 px-4 align-top text-xs text-slate-700 space-y-0.5">
                        {record.secondaryTitle && (
                          <p className="font-semibold text-slate-800">{record.secondaryTitle}</p>
                        )}
                        {linkedClinicName && (
                          <p className="text-teal-700 font-medium">{linkedClinicName}</p>
                        )}
                        {linkedLabName && (
                          <p className="text-sky-700 font-medium">معمل: {linkedLabName}</p>
                        )}
                        {record.address && (
                          <p className="text-slate-500 flex items-center gap-1">
                            <MapPin className="w-3 h-3 shrink-0" aria-hidden="true" />
                            <span>{record.address}</span>
                          </p>
                        )}
                      </td>

                      <td className="py-3 px-4 align-top text-xs text-slate-600 space-y-0.5">
                        {record.phone && (
                          <p className="font-mono tabular-nums flex items-center gap-1 text-slate-800">
                            <Phone className="w-3 h-3 text-slate-400 shrink-0" aria-hidden="true" />
                            <span dir="ltr">{record.phone}</span>
                          </p>
                        )}
                        {record.schedule && (
                          <p className="flex items-center gap-1 text-slate-600">
                            <Clock className="w-3 h-3 text-slate-400 shrink-0" aria-hidden="true" />
                            <span>{record.schedule}</span>
                          </p>
                        )}
                        {record.date && (
                          <p className="text-slate-500 tabular-nums">{record.date}</p>
                        )}
                        {record.notes && (
                          <p className="text-slate-500 line-clamp-2 max-w-xs">{record.notes}</p>
                        )}
                      </td>

                      {(mode === 'doctors' || mode === 'employees') && (
                        <td className="py-3 px-4 align-top text-xs tabular-nums whitespace-nowrap">
                          <span className="font-bold text-slate-900">
                            {total > 0
                              ? `${total.toLocaleString('en-US', { maximumFractionDigits: 2 })} ج.م`
                              : '—'}
                          </span>
                        </td>
                      )}

                      <td className="py-3 px-4 align-top">
                        {mode === 'lab-orders' ? (
                          <div className="flex flex-col items-start gap-1">
                            <span
                              className={`inline-flex items-center px-2.5 py-1 rounded-md border text-[11px] font-bold whitespace-nowrap ${labMeta.cls}`}
                            >
                              {labMeta.label}
                            </span>
                            {paid > 0 || (total > 0 && remaining <= 0.01) ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border bg-emerald-50 text-emerald-800 border-emerald-200 text-[10px] font-bold whitespace-nowrap">
                                <CheckCircle2 className="w-3 h-3" aria-hidden="true" />
                                تم تأكيد الدفع من خلال الحسابات
                              </span>
                            ) : (
                              <span className="inline-flex items-center px-2 py-0.5 rounded-md border bg-rose-50 text-rose-700 border-rose-200 text-[10px] font-bold whitespace-nowrap">
                                بانتظار تأكيد الدفع من الحسابات
                              </span>
                            )}
                          </div>
                        ) : (
                          <button
                            type="button"
                            disabled={busyId === record.id}
                            onClick={() => void handleToggleActive(record)}
                            className={`inline-flex items-center px-2.5 py-1 rounded-md border text-[11px] font-bold whitespace-nowrap cursor-pointer transition-colors ${
                              record.isActive
                                ? 'bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100'
                                : 'bg-slate-100 text-slate-600 border-slate-200 hover:bg-slate-200'
                            }`}
                          >
                            {record.isActive ? 'نشط' : 'متوقف'}
                          </button>
                        )}
                      </td>

                      <td className="py-3 px-4 align-top text-left">
                        <div className="inline-flex flex-wrap items-center justify-end gap-1.5">

                          {mode === 'lab-orders' && record.status !== 'delivered' && (
                            <>
                              {(record.status === 'pending' || !record.status) && (
                                <button
                                  type="button"
                                  disabled={busyId === record.id}
                                  onClick={() => void handleChangeLabStatus(record, 'ready')}
                                  className="px-2.5 py-1.5 text-xs font-semibold text-sky-800 bg-sky-50 hover:bg-sky-100 border border-sky-200 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                                >
                                  تجهيز النتيجة
                                </button>
                              )}
                              <button
                                type="button"
                                disabled={busyId === record.id}
                                onClick={() => void handleChangeLabStatus(record, 'delivered')}
                                className="px-2.5 py-1.5 text-xs font-bold text-teal-900 bg-teal-50 hover:bg-teal-100 border border-teal-200 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                              >
                                تسليم النتيجة
                              </button>
                            </>
                          )}

                          <button
                            type="button"
                            onClick={() => openEditModal(record)}
                            aria-label="تعديل"
                            className="p-2 text-slate-500 hover:text-[#155E53] hover:bg-[#E9F3F0] rounded-lg transition-colors cursor-pointer"
                          >
                            <Edit3 className="w-4 h-4" />
                          </button>

                          <button
                            type="button"
                            disabled={busyId === record.id}
                            onClick={() => void handleDelete(record.id)}
                            aria-label="حذف"
                            className="p-2 text-slate-400 hover:text-rose-700 hover:bg-rose-50 rounded-lg transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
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

      {/* Patient Report Modal */}
      {activeReportPatient && (
        <PatientReportModal
          patientName={activeReportPatient.patientName}
          patientPhone={activeReportPatient.patientPhone}
          bookings={activeReportPatient.bookings}
          centerName={centerName}
          hotline={hotline}
          onClose={() => setSelectedReportPatientKey(null)}
        />
      )}

      {/* Create / Edit Workspace Record Modal */}
      {modalOpen && mode !== 'patients' && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-slate-950/55 flex items-center justify-center p-4 overflow-y-auto"
        >
          <form
            onSubmit={handleSaveForm}
            className="bg-white border border-slate-200 rounded-2xl max-w-lg w-full p-5 sm:p-6 space-y-4 my-6 shadow-2xl"
          >
            <div className="flex items-center justify-between gap-3 pb-3 border-b border-slate-200">
              <h2 className="font-display text-lg font-bold text-slate-900">
                {editingRecord ? `تعديل بيانات (${editingRecord.title})` : meta.addButtonLabel}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {formError && (
              <div role="alert" className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800">
                {formError}
              </div>
            )}

            <div className="space-y-3 text-xs sm:text-sm">
              <div className="space-y-1">
                <label className="block text-xs font-semibold text-slate-700">
                  {mode === 'doctors'
                    ? 'اسم الطبيب'
                    : mode === 'employees'
                    ? 'اسم الموظف'
                    : mode === 'medications'
                    ? 'اسم الدواء والتركيز (Drug Name)'
                    : 'اسم المريض'}
                </label>
                <input
                  type="text"
                  required
                  minLength={2}
                  maxLength={160}
                  dir={mode === 'medications' ? 'ltr' : undefined}
                  value={formTitle}
                  onChange={(e) => setFormTitle(e.target.value)}
                  placeholder={
                    mode === 'medications' ? 'e.g. Augmentin 1g Tab' : 'أدخل الاسم بالكامل...'
                  }
                  className={`w-full bg-white border border-slate-300 rounded-xl px-3.5 py-2 text-slate-900 focus:outline-none focus:border-[#155E53] ${
                    mode === 'medications' ? 'text-left' : ''
                  }`}
                />
              </div>

              <div className="space-y-1">
                <label className="block text-xs font-semibold text-slate-700">
                  {mode === 'doctors'
                    ? 'التخصص / الدرجة العلمية'
                    : mode === 'employees'
                    ? 'المسمى الوظيفي'
                    : mode === 'medications'
                    ? 'الجرعة الافتراضية'
                    : 'التحاليل المطلوبة'}
                </label>
                <input
                  type="text"
                  maxLength={160}
                  value={formSecondary}
                  onChange={(e) => setFormSecondary(e.target.value)}
                  placeholder={
                    mode === 'medications' ? 'مثال: قرص كل 12 ساعة' : 'تفاصيل إضافية...'
                  }
                  className="w-full bg-white border border-slate-300 rounded-xl px-3.5 py-2 text-slate-900 focus:outline-none focus:border-[#155E53]"
                />
              </div>

              {mode === 'doctors' && clinics.length > 0 && (
                <div className="space-y-1">
                  <label className="block text-xs font-semibold text-slate-700">العيادة المرتبطة</label>
                  <select
                    value={formClinicId}
                    onChange={(e) => setFormClinicId(e.target.value)}
                    className="w-full bg-white border border-slate-300 rounded-xl px-3.5 py-2 text-slate-900 focus:outline-none focus:border-[#155E53]"
                  >
                    <option value="">بدون تحديد عيادة</option>
                    {clinics.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {mode === 'lab-orders' && partnerLabs.length > 0 && (
                <div className="space-y-1">
                  <label className="block text-xs font-semibold text-slate-700">
                    المعمل المتعاقد معه
                  </label>
                  <select
                    value={formRelatedId}
                    onChange={(e) => setFormRelatedId(e.target.value)}
                    className="w-full bg-white border border-slate-300 rounded-xl px-3.5 py-2 text-slate-900 focus:outline-none focus:border-[#155E53]"
                  >
                    <option value="">معمل المركز الداخلي</option>
                    {partnerLabs.map((lab) => (
                      <option key={lab.id} value={lab.id}>
                        {lab.title}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {mode !== 'medications' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="block text-xs font-semibold text-slate-700">رقم التليفون</label>
                    <input
                      type="tel"
                      dir="ltr"
                      maxLength={40}
                      value={formPhone}
                      onChange={(e) => setFormPhone(e.target.value)}
                      placeholder="01xxxxxxxxx"
                      className="w-full bg-white border border-slate-300 rounded-xl px-3.5 py-2 text-left font-mono text-slate-900 focus:outline-none focus:border-[#155E53]"
                    />
                  </div>

                  {(mode === 'doctors' || mode === 'employees') && (
                    <div className="space-y-1">
                      <label className="block text-xs font-semibold text-slate-700">
                        {mode === 'employees' ? 'الشيفت / ساعات العمل' : 'مواعيد العمل'}
                      </label>
                      <input
                        type="text"
                        maxLength={200}
                        value={formSchedule}
                        onChange={(e) => setFormSchedule(e.target.value)}
                        placeholder="يومياً 10ص - 8م"
                        className="w-full bg-white border border-slate-300 rounded-xl px-3.5 py-2 text-slate-900 focus:outline-none focus:border-[#155E53]"
                      />
                    </div>
                  )}

                  {mode === 'lab-orders' && (
                    <div className="space-y-1">
                      <label className="block text-xs font-semibold text-slate-700">التاريخ</label>
                      <input
                        type="date"
                        value={formDate}
                        onChange={(e) => setFormDate(e.target.value)}
                        className="w-full bg-white border border-slate-300 rounded-xl px-3.5 py-2 text-slate-900 focus:outline-none focus:border-[#155E53]"
                      />
                    </div>
                  )}
                </div>
              )}

              {mode === 'medications' && (
                <div className="space-y-1">
                  <label className="block text-xs font-semibold text-slate-700">المدة الافتراضية</label>
                  <input
                    type="text"
                    maxLength={200}
                    value={formSchedule}
                    onChange={(e) => setFormSchedule(e.target.value)}
                    placeholder="مثال: 7 أيام"
                    className="w-full bg-white border border-slate-300 rounded-xl px-3.5 py-2 text-slate-900 focus:outline-none focus:border-[#155E53]"
                  />
                </div>
              )}

              {(mode === 'doctors' || mode === 'employees') && (
                <div className="space-y-1">
                  <label className="block text-xs font-semibold text-slate-700">
                    {mode === 'doctors' ? 'قيمة الكشف (ج.م)' : 'الراتب الشهري (ج.م)'}
                  </label>
                  <input
                    type="number"
                    min={0}
                    step="0.5"
                    value={formAmount}
                    onChange={(e) => setFormAmount(e.target.value)}
                    placeholder="0"
                    className="w-full bg-white border border-slate-300 rounded-xl px-3.5 py-2 font-mono text-slate-900 focus:outline-none focus:border-[#155E53]"
                  />
                </div>
              )}

              {mode === 'lab-orders' && (
                <>
                  <div className="space-y-1">
                    <label className="block text-xs font-semibold text-slate-700">حالة التحليل</label>
                    <select
                      value={formStatus}
                      onChange={(e) => setFormStatus(e.target.value)}
                      className="w-full bg-white border border-slate-300 rounded-xl px-3.5 py-2 text-slate-900 focus:outline-none focus:border-[#155E53]"
                    >
                      <option value="pending">قيد التنفيذ</option>
                      <option value="ready">النتيجة جاهزة</option>
                      <option value="delivered">تم التسليم</option>
                    </select>
                  </div>
                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-700">
                    يتم تسعير وتحصيل قيمة التحليل حصرياً من خلال شاشة{' '}
                    <strong className="text-teal-800">الحسابات والخزنة</strong> وتظهر حالة تأكيد
                    الدفع هنا تلقائياً.
                  </div>
                </>
              )}

              <div className="space-y-1">
                <label className="block text-xs font-semibold text-slate-700">
                  {mode === 'medications' ? 'تعليمات الاستخدام الافتراضية' : 'ملاحظات إضافية'}
                </label>
                <textarea
                  rows={2}
                  maxLength={800}
                  value={formNotes}
                  onChange={(e) => setFormNotes(e.target.value)}
                  placeholder={mode === 'medications' ? 'مثال: بعد الأكل' : 'أي تفاصيل أو ملاحظات...'}
                  className="w-full bg-white border border-slate-300 rounded-xl px-3.5 py-2 text-slate-900 focus:outline-none focus:border-[#155E53]"
                />
              </div>
            </div>

            <div className="pt-3 border-t border-slate-200 flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={savingForm}
                onClick={() => setModalOpen(false)}
                className="px-4 py-2 text-xs font-semibold text-slate-600 hover:text-slate-900 cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="submit"
                disabled={savingForm}
                className="px-5 py-2 text-xs sm:text-sm font-bold text-white bg-[#155E53] hover:bg-[#12433C] disabled:opacity-60 rounded-xl transition-colors cursor-pointer"
              >
                {savingForm ? 'جاري الحفظ...' : editingRecord ? 'حفظ التعديلات' : 'حفظ وإضافة'}
              </button>
            </div>
          </form>
        </div>
      )}

    </section>
  );
}
