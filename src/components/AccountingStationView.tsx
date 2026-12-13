import { useEffect, useMemo, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Banknote,
  BedDouble,
  CalendarDays,
  CheckCircle2,
  Download,
  FileText,
  FlaskConical,
  LayoutGrid,
  Pencil,
  PieChart,
  Plus,
  Printer,
  Search,
  Trash2,
  TrendingUp,
  Vault,
  Wallet,
  X,
} from 'lucide-react';
import type {
  Booking,
  BookingStatus,
  Clinic,
  CreateTreasuryEntryPayload,
  Room,
  TreasuryEntry,
  TreasuryEntryType,
  TreasuryPaymentMethod,
  WorkspaceRecord,
} from '../types.ts';
import { formatIsoDateArabic, getCairoTodayIso } from '../utils/dates.ts';
import { LabPaymentReceiptModal, type LabReceiptData } from './LabPaymentReceiptModal.tsx';
import { LiveClockDate } from './LiveClockDate.tsx';
import { PatientReportModal } from './PatientReportModal.tsx';

type AccountingSubTab = 'overview' | 'payments' | 'rooms-accounts' | 'lab-accounts' | 'treasury';

interface AccountingStationViewProps {
  clinics: Clinic[];
  bookings: Booking[];
  rooms?: Room[];
  centerName: string;
  hotline: string;
  logoUrl?: string;
  treasuryEntries?: TreasuryEntry[];
  workspaceRecords?: WorkspaceRecord[];
  canCollectPayments?: boolean;
  canManageTreasury?: boolean;
  onUpdateBooking: (
    id: string,
    updates: {
      status?: BookingStatus;
      paidAmount?: number;
      discountAmount?: number;
      paymentNotes?: string;
      paymentMethod?: TreasuryPaymentMethod;
    }
  ) => Promise<void | { booking?: Booking; treasuryEntry?: TreasuryEntry | null }>;
  onCreateTreasuryEntry?: (payload: CreateTreasuryEntryPayload) => Promise<TreasuryEntry>;
  onDeleteTreasuryEntry?: (id: string) => Promise<void>;
  onCollectWorkspaceDue?: (
    id: string,
    payload: {
      collectedAmount?: number;
      discountAmount?: number;
      paymentMethod: TreasuryPaymentMethod;
      notes?: string;
    }
  ) => Promise<{ record: WorkspaceRecord; treasuryEntry?: TreasuryEntry | null }>;
  onCollectRoomPayment?: (
    roomId: string,
    payload: {
      collectedAmount?: number;
      discountAmount?: number;
      paymentMethod: TreasuryPaymentMethod;
      notes?: string;
    }
  ) => Promise<{ room?: Room; treasuryEntry?: TreasuryEntry | null }>;
}

const EXPENSE_CATEGORY_PRESETS = [
  'مستلزمات طبية',
  'مستحقات المعامل',
  'أدوية ومطهرات',
  'رواتب ومكافآت',
  'مرافق وكهرباء',
  'صيانة وتشغيل',
  'نثريات وضرائب',
];

const INCOME_CATEGORY_PRESETS = [
  'حساب المعمل',
  'تحصيل المعمل',
  'توريد للخزنة',
  'حجز غرف المركز',
  'تحصيل مبالغ',
  'رصيد افتتاحي',
  'إيرادات أخرى',
];

const PAYMENT_METHOD_LABELS: Record<TreasuryPaymentMethod, string> = {
  cash: 'نقدي (خزنة)',
  transfer: 'تحويل بنكي / محفظة',
  card: 'بطاقة بنكية',
};

export function AccountingStationView({
  clinics,
  bookings,
  rooms = [],
  centerName,
  hotline,
  logoUrl,
  treasuryEntries = [],
  workspaceRecords = [],
  canCollectPayments = true,
  canManageTreasury = true,
  onUpdateBooking,
  onCreateTreasuryEntry,
  onDeleteTreasuryEntry,
  onCollectWorkspaceDue,
  onCollectRoomPayment,
}: AccountingStationViewProps) {
  const todayIso = useMemo(() => getCairoTodayIso(), []);
  const [activeSubTab, setActiveSubTab] = useState<AccountingSubTab>(
    () => (canCollectPayments || canManageTreasury ? 'overview' : 'payments')
  );

  useEffect(() => {
    if (activeSubTab === 'treasury' && !canManageTreasury && canCollectPayments) {
      setActiveSubTab('payments');
    } else if (
      (activeSubTab === 'payments' ||
        activeSubTab === 'rooms-accounts' ||
        activeSubTab === 'lab-accounts') &&
      !canCollectPayments &&
      canManageTreasury
    ) {
      setActiveSubTab('treasury');
    }
  }, [activeSubTab, canCollectPayments, canManageTreasury]);

  const [dateFilter, setDateFilter] = useState<'today' | 'all' | 'custom'>('all');
  const [customDate, setCustomDate] = useState(todayIso);
  const [clinicFilter, setClinicFilter] = useState('all');
  const [paymentFilter, setPaymentFilter] = useState<'all' | 'paid' | 'pending-amount'>('all');
  const [searchQuery, setSearchQuery] = useState('');

  // Edit / Collect Payment Modal
  const [editingBooking, setEditingBooking] = useState<Booking | null>(null);
  const [paidInput, setPaidInput] = useState('');
  const [paidMethod, setPaidMethod] = useState<TreasuryPaymentMethod>('cash');
  const [notesInput, setNotesInput] = useState('');
  const [markCompleted, setMarkCompleted] = useState(true);
  const [modalError, setModalError] = useState('');
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState('');

  // Patient Report Modal
  const [reportBooking, setReportBooking] = useState<Booking | null>(null);

  // Room Accounts State
  const [roomPaymentFilter, setRoomPaymentFilter] = useState<'all' | 'unpaid' | 'paid'>('all');
  const [roomSearch, setRoomSearch] = useState('');
  const [roomPayTarget, setRoomPayTarget] = useState<Room | null>(null);
  const [roomPayAmount, setRoomPayAmount] = useState('');
  const [roomPayMethod, setRoomPayMethod] = useState<TreasuryPaymentMethod>('cash');
  const [roomPayNotes, setRoomPayNotes] = useState('');
  const [roomPayError, setRoomPayError] = useState('');
  const [payingRoom, setPayingRoom] = useState(false);

  // Lab Accounts State
  const [labPaymentFilter, setLabPaymentFilter] = useState<'all' | 'unpaid' | 'paid'>('all');
  const [labSearch, setLabSearch] = useState('');
  const [labPayTarget, setLabPayTarget] = useState<WorkspaceRecord | null>(null);
  const [labPayAmount, setLabPayAmount] = useState('');
  const [labPayMethod, setLabPayMethod] = useState<TreasuryPaymentMethod>('cash');
  const [labPayNotes, setLabPayNotes] = useState('');
  const [labPayError, setLabPayError] = useState('');
  const [payingLab, setPayingLab] = useState(false);
  const [activeReceipt, setActiveReceipt] = useState<{
    data: LabReceiptData;
    autoPrint: boolean;
  } | null>(null);

  // Treasury Ledger State
  const [treasuryTypeFilter, setTreasuryTypeFilter] = useState<'all' | TreasuryEntryType>('all');
  const [treasuryDateFilter, setTreasuryDateFilter] = useState<'today' | 'all' | 'custom'>('all');
  const [treasuryCustomDate, setTreasuryCustomDate] = useState(todayIso);
  const [treasuryMethodFilter, setTreasuryMethodFilter] = useState<'all' | TreasuryPaymentMethod>(
    'all'
  );
  const [treasurySearch, setTreasurySearch] = useState('');
  const [confirmDeleteEntryId, setConfirmDeleteEntryId] = useState<string | null>(null);
  const [deletingEntryId, setDeletingEntryId] = useState<string | null>(null);

  // Add Treasury Entry Modal
  const [treasuryModalOpen, setTreasuryModalOpen] = useState(false);
  const [entryType, setEntryType] = useState<TreasuryEntryType>('expense');
  const [entryCategory, setEntryCategory] = useState('مستلزمات طبية');
  const [entryTitle, setEntryTitle] = useState('');
  const [entryAmount, setEntryAmount] = useState('');
  const [entryMethod, setEntryMethod] = useState<TreasuryPaymentMethod>('cash');
  const [entryDate, setEntryDate] = useState(todayIso);
  const [entryRecipient, setEntryRecipient] = useState('');
  const [entryNotes, setEntryNotes] = useState('');
  const [linkedLabOrderId, setLinkedLabOrderId] = useState('');
  const [entryError, setEntryError] = useState('');
  const [savingEntry, setSavingEntry] = useState(false);

  const nonCancelledBookings = useMemo(
    () => bookings.filter((b) => b.status !== 'cancelled'),
    [bookings]
  );

  const todayCompletedTotal = useMemo(() => {
    return nonCancelledBookings
      .filter((b) => b.date === todayIso && typeof b.paidAmount === 'number')
      .reduce((sum, b) => sum + (b.paidAmount ?? 0), 0);
  }, [nonCancelledBookings, todayIso]);

  const allTimeRevenue = useMemo(() => {
    return nonCancelledBookings.reduce(
      (sum, b) => sum + (typeof b.paidAmount === 'number' ? b.paidAmount : 0),
      0
    );
  }, [nonCancelledBookings]);

  const treasuryTotals = useMemo(() => {
    let totalIncome = 0;
    let totalExpenses = 0;
    let todayIncome = 0;
    let todayExpenses = 0;
    let clinicLedgerIncome = 0;
    let clinicLedgerRefunds = 0;
    let todayClinicLedgerIncome = 0;
    let todayClinicLedgerRefunds = 0;

    for (const entry of treasuryEntries) {
      const cat = (entry.category ?? '').trim();
      if (entry.type === 'income') {
        totalIncome += entry.amount;
        if (cat === 'كشوفات العيادات') clinicLedgerIncome += entry.amount;
        if (entry.date === todayIso) {
          todayIncome += entry.amount;
          if (cat === 'كشوفات العيادات') todayClinicLedgerIncome += entry.amount;
        }
      } else {
        totalExpenses += entry.amount;
        if (cat === 'تسوية / استرداد كشف عيادة') clinicLedgerRefunds += entry.amount;
        if (entry.date === todayIso) {
          todayExpenses += entry.amount;
          if (cat === 'تسوية / استرداد كشف عيادة') todayClinicLedgerRefunds += entry.amount;
        }
      }
    }

    const ledgerClinicNet = clinicLedgerIncome - clinicLedgerRefunds;
    const todayLedgerClinicNet = todayClinicLedgerIncome - todayClinicLedgerRefunds;
    const legacyUnledgeredClinicTotal = Math.max(
      0,
      Math.round((allTimeRevenue - ledgerClinicNet) * 100) / 100
    );
    const legacyUnledgeredClinicToday = Math.max(
      0,
      Math.round((todayCompletedTotal - todayLedgerClinicNet) * 100) / 100
    );

    const otherIncomeTotal = Math.max(
      0,
      Math.round((totalIncome - clinicLedgerIncome) * 100) / 100
    );
    const todayOtherIncome = Math.max(
      0,
      Math.round((todayIncome - todayClinicLedgerIncome) * 100) / 100
    );

    const netBalance =
      Math.round((legacyUnledgeredClinicTotal + totalIncome - totalExpenses) * 100) / 100;
    const todayNet =
      Math.round((legacyUnledgeredClinicToday + todayIncome - todayExpenses) * 100) / 100;

    return {
      totalIncome: Math.round(totalIncome * 100) / 100,
      otherIncomeTotal,
      totalExpenses: Math.round(totalExpenses * 100) / 100,
      todayIncome: Math.round(todayIncome * 100) / 100,
      todayOtherIncome,
      todayExpenses: Math.round(todayExpenses * 100) / 100,
      netBalance,
      todayNet,
    };
  }, [treasuryEntries, allTimeRevenue, todayCompletedTotal, todayIso]);

  const visibleTreasuryEntries = useMemo(() => {
    const q = treasurySearch.trim().toLowerCase();
    return treasuryEntries.filter((entry) => {
      if (treasuryTypeFilter !== 'all' && entry.type !== treasuryTypeFilter) return false;
      if (treasuryDateFilter === 'today' && entry.date !== todayIso) return false;
      if (treasuryDateFilter === 'custom' && treasuryCustomDate && entry.date !== treasuryCustomDate)
        return false;
      if (treasuryMethodFilter !== 'all' && entry.paymentMethod !== treasuryMethodFilter)
        return false;
      if (!q) return true;
      return (
        entry.title.toLowerCase().includes(q) ||
        entry.category.toLowerCase().includes(q) ||
        (entry.recipient ?? '').toLowerCase().includes(q) ||
        (entry.notes ?? '').toLowerCase().includes(q) ||
        (entry.createdByName ?? '').toLowerCase().includes(q)
      );
    });
  }, [
    treasuryEntries,
    treasuryTypeFilter,
    treasuryDateFilter,
    treasuryCustomDate,
    treasuryMethodFilter,
    treasurySearch,
    todayIso,
  ]);

  const filteredTreasuryBalance = useMemo(() => {
    let inc = 0;
    let exp = 0;
    for (const e of visibleTreasuryEntries) {
      if (e.type === 'income') inc += e.amount;
      else exp += e.amount;
    }
    return {
      inc: Math.round(inc * 100) / 100,
      exp: Math.round(exp * 100) / 100,
    };
  }, [visibleTreasuryEntries]);

  const partnerLabNameMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const r of workspaceRecords) {
      if (r.kind === 'partner_lab') map.set(r.id, r.title);
    }
    return map;
  }, [workspaceRecords]);

  const labOrders = useMemo(
    () => workspaceRecords.filter((r) => r.kind === 'lab_order'),
    [workspaceRecords]
  );

  const isLabOrderConfirmedPaid = (order: WorkspaceRecord) => {
    const gross = order.amount ?? 0;
    const discount = order.discountAmount ?? 0;
    const net = Math.max(0, gross - discount);
    const paid = order.paidAmount ?? 0;
    return paid > 0 || (gross > 0 && net - paid <= 0.01);
  };

  const unpaidLabOrders = useMemo(
    () => labOrders.filter((r) => !isLabOrderConfirmedPaid(r)),
    [labOrders]
  );

  const labSummary = useMemo(() => {
    let totalAmount = 0;
    let totalPaid = 0;
    let unpaidCount = 0;
    for (const order of labOrders) {
      const rawAmount = order.amount ?? 0;
      const paid = order.paidAmount ?? 0;
      const effectiveAmount = rawAmount > 0 ? Math.max(rawAmount, paid) : paid;
      const net = Math.max(0, effectiveAmount - (order.discountAmount ?? 0));
      totalAmount += net;
      totalPaid += paid;
      if (!isLabOrderConfirmedPaid(order)) unpaidCount += 1;
    }
    const totalRemaining = Math.max(0, totalAmount - totalPaid);
    return {
      totalAmount: Math.round(totalAmount * 100) / 100,
      totalPaid: Math.round(totalPaid * 100) / 100,
      totalRemaining: Math.round(totalRemaining * 100) / 100,
      unpaidCount,
    };
  }, [labOrders]);

  const visibleLabOrders = useMemo(() => {
    const q = labSearch.trim().toLowerCase();
    return labOrders.filter((order) => {
      const confirmedPaid = isLabOrderConfirmedPaid(order);
      if (labPaymentFilter === 'unpaid' && confirmedPaid) return false;
      if (labPaymentFilter === 'paid' && !confirmedPaid) return false;
      if (!q) return true;
      const labName = order.relatedId ? partnerLabNameMap.get(order.relatedId) ?? '' : '';
      return (
        order.title.toLowerCase().includes(q) ||
        (order.secondaryTitle ?? '').toLowerCase().includes(q) ||
        (order.phone ?? '').toLowerCase().includes(q) ||
        labName.toLowerCase().includes(q)
      );
    });
  }, [labOrders, labPaymentFilter, labSearch, partnerLabNameMap]);

  const activeBookedRooms = useMemo(
    () => rooms.filter((r) => r.isBooked || (r.paidAmount ?? 0) > 0),
    [rooms]
  );

  const isRoomConfirmedPaid = (room: Room) => {
    const net = Math.max(0, (room.price ?? 0) - (room.discountAmount ?? 0));
    const paid = room.paidAmount ?? 0;
    if (room.paymentStatus === 'paid') return true;
    if (net > 0) return net - paid <= 0.01;
    return paid > 0 || (room.discountAmount ?? 0) > 0;
  };

  const roomsSummary = useMemo(() => {
    let totalAmount = 0;
    let totalPaid = 0;
    let unpaidCount = 0;
    for (const r of activeBookedRooms) {
      const netPrice = Math.max(0, (r.price ?? 0) - (r.discountAmount ?? 0));
      const paid = r.paidAmount ?? 0;
      totalAmount += netPrice;
      totalPaid += paid;
      if (!isRoomConfirmedPaid(r)) unpaidCount += 1;
    }
    const totalRemaining = Math.max(0, totalAmount - totalPaid);
    return {
      bookedCount: activeBookedRooms.length,
      totalAmount: Math.round(totalAmount * 100) / 100,
      totalPaid: Math.round(totalPaid * 100) / 100,
      totalRemaining: Math.round(totalRemaining * 100) / 100,
      unpaidCount,
    };
  }, [activeBookedRooms]);

  const visibleBookedRooms = useMemo(() => {
    const q = roomSearch.trim().toLowerCase();
    return activeBookedRooms.filter((r) => {
      const paidDone = isRoomConfirmedPaid(r);
      if (roomPaymentFilter === 'unpaid' && paidDone) return false;
      if (roomPaymentFilter === 'paid' && !paidDone) return false;
      if (!q) return true;
      return (
        r.roomNumber.toLowerCase().includes(q) ||
        (r.patientName ?? '').toLowerCase().includes(q) ||
        (r.patientPhone ?? '').toLowerCase().includes(q) ||
        (r.diagnosis ?? '').toLowerCase().includes(q)
      );
    });
  }, [activeBookedRooms, roomPaymentFilter, roomSearch]);

  const dateFilteredBookings = useMemo(() => {
    return nonCancelledBookings.filter((b) => {
      if (dateFilter === 'today' && b.date !== todayIso) return false;
      if (dateFilter === 'custom' && customDate && b.date !== customDate) return false;
      if (clinicFilter !== 'all' && b.clinicId !== clinicFilter) return false;
      return true;
    });
  }, [nonCancelledBookings, dateFilter, todayIso, customDate, clinicFilter]);

  const pendingAmountCount = useMemo(() => {
    return dateFilteredBookings.filter((b) => !b.paidAmount || b.paidAmount <= 0).length;
  }, [dateFilteredBookings]);

  const completedCount = useMemo(() => {
    return dateFilteredBookings.filter((b) => b.status === 'completed').length;
  }, [dateFilteredBookings]);

  const visibleRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return dateFilteredBookings
      .filter((b) => {
        if (paymentFilter === 'paid' && (!b.paidAmount || b.paidAmount <= 0)) return false;
        if (paymentFilter === 'pending-amount' && (b.paidAmount ?? 0) > 0) return false;
        if (q) {
          const hit =
            b.patientName.toLowerCase().includes(q) ||
            b.patientPhone.toLowerCase().includes(q) ||
            b.referenceCode.toLowerCase().includes(q) ||
            b.clinicName.toLowerCase().includes(q) ||
            (b.completedByName ?? '').toLowerCase().includes(q) ||
            (b.createdByName ?? '').toLowerCase().includes(q);
          if (!hit) return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (a.date !== b.date) return b.date.localeCompare(a.date);
        return (b.completedAt ?? b.createdAt).localeCompare(a.completedAt ?? a.createdAt);
      });
  }, [dateFilteredBookings, paymentFilter, searchQuery]);

  const clinicTotals = useMemo(() => {
    const map = new Map<string, { clinicId: string; clinicName: string; count: number; total: number }>();
    for (const c of clinics) {
      map.set(c.id, { clinicId: c.id, clinicName: c.name, count: 0, total: 0 });
    }
    for (const b of dateFilteredBookings) {
      const existing = map.get(b.clinicId) ?? {
        clinicId: b.clinicId,
        clinicName: b.clinicName,
        count: 0,
        total: 0,
      };
      existing.count += 1;
      if (typeof b.paidAmount === 'number') {
        existing.total = Math.round((existing.total + b.paidAmount) * 100) / 100;
      }
      map.set(b.clinicId, existing);
    }
    return Array.from(map.values()).filter((item) => item.count > 0 || item.total > 0);
  }, [clinics, dateFilteredBookings]);

  const filteredSum = useMemo(() => {
    return visibleRows.reduce(
      (sum, b) => sum + (typeof b.paidAmount === 'number' ? b.paidAmount : 0),
      0
    );
  }, [visibleRows]);

  const overviewAnalytics = useMemo(() => {
    const otherDirectIncome = treasuryEntries
      .filter((e) => {
        if (e.type !== 'income') return false;
        const cat = (e.category ?? '').trim();
        return (
          cat !== 'كشوفات العيادات' &&
          cat !== 'حجز غرف المركز' &&
          !cat.includes('معمل') &&
          !cat.includes('المعمل')
        );
      })
      .reduce((s, e) => s + e.amount, 0);

    const totalCollected =
      Math.round((allTimeRevenue + roomsSummary.totalPaid + labSummary.totalPaid + otherDirectIncome) * 100) /
      100;
    const totalPendingDue =
      Math.round((roomsSummary.totalRemaining + labSummary.totalRemaining) * 100) / 100;
    const totalBilled = Math.round((totalCollected + totalPendingDue) * 100) / 100;

    const slicesRaw = [
      { label: 'كشوفات العيادات', value: Math.max(0, allTimeRevenue), color: '#155E53' },
      { label: 'حجز الغرف', value: Math.max(0, roomsSummary.totalPaid), color: '#2563EB' },
      { label: 'المعمل والتحاليل', value: Math.max(0, labSummary.totalPaid), color: '#C8A44D' },
      { label: 'توريدات أخرى', value: Math.max(0, otherDirectIncome), color: '#E11D48' },
    ];
    const sliceSum = slicesRaw.reduce((s, item) => s + item.value, 0);

    // Build last 14 days ISO series ending on todayIso
    const baseParts = todayIso.split('-').map(Number);
    const baseUtc = Date.UTC(baseParts[0] || 2026, (baseParts[1] || 1) - 1, baseParts[2] || 1);
    const dayKeys: string[] = [];
    for (let i = 13; i >= 0; i -= 1) {
      const dt = new Date(baseUtc - i * 86400000);
      const y = dt.getUTCFullYear();
      const m = String(dt.getUTCMonth() + 1).padStart(2, '0');
      const d = String(dt.getUTCDate()).padStart(2, '0');
      dayKeys.push(`${y}-${m}-${d}`);
    }

    const dailyMap = new Map<string, { income: number; expense: number }>();
    for (const key of dayKeys) {
      dailyMap.set(key, { income: 0, expense: 0 });
    }

    // Track booking payments per day + treasury non-clinic entries to avoid double counting
    for (const b of nonCancelledBookings) {
      if ((b.paidAmount ?? 0) > 0 && dailyMap.has(b.date)) {
        const cur = dailyMap.get(b.date)!;
        cur.income += b.paidAmount ?? 0;
      }
    }
    for (const entry of treasuryEntries) {
      if (!dailyMap.has(entry.date)) continue;
      const cur = dailyMap.get(entry.date)!;
      if (entry.type === 'expense') {
        cur.expense += entry.amount;
      } else if ((entry.category ?? '').trim() !== 'كشوفات العيادات') {
        cur.income += entry.amount;
      }
    }

    const series14 = dayKeys.map((date) => {
      const val = dailyMap.get(date) ?? { income: 0, expense: 0 };
      return {
        date,
        shortLabel: date.slice(5).replace('-', '/'),
        income: Math.round(val.income * 100) / 100,
        expense: Math.round(val.expense * 100) / 100,
      };
    });

    const maxSeriesValue = Math.max(
      100,
      ...series14.map((d) => Math.max(d.income, d.expense))
    );

    return {
      totalBilled,
      totalCollected,
      totalPendingDue,
      otherDirectIncome,
      slices: slicesRaw,
      sliceSum,
      series14,
      maxSeriesValue,
    };
  }, [
    allTimeRevenue,
    roomsSummary.totalPaid,
    roomsSummary.totalRemaining,
    labSummary.totalPaid,
    labSummary.totalRemaining,
    treasuryEntries,
    nonCancelledBookings,
    todayIso,
  ]);

  function openPaymentModal(b: Booking) {
    const matchedEntry = treasuryEntries.find(
      (e) =>
        e.type === 'income' &&
        e.category === 'كشوفات العيادات' &&
        ((b.referenceCode && e.notes?.includes(b.referenceCode)) || e.recipient === b.patientName)
    );
    setEditingBooking(b);
    setPaidInput(typeof b.paidAmount === 'number' ? String(b.paidAmount) : '');
    setPaidMethod(matchedEntry?.paymentMethod ?? 'cash');
    setNotesInput(b.paymentNotes ?? '');
    setMarkCompleted(b.status === 'completed');
    setModalError('');
  }

  async function handleSavePayment(e: React.FormEvent) {
    e.preventDefault();
    if (!editingBooking) return;
    setModalError('');

    const raw = paidInput.trim();
    const numericAmount = raw === '' ? 0 : Number(raw);
    if (Number.isNaN(numericAmount) || numericAmount < 0 || numericAmount > 1000000) {
      setModalError('يرجى إدخال مبلغ صحيح (0 أو أكثر).');
      return;
    }

    const roundedPaid = Math.round(numericAmount * 100) / 100;
    const nextStatus = markCompleted ? 'completed' : editingBooking.status;
    const cleanNotes = notesInput.trim();

    setSaving(true);
    try {
      await onUpdateBooking(editingBooking.id, {
        status: nextStatus,
        paidAmount: roundedPaid,
        paymentNotes: cleanNotes,
        paymentMethod: paidMethod,
      });
      setNotice(
        `تم حفظ التحصيل للمريض «${editingBooking.patientName}» (${roundedPaid.toLocaleString('en-US')} ج.م) وترحيل الحركة إلى الخزنة.`
      );
      setEditingBooking(null);
    } catch (err) {
      setModalError(err instanceof Error ? err.message : 'تعذر حفظ التحصيل.');
    } finally {
      setSaving(false);
    }
  }

  function openLabPayModal(order: WorkspaceRecord) {
    const discount = order.discountAmount ?? 0;
    const netTotal = Math.max(0, (order.amount ?? 0) - discount);
    const remaining = Math.max(
      0,
      Math.round((netTotal - (order.paidAmount ?? 0)) * 100) / 100
    );
    setLabPayTarget(order);
    setLabPayAmount(remaining > 0 ? String(remaining) : '0');
    setLabPayMethod('cash');
    setLabPayNotes('');
    setLabPayError('');
  }

  function buildReceiptFromOrder(
    order: WorkspaceRecord,
    paidNow: number,
    method: TreasuryPaymentMethod,
    treasuryEntry?: TreasuryEntry | null,
    customNotes?: string
  ): LabReceiptData {
    const rawTotal = order.amount ?? 0;
    const totalPaid = order.paidAmount ?? paidNow;
    const totalAmount = rawTotal > 0 ? Math.max(rawTotal, totalPaid) : totalPaid;
    const discountAmount = order.discountAmount ?? 0;
    const netTotal = Math.max(0, totalAmount - discountAmount);
    const remainingAmount = Math.max(0, Math.round((netTotal - totalPaid) * 100) / 100);
    const codeSource = (treasuryEntry?.id || order.id).replace(/[^a-zA-Z0-9]/g, '');
    return {
      receiptCode: codeSource.slice(-8).toUpperCase() || 'LAB-001',
      patientName: order.title,
      patientPhone: order.phone,
      testTitle: order.secondaryTitle || 'تحليل معمل',
      labName: order.relatedId ? partnerLabNameMap.get(order.relatedId) : undefined,
      date: treasuryEntry?.date || order.date || todayIso,
      paidNow,
      totalAmount,
      ...(discountAmount > 0 ? { discountAmount } : {}),
      totalPaid,
      remainingAmount,
      paymentMethod: method,
      notes: customNotes || treasuryEntry?.notes,
      cashierName: treasuryEntry?.createdByName || 'الحسابات والخزنة',
      confirmedToLab: true,
    };
  }

  async function handleSubmitLabPay(e: React.FormEvent) {
    e.preventDefault();
    if (!labPayTarget || !onCollectWorkspaceDue) return;
    const numeric = labPayAmount.trim() === '' ? 0 : Number(labPayAmount);
    if (!Number.isFinite(numeric) || numeric <= 0 || numeric > 10000000) {
      setLabPayError('يرجى إدخال قيمة مدفوعة أكبر من صفر.');
      return;
    }
    setPayingLab(true);
    setLabPayError('');
    try {
      const roundedCollected = Math.round(numeric * 100) / 100;
      const result = await onCollectWorkspaceDue(labPayTarget.id, {
        collectedAmount: roundedCollected,
        paymentMethod: labPayMethod,
        notes: labPayNotes.trim() || undefined,
      });
      const paidNow =
        result.treasuryEntry?.amount ??
        (roundedCollected > 0 ? roundedCollected : (result.record.paidAmount ?? 0));
      setNotice(
        `تم تأكيد دفع ${paidNow.toLocaleString('en-US')} ج.م لحساب المعمل (${result.record.title}) وتحويلها للمعمل. يمكنك طباعة الوصل بشكل مستقل.`
      );
      setLabPayTarget(null);
    } catch (err) {
      setLabPayError(err instanceof Error ? err.message : 'تعذر تأكيد الدفع والتحويل للمعمل.');
    } finally {
      setPayingLab(false);
    }
  }

  function buildReceiptFromRoom(
    room: Room,
    paidNow: number,
    method: TreasuryPaymentMethod,
    treasuryEntry?: TreasuryEntry | null,
    customNotes?: string
  ): LabReceiptData {
    const totalAmount = room.price ?? 0;
    const discountAmount = room.discountAmount ?? 0;
    const totalPaid = room.paidAmount ?? paidNow;
    const netTotal = Math.max(0, totalAmount - discountAmount);
    const remainingAmount = Math.max(0, Math.round((netTotal - totalPaid) * 100) / 100);
    const codeSource = (treasuryEntry?.id || room.id).replace(/[^a-zA-Z0-9]/g, '');
    return {
      receiptCode: codeSource.slice(-8).toUpperCase() || `RM-${room.roomNumber}`,
      patientName: room.patientName || `نزيل غرفة ${room.roomNumber}`,
      patientPhone: room.patientPhone,
      testTitle: `حجز غرفة رقم ${room.roomNumber}${room.diagnosis ? ` — ${room.diagnosis}` : ''}`,
      labName: 'غرف المركز',
      date: treasuryEntry?.date || (room.paidAt ? room.paidAt.slice(0, 10) : todayIso),
      paidNow,
      totalAmount,
      ...(discountAmount > 0 ? { discountAmount } : {}),
      totalPaid,
      remainingAmount,
      paymentMethod: method,
      notes: customNotes || room.paymentNotes || treasuryEntry?.notes,
      cashierName: treasuryEntry?.createdByName || 'الحسابات والخزنة',
      confirmedToLab: true,
      receiptTitle: 'إيصال سداد حجز غرفة',
      modalTitle: 'وصل دفع حجز غرفة',
      itemLabel: 'الغرفة والحجز',
      entityLabel: 'القسم',
      entityDefaultValue: 'غرف المركز',
      confirmationText: 'تم تأكيد الدفع لحجز الغرفة من خلال الحسابات',
      downloadPrefix: 'وصل-غرفة',
      totalLabel: 'سعر الغرفة',
    };
  }

  function openRoomPayModal(room: Room) {
    const discount = room.discountAmount ?? 0;
    const net = Math.max(0, (room.price ?? 0) - discount);
    const remaining = Math.max(
      0,
      Math.round((net - (room.paidAmount ?? 0)) * 100) / 100
    );
    setRoomPayTarget(room);
    setRoomPayAmount(remaining > 0 ? String(remaining) : '0');
    setRoomPayMethod(room.paymentMethod ?? 'cash');
    setRoomPayNotes(room.paymentNotes ?? '');
    setRoomPayError('');
  }

  async function handleSubmitRoomPay(e: React.FormEvent) {
    e.preventDefault();
    if (!roomPayTarget || !onCollectRoomPayment) return;
    const numeric = roomPayAmount.trim() === '' ? 0 : Number(roomPayAmount);
    if (!Number.isFinite(numeric) || numeric <= 0 || numeric > 10000000) {
      setRoomPayError('يرجى إدخال قيمة مدفوعة أكبر من صفر.');
      return;
    }
    setPayingRoom(true);
    setRoomPayError('');
    try {
      const rounded = Math.round(numeric * 100) / 100;
      const result = await onCollectRoomPayment(roomPayTarget.id, {
        collectedAmount: rounded,
        paymentMethod: roomPayMethod,
        notes: roomPayNotes.trim() || undefined,
      });
      const updatedRoom = result.room ?? {
        ...roomPayTarget,
        paidAmount: Math.round(((roomPayTarget.paidAmount ?? 0) + rounded) * 100) / 100,
        paymentMethod: roomPayMethod,
        paymentNotes: roomPayNotes.trim() || roomPayTarget.paymentNotes,
      };
      const paidNow =
        result.treasuryEntry?.amount ?? (rounded > 0 ? rounded : (updatedRoom.paidAmount ?? 0));
      setNotice(
        `تم تأكيد دفع ${paidNow.toLocaleString('en-US')} ج.م لغرفة رقم ${updatedRoom.roomNumber} (${updatedRoom.patientName || 'حجز غرفة'}) وتحديث قسم الغرف والخزنة.`
      );
      setRoomPayTarget(null);
    } catch (err) {
      setRoomPayError(err instanceof Error ? err.message : 'تعذر تأكيد دفع الغرفة.');
    } finally {
      setPayingRoom(false);
    }
  }

  function buildReceiptFromBooking(
    b: Booking,
    methodOverride?: TreasuryPaymentMethod
  ): LabReceiptData {
    const paidNow = b.paidAmount ?? 0;
    const discountAmount = b.discountAmount ?? 0;
    const codeSource = (b.referenceCode || b.id).replace(/[^a-zA-Z0-9]/g, '');
    const matchedEntry = !methodOverride
      ? treasuryEntries.find(
          (e) =>
            e.type === 'income' &&
            e.category === 'كشوفات العيادات' &&
            ((b.referenceCode && e.notes?.includes(b.referenceCode)) ||
              e.recipient === b.patientName)
        )
      : undefined;
    return {
      receiptCode: codeSource.slice(-8).toUpperCase() || 'CLN-001',
      patientName: b.patientName,
      patientPhone: b.patientPhone,
      testTitle: `${b.visitType} (${b.date})`,
      labName: b.clinicName,
      date: b.completedAt ? b.completedAt.slice(0, 10) : b.date,
      paidNow,
      ...(discountAmount > 0 ? { discountAmount } : {}),
      paymentMethod: methodOverride ?? matchedEntry?.paymentMethod ?? 'cash',
      notes: b.paymentNotes,
      cashierName: b.completedByName || b.updatedByName || 'الحسابات والخزنة',
      confirmedToLab: true,
      receiptTitle: 'إيصال سداد كشف طبي',
      modalTitle: 'وصل دفع كشف عيادة',
      itemLabel: 'نوع الكشف',
      entityLabel: 'العيادة',
      entityDefaultValue: b.clinicName,
      confirmationText: 'تم تأكيد دفع الكشف من خلال الحسابات',
      downloadPrefix: 'وصل-كشف',
    };
  }

  function openReceiptFromTreasuryEntry(entry: TreasuryEntry) {
    const codeSource = entry.id.replace(/[^a-zA-Z0-9]/g, '');
    const isRoom = entry.category.includes('غرف') || entry.title.includes('غرفة');
    const isClinic = entry.category.includes('كشوف');
    const isLab =
      entry.category.includes('المعمل') ||
      entry.category.includes('معمل') ||
      entry.title.includes('معمل');

    setActiveReceipt({
      autoPrint: true,
      data: {
        receiptCode: codeSource.slice(-8).toUpperCase() || 'REC-001',
        patientName: entry.recipient || entry.title,
        testTitle: entry.title,
        labName: entry.category,
        date: entry.date,
        paidNow: entry.amount,
        paymentMethod: entry.paymentMethod,
        notes: entry.notes,
        cashierName: entry.createdByName || 'الحسابات والخزنة',
        confirmedToLab: isLab || isRoom || isClinic,
        ...(isRoom
          ? {
              receiptTitle: 'إيصال سداد حجز غرفة',
              modalTitle: 'وصل دفع حجز غرفة',
              itemLabel: 'الغرفة والحجز',
              entityLabel: 'القسم',
              confirmationText: 'تم تأكيد الدفع لحجز الغرفة من خلال الحسابات',
              downloadPrefix: 'وصل-غرفة',
            }
          : isClinic
          ? {
              receiptTitle: 'إيصال سداد كشف طبي',
              modalTitle: 'وصل دفع كشف عيادة',
              itemLabel: 'نوع الكشف',
              entityLabel: 'العيادة',
              confirmationText: 'تم تأكيد دفع الكشف من خلال الحسابات',
              downloadPrefix: 'وصل-كشف',
            }
          : {}),
      },
    });
  }

  function openTreasuryModal(type: TreasuryEntryType) {
    setEntryType(type);
    setEntryCategory(type === 'expense' ? EXPENSE_CATEGORY_PRESETS[0] : INCOME_CATEGORY_PRESETS[0]);
    setEntryTitle('');
    setEntryAmount('');
    setEntryMethod('cash');
    setEntryDate(todayIso);
    setEntryRecipient('');
    setEntryNotes('');
    setLinkedLabOrderId('');
    setEntryError('');
    setTreasuryModalOpen(true);
  }

  async function handleSaveTreasuryEntry(e: React.FormEvent) {
    e.preventDefault();
    setEntryError('');

    const isLinkedLabPayment =
      entryType === 'income' && Boolean(linkedLabOrderId) && Boolean(onCollectWorkspaceDue);

    const cleanTitle = entryTitle.trim();
    const cleanCat = entryCategory.trim();
    const amountNum = Number(entryAmount);

    if (!isLinkedLabPayment && cleanTitle.length < 2) {
      setEntryError('يرجى كتابة بيان الحركة المالية (حرفان على الأقل).');
      return;
    }
    if (!cleanCat) {
      setEntryError('يرجى تحديد البند أو التصنيف.');
      return;
    }
    if (!Number.isFinite(amountNum) || amountNum <= 0 || amountNum > 10000000) {
      setEntryError('يرجى إدخال مبلغ صحيح أكبر من صفر.');
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(entryDate)) {
      setEntryError('يرجى تحديد تاريخ صحيح.');
      return;
    }

    setSavingEntry(true);
    try {
      if (isLinkedLabPayment && onCollectWorkspaceDue) {
        const result = await onCollectWorkspaceDue(linkedLabOrderId, {
          collectedAmount: Math.round(amountNum * 100) / 100,
          paymentMethod: entryMethod,
          notes: entryNotes.trim() || cleanTitle || undefined,
        });
        const paidNow = result.treasuryEntry?.amount ?? Math.round(amountNum * 100) / 100;
        setNotice(
          `تم تأكيد سداد ${paidNow.toLocaleString('en-US')} ج.م وتحويلها للمعمل (${result.record.title}).`
        );
        setTreasuryModalOpen(false);
        return;
      }

      if (!onCreateTreasuryEntry) return;
      const created = await onCreateTreasuryEntry({
        type: entryType,
        category: cleanCat,
        title: cleanTitle,
        amount: Math.round(amountNum * 100) / 100,
        paymentMethod: entryMethod,
        date: entryDate,
        recipient: entryRecipient.trim() || undefined,
        notes: entryNotes.trim() || undefined,
      });
      setNotice(
        created.type === 'expense'
          ? `تم تسجيل مصروف «${created.title}» بمبلغ ${created.amount.toLocaleString('en-US')} ج.م.`
          : `تم تسجيل توريد للخزنة «${created.title}» بمبلغ ${created.amount.toLocaleString('en-US')} ج.م.`
      );
      setTreasuryModalOpen(false);
    } catch (err) {
      setEntryError(err instanceof Error ? err.message : 'تعذر تسجيل الحركة المالية.');
    } finally {
      setSavingEntry(false);
    }
  }

  async function handleDeleteTreasury(entry: TreasuryEntry) {
    if (!onDeleteTreasuryEntry || deletingEntryId) return;
    setDeletingEntryId(entry.id);
    try {
      await onDeleteTreasuryEntry(entry.id);
      setConfirmDeleteEntryId(null);
      setNotice(`تم حذف القيد المالي «${entry.title}».`);
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'تعذر حذف القيد المالي.');
    } finally {
      setDeletingEntryId(null);
    }
  }

  function handleExportCsv() {
    const header = [
      'رقم المرجع',
      'التاريخ',
      'العيادة',
      'نوع الكشف',
      'اسم المريض',
      'التليفون',
      'الحالة',
      'المبلغ المدفوع (ج.م)',
      'الخصم (ج.م)',
      'ملاحظات الدفع',
      'مسجل الحجز',
      'مسئول الإتمام / التحصيل',
    ];
    const escapeCell = (val: string | number | undefined) => {
      const str = String(val ?? '').replace(/"/g, '""');
      return `"${str}"`;
    };
    const statusLabel = (s: BookingStatus) =>
      s === 'completed' ? 'مكتمل' : s === 'cancelled' ? 'ملغي' : 'مؤكد';

    const lines = [
      header.map(escapeCell).join(','),
      ...visibleRows.map((b) =>
        [
          b.referenceCode,
          b.date,
          b.clinicName,
          b.visitType,
          b.patientName,
          b.patientPhone,
          statusLabel(b.status),
          b.paidAmount ?? 0,
          b.discountAmount ?? 0,
          b.paymentNotes ?? '',
          b.createdByName ?? '',
          b.completedByName ?? b.updatedByName ?? '',
        ]
          .map(escapeCell)
          .join(',')
      ),
    ];

    const blob = new Blob([`\uFEFF${lines.join('\n')}`], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `accounting-${todayIso}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }

  function handleExportTreasuryCsv() {
    const header = [
      'النوع',
      'البند',
      'البيان',
      'المبلغ (ج.م)',
      'طريقة السداد',
      'التاريخ',
      'المستفيد / الجهة',
      'ملاحظات',
      'سُجل بواسطة',
    ];
    const escapeCell = (val: string | number | undefined) => {
      const str = String(val ?? '').replace(/"/g, '""');
      return `"${str}"`;
    };
    const lines = [
      header.map(escapeCell).join(','),
      ...visibleTreasuryEntries.map((entry) =>
        [
          entry.type === 'expense' ? 'مصروف' : 'توريد للخزنة',
          entry.category,
          entry.title,
          entry.amount,
          PAYMENT_METHOD_LABELS[entry.paymentMethod],
          entry.date,
          entry.recipient ?? '',
          entry.notes ?? '',
          entry.createdByName ?? '',
        ]
          .map(escapeCell)
          .join(',')
      ),
    ];

    const blob = new Blob([`\uFEFF${lines.join('\n')}`], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `treasury-${todayIso}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }

  return (
    <section
      aria-labelledby="accounting-station-heading"
      className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-5"
    >
      {/* Mint-Sage Header Banner */}
      <div className="bg-[#E9F3F0] border border-[#D0E4DD] rounded-2xl p-5 sm:p-6 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-start gap-3.5">
          <div className="w-11 h-11 rounded-xl bg-white text-[#155E53] border border-[#C6DDD5] flex items-center justify-center shrink-0 shadow-2xs">
            <Wallet className="w-5 h-5" aria-hidden="true" />
          </div>
          <div>
            <h1
              id="accounting-station-heading"
              className="font-display text-xl sm:text-2xl font-extrabold text-[#12433C]"
            >
              {activeSubTab === 'overview' ? 'ملخص الإيرادات والحسابات' : 'شاشة الحسابات والخزنة والمصروفات'}
            </h1>
            <p className="text-xs sm:text-sm text-[#4A6B63] mt-0.5">
              متابعة تحصيل الكشوفات، حركة الخزنة اليومية، والمصروفات وصافي الرصيد لحظياً
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {(canCollectPayments || canManageTreasury) && (
            <div
              role="tablist"
              aria-label="أقسام الحسابات"
              className="inline-flex flex-wrap items-center gap-1 p-1 bg-white/80 border border-[#C6DDD5] rounded-xl"
            >
              <button
                type="button"
                role="tab"
                aria-selected={activeSubTab === 'overview'}
                onClick={() => setActiveSubTab('overview')}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                  activeSubTab === 'overview'
                    ? 'bg-[#155E53] text-white shadow-2xs'
                    : 'text-[#355A52] hover:text-[#12433C] hover:bg-[#F4F7F6]'
                }`}
              >
                <LayoutGrid className="w-3.5 h-3.5" aria-hidden="true" />
                <span>نظرة عامة</span>
              </button>
              {canCollectPayments && (
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeSubTab === 'payments'}
                  onClick={() => setActiveSubTab('payments')}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                    activeSubTab === 'payments'
                      ? 'bg-[#155E53] text-white shadow-2xs'
                      : 'text-[#355A52] hover:text-[#12433C] hover:bg-[#F4F7F6]'
                  }`}
                >
                  <Banknote className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>تحصيل الكشوفات</span>
                </button>
              )}
              {canCollectPayments && (
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeSubTab === 'rooms-accounts'}
                  onClick={() => setActiveSubTab('rooms-accounts')}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                    activeSubTab === 'rooms-accounts'
                      ? 'bg-[#155E53] text-white shadow-2xs'
                      : 'text-[#355A52] hover:text-[#12433C] hover:bg-[#F4F7F6]'
                  }`}
                >
                  <BedDouble className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>حساب الغرف</span>
                  {roomsSummary.unpaidCount > 0 && (
                    <span className="min-w-[18px] h-[18px] px-1 inline-flex items-center justify-center text-[10px] font-bold bg-rose-600 text-white rounded-full tabular-nums">
                      {roomsSummary.unpaidCount}
                    </span>
                  )}
                </button>
              )}
              <button
                type="button"
                role="tab"
                aria-selected={activeSubTab === 'lab-accounts'}
                onClick={() => setActiveSubTab('lab-accounts')}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                  activeSubTab === 'lab-accounts'
                    ? 'bg-[#155E53] text-white shadow-2xs'
                    : 'text-[#355A52] hover:text-[#12433C] hover:bg-[#F4F7F6]'
                }`}
              >
                <FlaskConical className="w-3.5 h-3.5" aria-hidden="true" />
                <span>حساب المعمل</span>
                {labSummary.unpaidCount > 0 && (
                  <span className="min-w-[18px] h-[18px] px-1 inline-flex items-center justify-center text-[10px] font-bold bg-rose-600 text-white rounded-full tabular-nums">
                    {labSummary.unpaidCount}
                  </span>
                )}
              </button>
              {canManageTreasury && (
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeSubTab === 'treasury'}
                  onClick={() => setActiveSubTab('treasury')}
                  className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                    activeSubTab === 'treasury'
                      ? 'bg-[#155E53] text-white shadow-2xs'
                      : 'text-[#355A52] hover:text-[#12433C] hover:bg-[#F4F7F6]'
                  }`}
                >
                  <Vault className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>الخزنة والمصروفات ({treasuryEntries.length})</span>
                </button>
              )}
            </div>
          )}
          <LiveClockDate variant="light" compact />
        </div>
      </div>

      {notice && (
        <div
          role="status"
          className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs sm:text-sm text-emerald-900 font-medium flex items-center justify-between gap-2"
        >
          <span>{notice}</span>
          <button
            type="button"
            onClick={() => setNotice('')}
            aria-label="إغلاق التنبيه"
            className="text-emerald-700 hover:text-emerald-950 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {activeSubTab === 'overview' ? (
        <div className="space-y-5">
          {/* Gold-Framed 4-Card KPI Strip matching Screenshot 4 */}
          <div className="border-2 border-[#C8A44D]/75 rounded-2xl p-3 bg-white">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="bg-[#F8FBFA] border border-[#E5EEEC] rounded-xl p-4">
                <p className="text-xs font-semibold text-[#4A6B63]">إجمالي المفوتر والرسوم</p>
                <p className="text-2xl font-extrabold text-[#12433C] tabular-nums mt-1.5">
                  {overviewAnalytics.totalBilled.toLocaleString('en-US', { maximumFractionDigits: 2 })} ج.م
                </p>
                <p className="text-[11px] text-[#5A7A72] mt-1">العيادات + الغرف + المعمل + التوريدات</p>
              </div>

              <div className="bg-[#F8FBFA] border border-[#E5EEEC] rounded-xl p-4">
                <p className="text-xs font-semibold text-[#4A6B63]">إجمالي المدفوع المُحصّل</p>
                <p className="text-2xl font-extrabold text-[#155E53] tabular-nums mt-1.5">
                  {overviewAnalytics.totalCollected.toLocaleString('en-US', { maximumFractionDigits: 2 })} ج.م
                </p>
                <p className="text-[11px] text-[#5A7A72] mt-1 tabular-nums">
                  تحصيل اليوم (العيادات): {todayCompletedTotal.toLocaleString('en-US', { maximumFractionDigits: 2 })} ج.م
                </p>
              </div>

              <div className="bg-[#F8FBFA] border border-[#E5EEEC] rounded-xl p-4">
                <p className="text-xs font-semibold text-[#4A6B63]">المتبقي بانتظار التحصيل</p>
                <p className="text-2xl font-extrabold text-amber-800 tabular-nums mt-1.5">
                  {overviewAnalytics.totalPendingDue.toLocaleString('en-US', { maximumFractionDigits: 2 })} ج.م
                </p>
                <p className="text-[11px] text-[#5A7A72] mt-1 tabular-nums">
                  كشوفات بانتظار الدفع: {pendingAmountCount}
                </p>
              </div>

              <div className="bg-[#E9F3F0]/75 border border-[#C6DDD5] rounded-xl p-4">
                <p className="text-xs font-bold text-[#12433C]">صافي رصيد الخزنة الفعلي</p>
                <p
                  className={`text-2xl font-extrabold tabular-nums mt-1.5 ${
                    treasuryTotals.netBalance >= 0 ? 'text-[#155E53]' : 'text-rose-700'
                  }`}
                >
                  {treasuryTotals.netBalance.toLocaleString('en-US', { maximumFractionDigits: 2 })} ج.م
                </p>
                <p className="text-[11px] text-[#4A6B63] mt-1 tabular-nums">
                  المصروفات: {treasuryTotals.totalExpenses.toLocaleString('en-US', { maximumFractionDigits: 2 })} ج.م
                </p>
              </div>
            </div>
          </div>

          {/* 2 Real-Data Charts Grid: 14-Day Line Chart + Donut Revenue Breakdown */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* 14-Day Line Chart */}
            <div className="lg:col-span-7 bg-white border border-[#D9E5E1] rounded-2xl p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <TrendingUp className="w-4 h-4 text-[#155E53]" aria-hidden="true" />
                  <h2 className="text-sm sm:text-base font-extrabold text-[#12433C]">
                    إيرادات ومصروفات آخر 14 يوم
                  </h2>
                </div>
                <div className="flex items-center gap-4 text-[11px] font-bold">
                  <span className="inline-flex items-center gap-1.5 text-[#155E53]">
                    <span className="w-2.5 h-2.5 rounded-full bg-[#155E53]" />
                    الإيرادات
                  </span>
                  <span className="inline-flex items-center gap-1.5 text-rose-700">
                    <span className="w-2.5 h-2.5 rounded-full bg-rose-600" />
                    المصروفات
                  </span>
                </div>
              </div>

              <div className="w-full overflow-x-auto">
                <svg viewBox="0 0 640 220" className="w-full min-w-[460px] h-56" role="img" aria-label="رسم بياني لإيرادات ومصروفات آخر 14 يوم">
                  {/* Horizontal Gridlines */}
                  {[0, 0.25, 0.5, 0.75, 1].map((ratio) => {
                    const y = 180 - ratio * 150;
                    const labelVal = Math.round(overviewAnalytics.maxSeriesValue * ratio);
                    return (
                      <g key={ratio}>
                        <line x1="48" y1={y} x2="624" y2={y} stroke="#E5EEEC" strokeWidth="1" />
                        <text x="40" y={y + 4} textAnchor="end" fontSize="10" fill="#5A7A72" fontFamily="monospace">
                          {labelVal}
                        </text>
                      </g>
                    );
                  })}

                  {/* Income Polyline */}
                  <polyline
                    fill="none"
                    stroke="#155E53"
                    strokeWidth="2.8"
                    strokeLinejoin="round"
                    strokeLinecap="round"
                    points={overviewAnalytics.series14
                      .map((pt, idx) => {
                        const x = 56 + (idx / 13) * 560;
                        const y = 180 - (pt.income / overviewAnalytics.maxSeriesValue) * 150;
                        return `${x},${y}`;
                      })
                      .join(' ')}
                  />

                  {/* Expense Polyline */}
                  <polyline
                    fill="none"
                    stroke="#E11D48"
                    strokeWidth="2.4"
                    strokeDasharray="4 3"
                    strokeLinejoin="round"
                    strokeLinecap="round"
                    points={overviewAnalytics.series14
                      .map((pt, idx) => {
                        const x = 56 + (idx / 13) * 560;
                        const y = 180 - (pt.expense / overviewAnalytics.maxSeriesValue) * 150;
                        return `${x},${y}`;
                      })
                      .join(' ')}
                  />

                  {/* Points & Dates */}
                  {overviewAnalytics.series14.map((pt, idx) => {
                    const x = 56 + (idx / 13) * 560;
                    const yInc = 180 - (pt.income / overviewAnalytics.maxSeriesValue) * 150;
                    const yExp = 180 - (pt.expense / overviewAnalytics.maxSeriesValue) * 150;
                    return (
                      <g key={pt.date}>
                        <circle cx={x} cy={yInc} r="3.5" fill="#155E53" stroke="#fff" strokeWidth="1.5" />
                        {pt.expense > 0 && (
                          <circle cx={x} cy={yExp} r="3" fill="#E11D48" stroke="#fff" strokeWidth="1.2" />
                        )}
                        {idx % 2 === 0 && (
                          <text x={x} y="202" textAnchor="middle" fontSize="9.5" fill="#5A7A72" fontFamily="monospace">
                            {pt.shortLabel}
                          </text>
                        )}
                      </g>
                    );
                  })}
                </svg>
              </div>
            </div>

            {/* SVG Donut Chart: Revenue Distribution */}
            <div className="lg:col-span-5 bg-white border border-[#D9E5E1] rounded-2xl p-5 flex flex-col justify-between gap-4">
              <div className="flex items-center gap-2">
                <PieChart className="w-4 h-4 text-[#155E53]" aria-hidden="true" />
                <h2 className="text-sm sm:text-base font-extrabold text-[#12433C]">
                  توزيع الإيرادات حسب القسم
                </h2>
              </div>

              <div className="flex flex-col sm:flex-row items-center justify-center gap-6 py-2">
                <div className="relative w-44 h-44 shrink-0">
                  <svg viewBox="0 0 120 120" className="w-full h-full -rotate-90" role="img" aria-label="توزيع الإيرادات">
                    <circle cx="60" cy="60" r="44" fill="none" stroke="#E9F3F0" strokeWidth="16" />
                    {(() => {
                      const circumference = 2 * Math.PI * 44;
                      let cumulative = 0;
                      return overviewAnalytics.slices.map((slice) => {
                        if (overviewAnalytics.sliceSum <= 0 || slice.value <= 0) return null;
                        const fraction = slice.value / overviewAnalytics.sliceSum;
                        const dash = fraction * circumference;
                        const offset = -cumulative * circumference;
                        cumulative += fraction;
                        return (
                          <circle
                            key={slice.label}
                            cx="60"
                            cy="60"
                            r="44"
                            fill="none"
                            stroke={slice.color}
                            strokeWidth="16"
                            strokeDasharray={`${dash} ${circumference}`}
                            strokeDashoffset={offset}
                          />
                        );
                      });
                    })()}
                  </svg>
                  <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none">
                    <span className="text-[10px] font-semibold text-[#5A7A72]">المُحصّل</span>
                    <span className="text-sm font-extrabold text-[#12433C] tabular-nums">
                      {overviewAnalytics.totalCollected.toLocaleString('en-US', { maximumFractionDigits: 0 })}
                    </span>
                    <span className="text-[10px] text-[#5A7A72]">ج.م</span>
                  </div>
                </div>

                <div className="flex-1 w-full space-y-2.5">
                  {overviewAnalytics.slices.map((slice) => {
                    const pct =
                      overviewAnalytics.sliceSum > 0
                        ? Math.round((slice.value / overviewAnalytics.sliceSum) * 100)
                        : 0;
                    return (
                      <div key={slice.label} className="flex items-center justify-between gap-2 text-xs">
                        <div className="flex items-center gap-2 min-w-0">
                          <span
                            className="w-2.5 h-2.5 rounded-full shrink-0"
                            style={{ backgroundColor: slice.color }}
                          />
                          <span className="font-semibold text-[#12433C] truncate">{slice.label}</span>
                        </div>
                        <span className="font-bold text-[#355A52] tabular-nums whitespace-nowrap">
                          {slice.value.toLocaleString('en-US', { maximumFractionDigits: 0 })} ج.م ({pct}%)
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Quick Sub-module Jumps */}
              <div className="pt-3 border-t border-[#E5EEEC] grid grid-cols-2 sm:grid-cols-4 gap-2">
                {canCollectPayments && (
                  <button
                    type="button"
                    onClick={() => setActiveSubTab('payments')}
                    className="px-2.5 py-2 rounded-xl bg-[#F4F7F6] hover:bg-[#E9F3F0] text-xs font-bold text-[#155E53] transition-colors cursor-pointer"
                  >
                    تحصيل الكشوفات
                  </button>
                )}
                {canCollectPayments && (
                  <button
                    type="button"
                    onClick={() => setActiveSubTab('rooms-accounts')}
                    className="px-2.5 py-2 rounded-xl bg-[#F4F7F6] hover:bg-[#E9F3F0] text-xs font-bold text-[#155E53] transition-colors cursor-pointer"
                  >
                    حساب الغرف
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setActiveSubTab('lab-accounts')}
                  className="px-2.5 py-2 rounded-xl bg-[#F4F7F6] hover:bg-[#E9F3F0] text-xs font-bold text-[#155E53] transition-colors cursor-pointer"
                >
                  حساب المعمل
                </button>
                {canManageTreasury && (
                  <button
                    type="button"
                    onClick={() => setActiveSubTab('treasury')}
                    className="px-2.5 py-2 rounded-xl bg-[#155E53] hover:bg-[#12433C] text-xs font-bold text-white transition-colors cursor-pointer"
                  >
                    دفتر الخزنة
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      ) : activeSubTab === 'rooms-accounts' ? (
        <div className="space-y-5">
          {/* Rooms Accounts 4-column KPI strip */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <p className="text-xs text-slate-500">غرف محجوزة / نشطة</p>
              <p className="text-xl font-extrabold text-slate-900 tabular-nums mt-1">
                {roomsSummary.bookedCount}
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <p className="text-xs text-slate-500">إجمالي رسوم الغرف المحجوزة</p>
              <p className="text-xl font-extrabold text-slate-900 tabular-nums mt-1">
                {roomsSummary.totalAmount.toLocaleString('en-US', { maximumFractionDigits: 2 })} ج.م
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <p className="text-xs text-slate-500">تم تأكيد دفعه للغرف</p>
              <p className="text-xl font-extrabold text-emerald-700 tabular-nums mt-1">
                {roomsSummary.totalPaid.toLocaleString('en-US', { maximumFractionDigits: 2 })} ج.م
              </p>
            </div>
            <div className="bg-amber-50/70 border border-amber-200 rounded-xl p-4">
              <p className="text-xs text-amber-900 font-semibold">غرف بانتظار تأكيد الدفع</p>
              <p className="text-xl font-extrabold text-amber-900 tabular-nums mt-1">
                {roomsSummary.unpaidCount}
              </p>
            </div>
          </div>

          {/* Rooms Accounts Filter Toolbar */}
          <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
            <div role="tablist" className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              {(
                [
                  { id: 'all', label: `الكل (${activeBookedRooms.length})` },
                  { id: 'unpaid', label: `بانتظار الدفع (${roomsSummary.unpaidCount})` },
                  { id: 'paid', label: 'مؤكد الدفع' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={roomPaymentFilter === tab.id}
                  onClick={() => setRoomPaymentFilter(tab.id)}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                    roomPaymentFilter === tab.id
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="relative">
              <Search
                className="w-3.5 h-3.5 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="search"
                value={roomSearch}
                onChange={(e) => setRoomSearch(e.target.value)}
                placeholder="بحث برقم الغرفة، المريض، الهاتف..."
                className="bg-slate-50 border border-slate-300 rounded-lg pr-8 pl-3 py-1.5 text-xs text-slate-900 w-64 focus:outline-none focus:border-teal-700"
              />
            </div>
          </div>

          {/* Rooms Accounts Table */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-bold text-slate-900 flex items-center gap-1.5">
                <BedDouble className="w-4 h-4 text-amber-700" aria-hidden="true" />
                <span>حسابات غرف الحجز وتأكيد السداد ({visibleBookedRooms.length})</span>
              </span>
              <span className="text-slate-600">
                عند تأكيد الدفع من هنا يظهر التأكيد تلقائياً داخل قسم غرف الحجز
              </span>
            </div>

            {visibleBookedRooms.length === 0 ? (
              <div className="p-10 text-center text-sm text-slate-500">
                لا توجد غرف محجوزة مطابقة للتصفية الحالية.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-right border-collapse text-xs sm:text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                      <th className="py-3 px-4 whitespace-nowrap">الغرفة والمريض</th>
                      <th className="py-3 px-4 whitespace-nowrap">التليفون والتشخيص</th>
                      <th className="py-3 px-4 whitespace-nowrap">سعر الغرفة والمدفوع</th>
                      <th className="py-3 px-4 whitespace-nowrap">حالة التأكيد في الحسابات</th>
                      <th className="py-3 px-4 whitespace-nowrap">إجراءات</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {visibleBookedRooms.map((room) => {
                      const total = room.price ?? 0;
                      const discount = room.discountAmount ?? 0;
                      const netTotal = Math.max(0, total - discount);
                      const paid = room.paidAmount ?? 0;
                      const remaining = Math.max(0, Math.round((netTotal - paid) * 100) / 100);
                      const isPaidDone = isRoomConfirmedPaid(room);
                      return (
                        <tr key={room.id} className="hover:bg-slate-50/70">
                          <td className="py-3 px-4">
                            <div className="font-bold text-slate-900 tabular-nums">
                              غرفة رقم {room.roomNumber}
                            </div>
                            <div className="text-xs font-medium text-slate-700">
                              {room.patientName || 'محجوزة بدون اسم'}
                            </div>
                          </td>
                          <td className="py-3 px-4 text-xs text-slate-600">
                            {room.patientPhone && (
                              <div dir="ltr" className="font-mono tabular-nums text-right text-slate-800">
                                {room.patientPhone}
                              </div>
                            )}
                            <div className="truncate max-w-[220px]">
                              {room.diagnosis || room.notes || '—'}
                            </div>
                          </td>
                          <td className="py-3 px-4 whitespace-nowrap text-xs tabular-nums">
                            <div>
                              السعر: <strong>{total.toLocaleString('en-US')} ج.م</strong>
                            </div>
                            {discount > 0 && (
                              <div className="text-amber-700 font-semibold">
                                خصم: <strong>{discount.toLocaleString('en-US')} ج.م</strong>
                              </div>
                            )}
                            <div className="text-emerald-700">
                              المدفوع: <strong>{paid.toLocaleString('en-US')} ج.م</strong>
                            </div>
                            {remaining > 0.01 && (
                              <div className="text-rose-700 font-bold">
                                متبقي: {remaining.toLocaleString('en-US')} ج.م
                              </div>
                            )}
                          </td>
                          <td className="py-3 px-4 whitespace-nowrap">
                            {isPaidDone ? (
                              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-emerald-50 text-emerald-800 border border-emerald-200 text-[11px] font-bold">
                                <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                                <span>تم تأكيد الدفع من خلال الحسابات</span>
                              </span>
                            ) : paid > 0 ? (
                              <span className="inline-flex items-center px-2.5 py-1 rounded-md bg-amber-50 text-amber-800 border border-amber-200 text-[11px] font-bold">
                                مدفوع جزئياً بالحسابات
                              </span>
                            ) : (
                              <span className="inline-flex items-center px-2.5 py-1 rounded-md bg-rose-50 text-rose-700 border border-rose-200 text-[11px] font-bold">
                                بانتظار تأكيد الدفع
                              </span>
                            )}
                          </td>
                          <td className="py-3 px-4 whitespace-nowrap">
                            <div className="inline-flex items-center gap-1.5">
                              {onCollectRoomPayment && (!isPaidDone || total === 0) && (
                                <button
                                  type="button"
                                  onClick={() => openRoomPayModal(room)}
                                  className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg transition-colors cursor-pointer"
                                >
                                  <Banknote className="w-3.5 h-3.5" aria-hidden="true" />
                                  <span>{paid > 0 ? 'استكمال السداد' : 'تأكيد الدفع'}</span>
                                </button>
                              )}
                              {(paid > 0 || discount > 0) && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setActiveReceipt({
                                      autoPrint: true,
                                      data: buildReceiptFromRoom(
                                        room,
                                        paid,
                                        room.paymentMethod ?? 'cash'
                                      ),
                                    })
                                  }
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-teal-800 bg-teal-50 hover:bg-teal-100 border border-teal-200 rounded-lg transition-colors cursor-pointer"
                                >
                                  <Printer className="w-3.5 h-3.5" aria-hidden="true" />
                                  <span>طبع وصل</span>
                                </button>
                              )}
                            </div>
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
      ) : activeSubTab === 'lab-accounts' ? (
        <div className="space-y-5">
          {/* Lab Accounts 4-column KPI strip */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <p className="text-xs text-slate-500">إجمالي حسابات المعمل</p>
              <p className="text-xl font-extrabold text-slate-900 tabular-nums mt-1">
                {labSummary.totalAmount.toLocaleString('en-US', { maximumFractionDigits: 2 })} ج.م
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <p className="text-xs text-slate-500">تم تأكيد دفعه للمعمل</p>
              <p className="text-xl font-extrabold text-emerald-700 tabular-nums mt-1">
                {labSummary.totalPaid.toLocaleString('en-US', { maximumFractionDigits: 2 })} ج.م
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <p className="text-xs text-slate-500">المتبقي بانتظار السداد</p>
              <p className="text-xl font-extrabold text-rose-700 tabular-nums mt-1">
                {labSummary.totalRemaining.toLocaleString('en-US', { maximumFractionDigits: 2 })} ج.م
              </p>
            </div>
            <div className="bg-sky-50/70 border border-sky-200 rounded-xl p-4">
              <p className="text-xs text-sky-900 font-semibold">طلبات معمل مطلوب سدادها</p>
              <p className="text-xl font-extrabold text-sky-900 tabular-nums mt-1">
                {labSummary.unpaidCount}
              </p>
            </div>
          </div>

          {/* Lab Accounts Filter Toolbar */}
          <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
            <div role="tablist" className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
              {(
                [
                  { id: 'all', label: `الكل (${labOrders.length})` },
                  { id: 'unpaid', label: `مطلوب الدفع (${labSummary.unpaidCount})` },
                  { id: 'paid', label: 'مؤكد الدفع' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={labPaymentFilter === tab.id}
                  onClick={() => setLabPaymentFilter(tab.id)}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                    labPaymentFilter === tab.id
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="relative">
              <Search
                className="w-3.5 h-3.5 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="search"
                value={labSearch}
                onChange={(e) => setLabSearch(e.target.value)}
                placeholder="بحث باسم المريض، التحليل، أو المعمل..."
                className="bg-slate-50 border border-slate-300 rounded-lg pr-8 pl-3 py-1.5 text-xs text-slate-900 w-64 focus:outline-none focus:border-teal-700"
              />
            </div>
          </div>

          {/* Lab Accounts Table */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-bold text-slate-900 flex items-center gap-1.5">
                <FlaskConical className="w-4 h-4 text-sky-700" aria-hidden="true" />
                <span>حسابات المعمل وتأكيد الدفع ({visibleLabOrders.length})</span>
              </span>
              <span className="text-slate-600">
                عند السداد يتم التحويل للمعمل بتأكيد الدفع وطباعة وصل بالقيمة المدفوعة
              </span>
            </div>

            {visibleLabOrders.length === 0 ? (
              <div className="p-10 text-center text-sm text-slate-500">
                لا توجد طلبات معمل مطابقة للتصفية الحالية.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-right border-collapse text-xs sm:text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                      <th className="py-3 px-4 whitespace-nowrap">المريض</th>
                      <th className="py-3 px-4 whitespace-nowrap">التحليل والمعمل</th>
                      <th className="py-3 px-4 whitespace-nowrap">التاريخ</th>
                      <th className="py-3 px-4 whitespace-nowrap">المبالغ</th>
                      <th className="py-3 px-4 whitespace-nowrap">حالة التأكيد في الحسابات</th>
                      <th className="py-3 px-4 whitespace-nowrap">إجراءات (تأكيد وطبع الوصل)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {visibleLabOrders.map((order) => {
                      const rawTotal = order.amount ?? 0;
                      const discount = order.discountAmount ?? 0;
                      const paid = order.paidAmount ?? 0;
                      const total = rawTotal > 0 ? Math.max(rawTotal, paid) : paid;
                      const isConfirmed = isLabOrderConfirmedPaid(order);
                      const labName = order.relatedId ? partnerLabNameMap.get(order.relatedId) : undefined;
                      const matchedEntry = treasuryEntries.find(
                        (e) =>
                          e.type === 'income' &&
                          (e.recipient === order.title || e.title.includes(order.title)) &&
                          (e.category.includes('المعمل') || e.category.includes('معمل'))
                      );

                      return (
                        <tr key={order.id} className="hover:bg-slate-50/70">
                          <td className="py-3 px-4">
                            <div className="font-bold text-slate-900">{order.title}</div>
                            {order.phone && (
                              <div dir="ltr" className="text-xs font-mono text-slate-500 tabular-nums text-right">
                                {order.phone}
                              </div>
                            )}
                          </td>
                          <td className="py-3 px-4">
                            <div className="font-semibold text-slate-800">
                              {order.secondaryTitle || 'تحليل معمل'}
                            </div>
                            <div className="text-xs text-sky-700">
                              {labName ? `معمل: ${labName}` : 'معمل المركز الداخلي'}
                            </div>
                          </td>
                          <td className="py-3 px-4 whitespace-nowrap text-xs text-slate-700 tabular-nums">
                            {order.date ? formatIsoDateArabic(order.date) : '—'}
                          </td>
                          <td className="py-3 px-4 whitespace-nowrap text-xs tabular-nums">
                            <div>الإجمالي: <strong>{total.toLocaleString('en-US')} ج.م</strong></div>
                            {discount > 0 && (
                              <div className="text-amber-700 font-semibold">
                                خصم: <strong>{discount.toLocaleString('en-US')} ج.م</strong>
                              </div>
                            )}
                          </td>
                          <td className="py-3 px-4 whitespace-nowrap">
                            {isConfirmed ? (
                              <div className="flex flex-col items-start gap-1">
                                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-emerald-50 text-emerald-800 border border-emerald-200 text-[11px] font-bold">
                                  <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                                  <span>مؤكد</span>
                                </span>
                                <span className="text-[10px] font-semibold text-teal-800">
                                  تم التحويل إلى المعمل بتأكيد الدفع
                                </span>
                              </div>
                            ) : (
                              <span className="inline-flex items-center px-2.5 py-1 rounded-md bg-rose-50 text-rose-700 border border-rose-200 text-[11px] font-bold">
                                مطلوب السداد والتأكيد
                              </span>
                            )}
                          </td>
                          <td className="py-3 px-4 whitespace-nowrap">
                            <div className="inline-flex items-center gap-1.5">
                              {!isConfirmed && onCollectWorkspaceDue && (
                                <button
                                  type="button"
                                  onClick={() => openLabPayModal(order)}
                                  className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg transition-colors cursor-pointer"
                                >
                                  <Banknote className="w-3.5 h-3.5" aria-hidden="true" />
                                  <span>تأكيد الدفع</span>
                                </button>
                              )}
                              {(paid > 0 || discount > 0) && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setActiveReceipt({
                                      autoPrint: true,
                                      data: buildReceiptFromOrder(
                                        order,
                                        paid,
                                        matchedEntry?.paymentMethod || 'cash',
                                        matchedEntry
                                      ),
                                    })
                                  }
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-teal-800 bg-teal-50 hover:bg-teal-100 border border-teal-200 rounded-lg transition-colors cursor-pointer"
                                >
                                  <Printer className="w-3.5 h-3.5" aria-hidden="true" />
                                  <span>طبع وصل</span>
                                </button>
                              )}
                            </div>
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
      ) : activeSubTab === 'treasury' && canManageTreasury ? (
        <div className="space-y-5">
          {/* Treasury 4-column KPI strip */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <p className="text-xs text-slate-500">إجمالي تحصيل الكشوفات</p>
              <p className="text-xl font-extrabold text-teal-800 tabular-nums mt-1">
                {allTimeRevenue.toLocaleString('en-US', { maximumFractionDigits: 2 })} ج.م
              </p>
              <p className="text-[11px] text-slate-500 mt-1 tabular-nums">
                اليوم: {todayCompletedTotal.toLocaleString('en-US', { maximumFractionDigits: 2 })} ج.م
              </p>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <p className="text-xs text-slate-500">تحصيل الغرف والمعمل وتوريدات أخرى</p>
              <p className="text-xl font-extrabold text-sky-800 tabular-nums mt-1">
                {treasuryTotals.otherIncomeTotal.toLocaleString('en-US', {
                  maximumFractionDigits: 2,
                })}{' '}
                ج.م
              </p>
              <p className="text-[11px] text-slate-500 mt-1 tabular-nums">
                اليوم:{' '}
                {treasuryTotals.todayOtherIncome.toLocaleString('en-US', {
                  maximumFractionDigits: 2,
                })}{' '}
                ج.م
              </p>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <p className="text-xs text-slate-500">إجمالي المصروفات والمنصرف النقدي</p>
              <p className="text-xl font-extrabold text-rose-700 tabular-nums mt-1">
                {treasuryTotals.totalExpenses.toLocaleString('en-US', { maximumFractionDigits: 2 })} ج.م
              </p>
              <p className="text-[11px] text-slate-500 mt-1 tabular-nums">
                اليوم: {treasuryTotals.todayExpenses.toLocaleString('en-US', { maximumFractionDigits: 2 })} ج.م
              </p>
            </div>

            <div
              className={`border rounded-xl p-4 ${
                treasuryTotals.netBalance >= 0
                  ? 'bg-teal-50/70 border-teal-300'
                  : 'bg-rose-50/70 border-rose-300'
              }`}
            >
              <p className="text-xs text-slate-600 font-medium">صافي رصيد الخزنة الفعلي</p>
              <p
                className={`text-xl font-extrabold tabular-nums mt-1 ${
                  treasuryTotals.netBalance >= 0 ? 'text-teal-900' : 'text-rose-800'
                }`}
              >
                {treasuryTotals.netBalance.toLocaleString('en-US', { maximumFractionDigits: 2 })} ج.م
              </p>
              <p className="text-[11px] text-slate-600 mt-1 tabular-nums">
                صافي حركة اليوم: {treasuryTotals.todayNet.toLocaleString('en-US', { maximumFractionDigits: 2 })} ج.م
              </p>
            </div>
          </div>

          {/* Treasury Toolbar */}
          <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                {onCreateTreasuryEntry && (
                  <>
                    <button
                      type="button"
                      onClick={() => openTreasuryModal('expense')}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-rose-700 hover:bg-rose-800 rounded-lg transition-colors cursor-pointer"
                    >
                      <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>تسجيل مصروف</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => openTreasuryModal('income')}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>توريد للخزنة</span>
                    </button>
                  </>
                )}

                <div
                  role="tablist"
                  aria-label="تصفية نوع الحركة"
                  className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg"
                >
                  {(
                    [
                      { id: 'all', label: 'الكل' },
                      { id: 'expense', label: 'المصروفات' },
                      { id: 'income', label: 'التوريدات' },
                    ] as const
                  ).map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={treasuryTypeFilter === tab.id}
                      onClick={() => setTreasuryTypeFilter(tab.id)}
                      className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                        treasuryTypeFilter === tab.id
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>

                <select
                  aria-label="تصفية فترة الخزنة"
                  value={treasuryDateFilter}
                  onChange={(e) =>
                    setTreasuryDateFilter(e.target.value as 'today' | 'all' | 'custom')
                  }
                  className="bg-slate-50 border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-800"
                >
                  <option value="all">كل التواريخ</option>
                  <option value="today">اليوم فقط</option>
                  <option value="custom">تاريخ محدد</option>
                </select>

                {treasuryDateFilter === 'custom' && (
                  <input
                    type="date"
                    value={treasuryCustomDate}
                    onChange={(e) => setTreasuryCustomDate(e.target.value)}
                    aria-label="تاريخ حركات الخزنة"
                    className="bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs font-mono text-slate-900"
                  />
                )}

                <select
                  aria-label="طريقة الدفع"
                  value={treasuryMethodFilter}
                  onChange={(e) =>
                    setTreasuryMethodFilter(e.target.value as 'all' | TreasuryPaymentMethod)
                  }
                  className="bg-slate-50 border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs font-medium text-slate-800"
                >
                  <option value="all">كل طرق السداد</option>
                  <option value="cash">نقدي (خزنة)</option>
                  <option value="transfer">تحويل بنكي / محفظة</option>
                  <option value="card">بطاقة بنكية</option>
                </select>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <Search
                    className="w-3.5 h-3.5 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none"
                    aria-hidden="true"
                  />
                  <input
                    type="search"
                    value={treasurySearch}
                    onChange={(e) => setTreasurySearch(e.target.value)}
                    placeholder="بحث في البيان، البند، المستفيد..."
                    className="bg-slate-50 border border-slate-300 rounded-lg pr-8 pl-3 py-1.5 text-xs text-slate-900 w-56 focus:outline-none focus:border-teal-700"
                  />
                </div>

                {visibleTreasuryEntries.length > 0 && (
                  <button
                    type="button"
                    onClick={handleExportTreasuryCsv}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <Download className="w-3.5 h-3.5 text-teal-700" aria-hidden="true" />
                    <span>تصدير Excel</span>
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Treasury Ledger Table */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-bold text-slate-900 flex items-center gap-1.5">
                <Vault className="w-4 h-4 text-teal-700" aria-hidden="true" />
                <span>دفتر حركات الخزنة والمصروفات ({visibleTreasuryEntries.length})</span>
              </span>
              <div className="flex flex-wrap items-center gap-4 tabular-nums font-bold">
                <span className="text-teal-800">
                  توريدات المعروض: +{filteredTreasuryBalance.inc.toLocaleString('en-US')} ج.م
                </span>
                <span className="text-rose-700">
                  مصروفات المعروض: -{filteredTreasuryBalance.exp.toLocaleString('en-US')} ج.م
                </span>
              </div>
            </div>

            {visibleTreasuryEntries.length === 0 ? (
              <div className="p-10 text-center space-y-3">
                <p className="text-sm font-semibold text-slate-700">
                  لا توجد حركات خزنة أو مصروفات مسجلة حالياً ضمن هذه التصفية.
                </p>
                {onCreateTreasuryEntry && (
                  <div className="flex items-center justify-center gap-2">
                    <button
                      type="button"
                      onClick={() => openTreasuryModal('expense')}
                      className="px-3.5 py-2 text-xs font-semibold text-white bg-rose-700 hover:bg-rose-800 rounded-lg cursor-pointer"
                    >
                      تسجيل مصروف جديد
                    </button>
                    <button
                      type="button"
                      onClick={() => openTreasuryModal('income')}
                      className="px-3.5 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg cursor-pointer"
                    >
                      توريد رصيد للخزنة
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-right border-collapse text-xs sm:text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                      <th className="py-3 px-4 whitespace-nowrap">النوع والبند</th>
                      <th className="py-3 px-4 whitespace-nowrap">البيان والتفاصيل</th>
                      <th className="py-3 px-4 whitespace-nowrap">التاريخ والسداد</th>
                      <th className="py-3 px-4 whitespace-nowrap">المبلغ</th>
                      <th className="py-3 px-4 whitespace-nowrap">المسئول</th>
                      <th className="py-3 px-4 whitespace-nowrap">إجراءات</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {visibleTreasuryEntries.map((entry) => {
                      const isExpense = entry.type === 'expense';
                      return (
                        <tr key={entry.id} className="hover:bg-slate-50/70">
                          <td className="py-3 px-4 whitespace-nowrap">
                            <span
                              className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-bold rounded-md ${
                                isExpense
                                  ? 'bg-rose-50 text-rose-800 border border-rose-200'
                                  : 'bg-teal-50 text-teal-800 border border-teal-200'
                              }`}
                            >
                              {isExpense ? (
                                <ArrowUpRight className="w-3.5 h-3.5" aria-hidden="true" />
                              ) : (
                                <ArrowDownLeft className="w-3.5 h-3.5" aria-hidden="true" />
                              )}
                              <span>{isExpense ? 'مصروف' : 'توريد'}</span>
                            </span>
                            <div className="text-xs text-slate-600 mt-1 font-medium">
                              {entry.category}
                            </div>
                          </td>

                          <td className="py-3 px-4">
                            <div className="font-bold text-slate-900">{entry.title}</div>
                            {(entry.recipient || entry.notes) && (
                              <div className="text-xs text-slate-500 mt-0.5 max-w-[260px] truncate">
                                {[
                                  entry.recipient ? `الجهة: ${entry.recipient}` : '',
                                  entry.notes ?? '',
                                ]
                                  .filter(Boolean)
                                  .join(' · ')}
                              </div>
                            )}
                          </td>

                          <td className="py-3 px-4 whitespace-nowrap text-xs">
                            <div className="font-medium text-slate-800">
                              {formatIsoDateArabic(entry.date)}
                            </div>
                            <div className="text-slate-500 mt-0.5">
                              {PAYMENT_METHOD_LABELS[entry.paymentMethod]}
                            </div>
                          </td>

                          <td className="py-3 px-4 whitespace-nowrap tabular-nums">
                            <span
                              className={`font-extrabold ${
                                isExpense ? 'text-rose-700' : 'text-teal-800'
                              }`}
                            >
                              {isExpense ? '-' : '+'}
                              {entry.amount.toLocaleString('en-US', { maximumFractionDigits: 2 })} ج.م
                            </span>
                          </td>

                          <td className="py-3 px-4 whitespace-nowrap text-xs text-slate-600">
                            {entry.createdByName || 'الإدارة'}
                          </td>

                          <td className="py-3 px-4 whitespace-nowrap">
                            <div className="inline-flex items-center gap-1.5">
                              {!isExpense && (
                                <button
                                  type="button"
                                  onClick={() => openReceiptFromTreasuryEntry(entry)}
                                  title="طباعة وصل بالقيمة المدفوعة"
                                  className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-teal-800 bg-teal-50 hover:bg-teal-100 border border-teal-200 rounded-md transition-colors cursor-pointer"
                                >
                                  <Printer className="w-3 h-3" aria-hidden="true" />
                                  <span>وصل</span>
                                </button>
                              )}
                              {onDeleteTreasuryEntry &&
                                (confirmDeleteEntryId === entry.id ? (
                                  <div className="inline-flex items-center gap-1">
                                    <button
                                      type="button"
                                      disabled={deletingEntryId === entry.id}
                                      onClick={() => void handleDeleteTreasury(entry)}
                                      className="px-2.5 py-1 text-[11px] font-semibold text-white bg-rose-700 hover:bg-rose-800 rounded cursor-pointer"
                                    >
                                      تأكيد
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setConfirmDeleteEntryId(null)}
                                      className="px-2 py-1 text-[11px] text-slate-600 cursor-pointer"
                                    >
                                      تراجع
                                    </button>
                                  </div>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => setConfirmDeleteEntryId(entry.id)}
                                    aria-label={`حذف ${entry.title}`}
                                    className="p-1.5 text-rose-700 bg-rose-50 hover:bg-rose-100 rounded-md transition-colors cursor-pointer"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                                  </button>
                                ))}
                            </div>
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
      ) : (
        <>
          {/* 4-column KPI strip */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <p className="text-xs text-slate-500">تحصيل اليوم</p>
              <p className="text-xl font-extrabold text-teal-800 tabular-nums mt-1">
                {todayCompletedTotal.toLocaleString('en-US', { maximumFractionDigits: 2 })} ج.م
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <p className="text-xs text-slate-500">إجمالي إيرادات الكشوفات</p>
              <p className="text-xl font-extrabold text-slate-900 tabular-nums mt-1">
                {allTimeRevenue.toLocaleString('en-US', { maximumFractionDigits: 2 })} ج.م
              </p>
            </div>
            <div className="bg-white border border-slate-200 rounded-xl p-4">
              <p className="text-xs text-slate-500">إجمالي الحجوزات والكشوفات (ضمن التصفية)</p>
              <p className="text-xl font-extrabold text-slate-900 tabular-nums mt-1">
                {dateFilteredBookings.length}
              </p>
              <p className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
                مكتمل بالكشف: {completedCount}
              </p>
            </div>
            <div className="bg-amber-50/70 border border-amber-200 rounded-xl p-4">
              <p className="text-xs text-amber-900 font-semibold">حجوزات بانتظار تأكيد الدفع</p>
              <p className="text-xl font-extrabold text-amber-800 tabular-nums mt-1">
                {pendingAmountCount}
              </p>
            </div>
          </div>

          {/* Filter Toolbar */}
          <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <div
                  role="tablist"
                  aria-label="تصفية التاريخ"
                  className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg"
                >
                  {(
                    [
                      { id: 'all', label: 'كل الأيام' },
                      { id: 'today', label: 'اليوم' },
                      { id: 'custom', label: 'تاريخ محدد' },
                    ] as const
                  ).map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={dateFilter === tab.id}
                      onClick={() => setDateFilter(tab.id)}
                      className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                        dateFilter === tab.id
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>

                {dateFilter === 'custom' && (
                  <input
                    type="date"
                    value={customDate}
                    onChange={(e) => setCustomDate(e.target.value)}
                    aria-label="اختر التاريخ"
                    className="bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs font-mono text-slate-900"
                  />
                )}

                <select
                  aria-label="تصفية حسب العيادة"
                  value={clinicFilter}
                  onChange={(e) => setClinicFilter(e.target.value)}
                  className="bg-slate-50 border border-slate-300 rounded-lg px-3 py-1.5 text-xs font-medium text-slate-800"
                >
                  <option value="all">جميع العيادات</option>
                  {clinics.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>

                <select
                  aria-label="تصفية حالة التحصيل"
                  value={paymentFilter}
                  onChange={(e) =>
                    setPaymentFilter(e.target.value as 'all' | 'paid' | 'pending-amount')
                  }
                  className="bg-slate-50 border border-slate-300 rounded-lg px-3 py-1.5 text-xs font-medium text-slate-800"
                >
                  <option value="all">كل الحالات</option>
                  <option value="pending-amount">بانتظار الدفع (0 ج.م)</option>
                  <option value="paid">تم تأكيد الدفع</option>
                </select>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="relative">
                  <Search
                    className="w-3.5 h-3.5 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none"
                    aria-hidden="true"
                  />
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="بحث بالاسم، التليفون، الكود..."
                    className="bg-slate-50 border border-slate-300 rounded-lg pr-8 pl-3 py-1.5 text-xs text-slate-900 w-56 focus:outline-none focus:border-teal-700"
                  />
                </div>

                {visibleRows.length > 0 && (
                  <button
                    type="button"
                    onClick={handleExportCsv}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors cursor-pointer whitespace-nowrap"
                  >
                    <Download className="w-3.5 h-3.5 text-teal-700" aria-hidden="true" />
                    <span>تصدير Excel</span>
                  </button>
                )}
              </div>
            </div>

            {clinicTotals.length > 0 && (
              <div className="pt-3 border-t border-slate-100 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2">
                {clinicTotals.map((ct) => (
                  <button
                    key={ct.clinicId}
                    type="button"
                    onClick={() =>
                      setClinicFilter((prev) => (prev === ct.clinicId ? 'all' : ct.clinicId))
                    }
                    className={`text-right px-3 py-2 rounded-lg border transition-colors cursor-pointer ${
                      clinicFilter === ct.clinicId
                        ? 'bg-teal-50 border-teal-700 text-teal-950'
                        : 'bg-slate-50 border-slate-200 hover:border-slate-300 text-slate-800'
                    }`}
                  >
                    <p className="text-xs font-medium text-slate-600 truncate">{ct.clinicName}</p>
                    <p className="text-sm font-bold text-slate-900 tabular-nums mt-0.5">
                      {ct.total.toLocaleString('en-US', { maximumFractionDigits: 2 })} ج.م
                      <span className="text-[11px] font-normal text-slate-500 mr-1.5">
                        ({ct.count})
                      </span>
                    </p>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Accounting Ledger Table */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-bold text-slate-900 flex items-center gap-1.5">
                <Banknote className="w-4 h-4 text-teal-700" aria-hidden="true" />
                <span>دفتر التحصيل والمدفوعات ({visibleRows.length})</span>
              </span>
              <span className="font-bold text-teal-800 tabular-nums">
                إجمالي المعروض: {filteredSum.toLocaleString('en-US', { maximumFractionDigits: 2 })}{' '}
                ج.م
              </span>
            </div>

            {visibleRows.length === 0 ? (
              <div className="p-10 text-center text-sm text-slate-500">
                لا توجد سجلات مطابقة لمعايير التصفية الحالية.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-right border-collapse text-xs sm:text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                      <th className="py-3 px-4 whitespace-nowrap">المريض</th>
                      <th className="py-3 px-4 whitespace-nowrap">العيادة والكشف</th>
                      <th className="py-3 px-4 whitespace-nowrap">التاريخ</th>
                      <th className="py-3 px-4 whitespace-nowrap">الحالة</th>
                      <th className="py-3 px-4 whitespace-nowrap">المبلغ المحصل</th>
                      <th className="py-3 px-4 whitespace-nowrap">المسئول</th>
                      <th className="py-3 px-4 whitespace-nowrap">إجراءات</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {visibleRows.map((b) => (
                      <tr key={b.id} className="hover:bg-slate-50/70">
                        <td className="py-3 px-4">
                          <div className="font-semibold text-slate-900">{b.patientName}</div>
                          <div className="text-xs font-mono text-slate-500 tabular-nums" dir="ltr">
                            {b.patientPhone} · {b.referenceCode}
                          </div>
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <div className="font-medium text-slate-900">{b.clinicName}</div>
                          <div className="text-xs text-slate-500">{b.visitType}</div>
                        </td>
                        <td className="py-3 px-4 text-xs text-slate-700 whitespace-nowrap">
                          <span className="inline-flex items-center gap-1">
                            <CalendarDays className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
                            <span>{formatIsoDateArabic(b.date)}</span>
                          </span>
                        </td>
                        <td className="py-3 px-4 text-xs font-semibold whitespace-nowrap">
                          {(b.paidAmount ?? 0) > 0 ? (
                            <div className="flex flex-col items-start gap-0.5">
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-800 border border-emerald-200 text-[11px] font-bold">
                                <CheckCircle2 className="w-3 h-3" aria-hidden="true" />
                                <span>تم تأكيد الدفع</span>
                              </span>
                              <span className="text-[11px] text-slate-500 font-normal">
                                {b.status === 'completed' ? 'كشف مكتمل' : 'حجز مؤكد'}
                              </span>
                            </div>
                          ) : (
                            <div className="flex flex-col items-start gap-0.5">
                              <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-amber-50 text-amber-800 border border-amber-200 text-[11px] font-bold">
                                بانتظار تأكيد الدفع
                              </span>
                              <span className="text-[11px] text-slate-500 font-normal">
                                {b.status === 'completed' ? 'كشف مكتمل' : 'حجز مؤكد'}
                              </span>
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <div className="font-bold text-slate-900 tabular-nums">
                            {(b.paidAmount ?? 0).toLocaleString('en-US', {
                              maximumFractionDigits: 2,
                            })}{' '}
                            ج.م
                          </div>
                          {(b.discountAmount ?? 0) > 0 && (
                            <div className="text-[11px] font-semibold text-amber-700 tabular-nums">
                              خصم:{' '}
                              {(b.discountAmount ?? 0).toLocaleString('en-US', {
                                maximumFractionDigits: 2,
                              })}{' '}
                              ج.م
                            </div>
                          )}
                          {b.paymentNotes && (
                            <div
                              className="text-[11px] text-slate-500 max-w-[200px] truncate"
                              title={b.paymentNotes}
                            >
                              {b.paymentNotes}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-4 text-xs text-slate-600 whitespace-nowrap">
                          {b.completedByName || b.updatedByName || b.createdByName || 'الإدارة'}
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => openPaymentModal(b)}
                              className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-white rounded-md transition-colors cursor-pointer ${
                                (b.paidAmount ?? 0) > 0 || (b.discountAmount ?? 0) > 0
                                  ? 'bg-teal-700 hover:bg-teal-800'
                                  : 'bg-emerald-600 hover:bg-emerald-700'
                              }`}
                            >
                              {(b.paidAmount ?? 0) > 0 || (b.discountAmount ?? 0) > 0 ? (
                                <>
                                  <Pencil className="w-3 h-3" aria-hidden="true" />
                                  <span>تعديل</span>
                                </>
                              ) : (
                                <>
                                  <Banknote className="w-3.5 h-3.5" aria-hidden="true" />
                                  <span>تأكيد الدفع</span>
                                </>
                              )}
                            </button>
                            {((b.paidAmount ?? 0) > 0 || (b.discountAmount ?? 0) > 0) && (
                              <button
                                type="button"
                                onClick={() =>
                                  setActiveReceipt({
                                    autoPrint: true,
                                    data: buildReceiptFromBooking(b),
                                  })
                                }
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-teal-800 bg-teal-50 hover:bg-teal-100 border border-teal-200 rounded-md transition-colors cursor-pointer"
                              >
                                <Printer className="w-3.5 h-3.5" aria-hidden="true" />
                                <span>طبع وصل</span>
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => setReportBooking(b)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors cursor-pointer"
                            >
                              <FileText className="w-3.5 h-3.5 text-teal-700" aria-hidden="true" />
                              <span>تقرير</span>
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}

      {/* Collect / Edit Payment Modal */}
      {editingBooking && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="acc-payment-title"
          className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4"
        >
          <form
            onSubmit={handleSavePayment}
            className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6 space-y-4"
          >
            <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-200">
              <div>
                <h3
                  id="acc-payment-title"
                  className="font-display text-base font-bold text-slate-900"
                >
                  تسجيل / تعديل التحصيل المالي
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {editingBooking.patientName} · {editingBooking.clinicName}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingBooking(null)}
                aria-label="إغلاق"
                className="p-1 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {modalError && (
              <div
                role="alert"
                className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800"
              >
                {modalError}
              </div>
            )}

            <div className="space-y-1.5">
              <label
                htmlFor="acc-paid-input"
                className="block text-xs font-semibold text-slate-700"
              >
                المبلغ المدفوع (ج.م)
              </label>
              <input
                id="acc-paid-input"
                type="number"
                min={0}
                step="0.5"
                required
                value={paidInput}
                onChange={(e) => setPaidInput(e.target.value)}
                placeholder="0"
                className="w-full bg-white border border-slate-300 rounded-lg px-3.5 py-2.5 text-sm font-mono text-slate-900 focus:outline-none focus:border-teal-700"
              />
            </div>

            <div className="space-y-1.5">
              <span className="block text-xs font-semibold text-slate-700">طريقة السداد للخزنة</span>
              <div className="grid grid-cols-3 gap-2">
                {(['cash', 'transfer', 'card'] as const).map((method) => (
                  <button
                    key={method}
                    type="button"
                    onClick={() => setPaidMethod(method)}
                    className={`py-2 px-2 rounded-lg border text-xs font-semibold transition-colors cursor-pointer ${
                      paidMethod === method
                        ? 'bg-teal-50 border-teal-700 text-teal-900'
                        : 'bg-white border-slate-200 text-slate-600 hover:border-slate-300'
                    }`}
                  >
                    {method === 'cash' ? 'نقدي (خزنة)' : method === 'transfer' ? 'تحويل' : 'بطاقة'}
                  </button>
                ))}
              </div>
              <p className="text-[11px] text-slate-500">
                يتم ترحيل قيمة التحصيل تلقائياً إلى الخزنة وإتاحة طباعة الإيصال.
              </p>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="acc-notes-input"
                className="block text-xs font-semibold text-slate-700"
              >
                ملاحظات الدفع أو الإيصال (اختياري)
              </label>
              <input
                id="acc-notes-input"
                type="text"
                maxLength={300}
                value={notesInput}
                onChange={(e) => setNotesInput(e.target.value)}
                placeholder="ملاحظة إضافية أو رقم مرجعي..."
                className="w-full bg-white border border-slate-300 rounded-lg px-3.5 py-2 text-sm text-slate-900 focus:outline-none focus:border-teal-700"
              />
            </div>

            {editingBooking.status !== 'completed' && (
              <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={markCompleted}
                  onChange={(e) => setMarkCompleted(e.target.checked)}
                  className="rounded border-slate-300 text-teal-700"
                />
                <span>تعيين حالة الكشف كمكتمل بعد التحصيل</span>
              </label>
            )}

            <div className="pt-2 flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingBooking(null)}
                className="px-4 py-2 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="button"
                onClick={() => {
                  const previewPaid =
                    (editingBooking.paidAmount ?? 0) > 0
                      ? (editingBooking.paidAmount ?? 0)
                      : Math.max(0, Number(paidInput) || 0);
                  const isConfirmedPaid = (editingBooking.paidAmount ?? 0) > 0;
                  setActiveReceipt({
                    autoPrint: true,
                    data: {
                      ...buildReceiptFromBooking(
                        {
                          ...editingBooking,
                          paidAmount: previewPaid,
                          paymentNotes: notesInput.trim() || editingBooking.paymentNotes,
                        },
                        paidMethod
                      ),
                      confirmedToLab: isConfirmedPaid,
                      confirmationText: isConfirmedPaid
                        ? 'تم تأكيد دفع الكشف من خلال الحسابات'
                        : 'بيان دفع للطباعة — بانتظار تأكيد الدفع',
                    },
                  });
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs sm:text-sm font-semibold text-teal-800 bg-teal-50 hover:bg-teal-100 border border-teal-200 rounded-lg transition-colors cursor-pointer"
              >
                <Printer className="w-4 h-4" aria-hidden="true" />
                <span>طباعة الوصل</span>
              </button>
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:bg-slate-300 rounded-lg transition-colors cursor-pointer"
              >
                <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                <span>{saving ? 'جاري التأكيد...' : 'تأكيد الدفع'}</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Add Treasury Entry Modal */}
      {treasuryModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="treasury-modal-title"
          className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4 overflow-y-auto"
        >
          <form
            onSubmit={handleSaveTreasuryEntry}
            className="bg-white border border-slate-200 rounded-xl max-w-lg w-full p-6 space-y-4 my-6"
          >
            <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-200">
              <div>
                <h3
                  id="treasury-modal-title"
                  className="font-display text-base font-bold text-slate-900"
                >
                  {entryType === 'expense' ? 'تسجيل مصروف من الخزنة' : 'تسجيل توريد / إيراد للخزنة'}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  يُخصم المصروف ويُضاف التوريد تلقائياً إلى صافي رصيد الخزنة الفعلي
                </p>
              </div>
              <button
                type="button"
                onClick={() => setTreasuryModalOpen(false)}
                aria-label="إغلاق"
                className="p-1 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {entryError && (
              <div
                role="alert"
                className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800"
              >
                {entryError}
              </div>
            )}

            <div className="grid grid-cols-2 gap-2 p-1 bg-slate-100 rounded-lg">
              <button
                type="button"
                onClick={() => {
                  setEntryType('expense');
                  setEntryCategory(EXPENSE_CATEGORY_PRESETS[0]);
                }}
                className={`py-2 text-xs font-bold rounded-md transition-colors cursor-pointer ${
                  entryType === 'expense'
                    ? 'bg-rose-700 text-white shadow-xs'
                    : 'text-slate-700 hover:text-slate-900'
                }`}
              >
                مصروف (-)
              </button>
              <button
                type="button"
                onClick={() => {
                  setEntryType('income');
                  setEntryCategory(INCOME_CATEGORY_PRESETS[0]);
                }}
                className={`py-2 text-xs font-bold rounded-md transition-colors cursor-pointer ${
                  entryType === 'income'
                    ? 'bg-teal-700 text-white shadow-xs'
                    : 'text-slate-700 hover:text-slate-900'
                }`}
              >
                توريد للخزنة (+)
              </button>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="tr-title" className="block text-xs font-semibold text-slate-700">
                البيان / الوصف <span className="text-rose-600">*</span>
              </label>
              <input
                id="tr-title"
                type="text"
                required
                maxLength={160}
                value={entryTitle}
                onChange={(e) => setEntryTitle(e.target.value)}
                placeholder={
                  entryType === 'expense'
                    ? 'مثال: شراء مستلزمات تعقيم / سداد فاتورة كهرباء...'
                    : 'مثال: توريد عهدة خزنة / إيداع بنكي...'
                }
                className="w-full bg-white border border-slate-300 rounded-lg px-3.5 py-2 text-sm text-slate-900 focus:outline-none focus:border-teal-700"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="tr-category" className="block text-xs font-semibold text-slate-700">
                البند / التصنيف <span className="text-rose-600">*</span>
              </label>
              <input
                id="tr-category"
                type="text"
                required
                maxLength={60}
                value={entryCategory}
                onChange={(e) => setEntryCategory(e.target.value)}
                className="w-full bg-white border border-slate-300 rounded-lg px-3.5 py-2 text-sm text-slate-900 focus:outline-none focus:border-teal-700"
              />
              <div className="flex flex-wrap gap-1">
                {(entryType === 'expense' ? EXPENSE_CATEGORY_PRESETS : INCOME_CATEGORY_PRESETS).map(
                  (preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setEntryCategory(preset)}
                      className={`px-2 py-0.5 text-[11px] rounded border cursor-pointer ${
                        entryCategory === preset
                          ? 'bg-teal-50 border-teal-600 text-teal-900 font-semibold'
                          : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100'
                      }`}
                    >
                      {preset}
                    </button>
                  )
                )}
              </div>
            </div>

            {entryType === 'income' &&
              (entryCategory.includes('المعمل') || entryCategory.includes('معمل')) &&
              unpaidLabOrders.length > 0 &&
              onCollectWorkspaceDue && (
                <div className="p-3 rounded-xl bg-sky-50/75 border border-sky-200 space-y-2">
                  <label
                    htmlFor="tr-linked-lab"
                    className="block text-xs font-bold text-sky-900"
                  >
                    تحويل مباشر لحساب مريض بالمعمل (تأكيد الدفع)
                  </label>
                  <select
                    id="tr-linked-lab"
                    value={linkedLabOrderId}
                    onChange={(e) => {
                      const id = e.target.value;
                      setLinkedLabOrderId(id);
                      const target = unpaidLabOrders.find((o) => o.id === id);
                      if (target) {
                        const rem = Math.max(
                          0,
                          Math.round(
                            (Math.max(0, (target.amount ?? 0) - (target.discountAmount ?? 0)) -
                              (target.paidAmount ?? 0)) *
                              100
                          ) / 100
                        );
                        setEntryTitle(`حساب المعمل - ${target.title}`);
                        setEntryRecipient(target.title);
                        if (rem > 0) setEntryAmount(String(rem));
                      }
                    }}
                    className="w-full bg-white border border-sky-300 rounded-lg px-3 py-2 text-xs text-slate-900"
                  >
                    <option value="">توريد معمل عام (بدون ربط بطلب محدد)</option>
                    {unpaidLabOrders.map((o) => {
                      const rem = Math.max(
                        0,
                        Math.round(
                          (Math.max(0, (o.amount ?? 0) - (o.discountAmount ?? 0)) -
                            (o.paidAmount ?? 0)) *
                            100
                        ) / 100
                      );
                      return (
                        <option key={o.id} value={o.id}>
                          {o.title} — {o.secondaryTitle || 'تحليل'} (المتبقي: {rem} ج.م)
                        </option>
                      );
                    })}
                  </select>
                </div>
              )}

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="space-y-1">
                <label htmlFor="tr-amount" className="block text-xs font-semibold text-slate-700">
                  المبلغ (ج.م) <span className="text-rose-600">*</span>
                </label>
                <input
                  id="tr-amount"
                  type="number"
                  min={0.5}
                  step="0.5"
                  required
                  value={entryAmount}
                  onChange={(e) => setEntryAmount(e.target.value)}
                  placeholder="0"
                  className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-sm font-mono text-slate-900"
                />
              </div>

              <div className="space-y-1">
                <label htmlFor="tr-method" className="block text-xs font-semibold text-slate-700">
                  طريقة السداد
                </label>
                <select
                  id="tr-method"
                  value={entryMethod}
                  onChange={(e) => setEntryMethod(e.target.value as TreasuryPaymentMethod)}
                  className="w-full bg-white border border-slate-300 rounded-lg px-2.5 py-2 text-xs sm:text-sm text-slate-900"
                >
                  <option value="cash">نقدي (خزنة)</option>
                  <option value="transfer">تحويل / محفظة</option>
                  <option value="card">بطاقة بنكية</option>
                </select>
              </div>

              <div className="space-y-1">
                <label htmlFor="tr-date" className="block text-xs font-semibold text-slate-700">
                  التاريخ
                </label>
                <input
                  id="tr-date"
                  type="date"
                  required
                  value={entryDate}
                  onChange={(e) => setEntryDate(e.target.value)}
                  className="w-full bg-white border border-slate-300 rounded-lg px-2.5 py-2 text-xs sm:text-sm font-mono text-slate-900"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label htmlFor="tr-recipient" className="block text-xs font-semibold text-slate-700">
                  {entryType === 'expense' ? 'المستفيد / الجهة (اختياري)' : 'المودع (اختياري)'}
                </label>
                <input
                  id="tr-recipient"
                  type="text"
                  maxLength={120}
                  value={entryRecipient}
                  onChange={(e) => setEntryRecipient(e.target.value)}
                  placeholder="اسم المورد أو الشخص..."
                  className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-sm text-slate-900"
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="tr-notes" className="block text-xs font-semibold text-slate-700">
                  ملاحظات أو رقم إيصال (اختياري)
                </label>
                <input
                  id="tr-notes"
                  type="text"
                  maxLength={300}
                  value={entryNotes}
                  onChange={(e) => setEntryNotes(e.target.value)}
                  placeholder="رقم الفاتورة أو أي تفاصيل..."
                  className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-sm text-slate-900"
                />
              </div>
            </div>

            <div className="pt-2 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setTreasuryModalOpen(false)}
                className="px-4 py-2 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="submit"
                disabled={savingEntry}
                className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs sm:text-sm font-semibold text-white rounded-lg transition-colors cursor-pointer disabled:bg-slate-300 ${
                  entryType === 'expense'
                    ? 'bg-rose-700 hover:bg-rose-800'
                    : 'bg-teal-700 hover:bg-teal-800'
                }`}
              >
                <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                <span>{savingEntry ? 'جاري الحفظ...' : 'حفظ الحركة المالية'}</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {roomPayTarget && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-slate-950/55 flex items-center justify-center p-4"
        >
          <form
            onSubmit={handleSubmitRoomPay}
            className="bg-white border border-slate-200 rounded-2xl max-w-md w-full p-5 space-y-4 shadow-2xl"
          >
            <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-200">
              <div>
                <h3 className="font-display text-base font-bold text-slate-900">
                  تأكيد دفع حجز غرفة
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  غرفة رقم {roomPayTarget.roomNumber} · {roomPayTarget.patientName || 'حجز غرفة'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setRoomPayTarget(null)}
                className="p-1 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {roomPayError && (
              <div role="alert" className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800">
                {roomPayError}
              </div>
            )}

            <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900">
              عند تأكيد الدفع يظهر التأكيد تلقائياً في <strong>قسم غرف الحجز</strong> ويتم ترحيل المبلغ
              للخزنة، ويمكنك طباعة الوصل بشكل مستقل.
            </div>

            <div className="space-y-3 text-xs sm:text-sm">
              <div className="space-y-1">
                <label className="block text-xs font-semibold text-slate-700">
                  القيمة المدفوعة الآن (ج.م)
                </label>
                <input
                  type="number"
                  min={0}
                  step="0.5"
                  required
                  value={roomPayAmount}
                  onChange={(e) => setRoomPayAmount(e.target.value)}
                  className="w-full bg-white border border-slate-300 rounded-xl px-3.5 py-2 font-mono text-slate-900 focus:outline-none focus:border-emerald-600"
                />
              </div>

              <div className="space-y-1">
                <label className="block text-xs font-semibold text-slate-700">طريقة الدفع</label>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      { id: 'cash', label: 'نقدي (خزنة)' },
                      { id: 'transfer', label: 'تحويل' },
                      { id: 'card', label: 'بطاقة بنكية' },
                    ] as { id: TreasuryPaymentMethod; label: string }[]
                  ).map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setRoomPayMethod(m.id)}
                      className={`py-2 px-2 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                        roomPayMethod === m.id
                          ? 'bg-emerald-700 text-white border-emerald-700'
                          : 'bg-white text-slate-700 border-slate-300'
                      }`}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1">
                <label className="block text-xs font-semibold text-slate-700">ملاحظات (اختياري)</label>
                <input
                  type="text"
                  maxLength={250}
                  value={roomPayNotes}
                  onChange={(e) => setRoomPayNotes(e.target.value)}
                  placeholder="تفاصيل إضافية للوصل..."
                  className="w-full bg-white border border-slate-300 rounded-xl px-3.5 py-2 text-slate-900 focus:outline-none focus:border-emerald-600"
                />
              </div>
            </div>

            <div className="pt-3 border-t border-slate-200 flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setRoomPayTarget(null)}
                className="px-4 py-2 text-xs font-semibold text-slate-600 hover:text-slate-900 cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="button"
                onClick={() => {
                  const previewPaid =
                    (roomPayTarget.paidAmount ?? 0) > 0
                      ? (roomPayTarget.paidAmount ?? 0)
                      : Math.max(0, Number(roomPayAmount) || 0);
                  const isConfirmedPaid = (roomPayTarget.paidAmount ?? 0) > 0;
                  setActiveReceipt({
                    autoPrint: true,
                    data: {
                      ...buildReceiptFromRoom(
                        roomPayTarget,
                        previewPaid,
                        roomPayMethod,
                        undefined,
                        roomPayNotes.trim() || undefined
                      ),
                      confirmedToLab: isConfirmedPaid,
                      confirmationText: isConfirmedPaid
                        ? 'تم تأكيد الدفع لحجز الغرفة من خلال الحسابات'
                        : 'بيان دفع غرفة للطباعة — بانتظار تأكيد الدفع',
                    },
                  });
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-teal-800 bg-teal-50 hover:bg-teal-100 border border-teal-200 rounded-xl transition-colors cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" aria-hidden="true" />
                <span>طباعة الوصل</span>
              </button>
              <button
                type="submit"
                disabled={payingRoom}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 rounded-xl transition-colors cursor-pointer"
              >
                <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{payingRoom ? 'جاري التأكيد...' : 'تأكيد الدفع'}</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {labPayTarget && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-slate-950/55 flex items-center justify-center p-4"
        >
          <form
            onSubmit={handleSubmitLabPay}
            className="bg-white border border-slate-200 rounded-2xl max-w-md w-full p-5 space-y-4 shadow-2xl"
          >
            <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-200">
              <div>
                <h3 className="font-display text-base font-bold text-slate-900">
                  تأكيد دفع حساب المعمل
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {labPayTarget.title} · {labPayTarget.secondaryTitle || 'تحليل معمل'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setLabPayTarget(null)}
                className="p-1 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {labPayError && (
              <div role="alert" className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800">
                {labPayError}
              </div>
            )}

            <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900">
              عند تأكيد الدفع سيتم التحويل تلقائياً إلى <strong>قسم المعمل</strong> بتأكيد الدفع،
              ويمكنك <strong>طباعة الوصل</strong> بشكل مستقل.
            </div>

            <div className="space-y-3 text-xs sm:text-sm">
              <div className="space-y-1">
                <label className="block text-xs font-semibold text-slate-700">
                  القيمة المدفوعة الآن (ج.م)
                </label>
                <input
                  type="number"
                  min={0}
                  step="0.5"
                  required
                  value={labPayAmount}
                  onChange={(e) => setLabPayAmount(e.target.value)}
                  className="w-full bg-white border border-slate-300 rounded-xl px-3.5 py-2 font-mono text-slate-900 focus:outline-none focus:border-emerald-600"
                />
              </div>

              <div className="space-y-1">
                <label className="block text-xs font-semibold text-slate-700">طريقة الدفع</label>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      { id: 'cash', label: 'نقدي (خزنة)' },
                      { id: 'transfer', label: 'تحويل' },
                      { id: 'card', label: 'بطاقة بنكية' },
                    ] as { id: TreasuryPaymentMethod; label: string }[]
                  ).map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setLabPayMethod(m.id)}
                      className={`py-2 px-2 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                        labPayMethod === m.id
                          ? 'bg-emerald-700 text-white border-emerald-700'
                          : 'bg-white text-slate-700 border-slate-300'
                      }`}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1">
                <label className="block text-xs font-semibold text-slate-700">ملاحظات (اختياري)</label>
                <input
                  type="text"
                  maxLength={250}
                  value={labPayNotes}
                  onChange={(e) => setLabPayNotes(e.target.value)}
                  placeholder="تفاصيل إضافية للوصل..."
                  className="w-full bg-white border border-slate-300 rounded-xl px-3.5 py-2 text-slate-900 focus:outline-none focus:border-emerald-600"
                />
              </div>
            </div>

            <div className="pt-3 border-t border-slate-200 flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setLabPayTarget(null)}
                className="px-4 py-2 text-xs font-semibold text-slate-600 hover:text-slate-900 cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="button"
                onClick={() => {
                  const previewPaid =
                    (labPayTarget.paidAmount ?? 0) > 0
                      ? (labPayTarget.paidAmount ?? 0)
                      : Math.max(0, Number(labPayAmount) || 0);
                  const isConfirmedPaid = (labPayTarget.paidAmount ?? 0) > 0;
                  setActiveReceipt({
                    autoPrint: true,
                    data: {
                      ...buildReceiptFromOrder(
                        labPayTarget,
                        previewPaid,
                        labPayMethod,
                        undefined,
                        labPayNotes.trim() || undefined
                      ),
                      confirmedToLab: isConfirmedPaid,
                      confirmationText: isConfirmedPaid
                        ? 'تم تأكيد الدفع والتحويل إلى قسم المعمل'
                        : 'بيان سداد للطباعة — بانتظار تأكيد الدفع',
                    },
                  });
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-teal-800 bg-teal-50 hover:bg-teal-100 border border-teal-200 rounded-xl transition-colors cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" aria-hidden="true" />
                <span>طباعة الوصل</span>
              </button>
              <button
                type="submit"
                disabled={payingLab}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 rounded-xl transition-colors cursor-pointer"
              >
                <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{payingLab ? 'جاري التأكيد...' : 'تأكيد الدفع'}</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {activeReceipt && (
        <LabPaymentReceiptModal
          receipt={activeReceipt.data}
          centerName={centerName}
          hotline={hotline}
          logoUrl={logoUrl}
          autoPrint={activeReceipt.autoPrint}
          onClose={() => setActiveReceipt(null)}
        />
      )}

      {reportBooking && (
        <PatientReportModal
          patientName={reportBooking.patientName}
          patientPhone={reportBooking.patientPhone}
          bookings={bookings.filter((b) => b.patientPhone === reportBooking.patientPhone)}
          centerName={centerName}
          hotline={hotline}
          showPaymentValues
          onClose={() => setReportBooking(null)}
        />
      )}
    </section>
  );
}

