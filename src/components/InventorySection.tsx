import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownUp,
  CheckCircle2,
  Download,
  Minus,
  Package,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import type {
  CreateInventoryItemPayload,
  InventoryCategory,
  InventoryItem,
} from '../types.ts';
import { formatIsoDateArabic, getCairoTodayIso } from '../utils/dates.ts';
import { LiveClockDate } from './LiveClockDate.tsx';

interface InventorySectionProps {
  items: InventoryItem[];
  loading: boolean;
  canManage: boolean;
  onCreateItem: (payload: CreateInventoryItemPayload) => Promise<InventoryItem>;
  onUpdateItem: (
    id: string,
    payload: Partial<CreateInventoryItemPayload> & { lastMovementNote?: string }
  ) => Promise<InventoryItem>;
  onAdjustStock: (id: string, delta: number, note?: string) => Promise<InventoryItem>;
  onDeleteItem: (id: string) => Promise<void>;
}

const CATEGORY_LABELS: Record<InventoryCategory, string> = {
  consumables: 'مستلزمات استهلاكية',
  medications: 'أدوية ومستحضرات',
  sterilization: 'تعقيم وتطهير',
  equipment: 'أجهزة وأدوات',
  lab: 'مستلزمات معمل وأشعة',
};

const UNIT_PRESETS = ['علبة', 'قطعة', 'عبوة', 'زجاجة', 'شريط', 'كيس', 'بكرة'];

function getExpiryStatus(
  expiryDate: string | undefined,
  todayIso: string
): 'none' | 'expired' | 'soon' | 'ok' {
  if (!expiryDate || !/^\d{4}-\d{2}-\d{2}$/.test(expiryDate)) return 'none';
  if (expiryDate < todayIso) return 'expired';
  const todayMs = Date.parse(`${todayIso}T00:00:00Z`);
  const expMs = Date.parse(`${expiryDate}T00:00:00Z`);
  const diffDays = Math.round((expMs - todayMs) / (24 * 60 * 60 * 1000));
  if (diffDays <= 30) return 'soon';
  return 'ok';
}

export function InventorySection({
  items,
  loading,
  canManage,
  onCreateItem,
  onUpdateItem,
  onAdjustStock,
  onDeleteItem,
}: InventorySectionProps) {
  const todayIso = useMemo(() => getCairoTodayIso(), []);
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'all' | InventoryCategory>('all');
  const [stockFilter, setStockFilter] = useState<'all' | 'low' | 'expiry'>('all');
  const [notice, setNotice] = useState('');
  const [actionError, setActionError] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Add / Edit Item Modal
  const [modalOpen, setModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<InventoryItem | null>(null);
  const [nameInput, setNameInput] = useState('');
  const [categoryInput, setCategoryInput] = useState<InventoryCategory>('consumables');
  const [unitInput, setUnitInput] = useState('علبة');
  const [quantityInput, setQuantityInput] = useState('0');
  const [minStockInput, setMinStockInput] = useState('5');
  const [unitCostInput, setUnitCostInput] = useState('0');
  const [supplierInput, setSupplierInput] = useState('');
  const [expiryInput, setExpiryInput] = useState('');
  const [notesInput, setNotesInput] = useState('');
  const [formError, setFormError] = useState('');
  const [savingItem, setSavingItem] = useState(false);

  // Stock Movement Modal
  const [adjustItem, setAdjustItem] = useState<InventoryItem | null>(null);
  const [movementType, setMovementType] = useState<'in' | 'out'>('in');
  const [movementAmount, setMovementAmount] = useState('1');
  const [movementNote, setMovementNote] = useState('');
  const [movementError, setMovementError] = useState('');
  const [savingMovement, setSavingMovement] = useState(false);

  const stats = useMemo(() => {
    let lowStockCount = 0;
    let expiryAlertCount = 0;
    let totalValue = 0;
    for (const item of items) {
      if (item.quantity <= item.minStock) lowStockCount += 1;
      const expStatus = getExpiryStatus(item.expiryDate, todayIso);
      if (expStatus === 'expired' || expStatus === 'soon') expiryAlertCount += 1;
      totalValue += item.quantity * item.unitCost;
    }
    return {
      totalItems: items.length,
      lowStockCount,
      expiryAlertCount,
      totalValue: Math.round(totalValue * 100) / 100,
    };
  }, [items, todayIso]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return items.filter((item) => {
      if (categoryFilter !== 'all' && item.category !== categoryFilter) return false;
      if (stockFilter === 'low' && item.quantity > item.minStock) return false;
      if (stockFilter === 'expiry') {
        const st = getExpiryStatus(item.expiryDate, todayIso);
        if (st !== 'expired' && st !== 'soon') return false;
      }
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.unit.toLowerCase().includes(q) ||
        (item.supplier ?? '').toLowerCase().includes(q) ||
        (item.notes ?? '').toLowerCase().includes(q) ||
        CATEGORY_LABELS[item.category].toLowerCase().includes(q)
      );
    });
  }, [items, categoryFilter, stockFilter, searchQuery, todayIso]);

  function openCreateModal() {
    setEditingItem(null);
    setNameInput('');
    setCategoryInput('consumables');
    setUnitInput('علبة');
    setQuantityInput('10');
    setMinStockInput('5');
    setUnitCostInput('0');
    setSupplierInput('');
    setExpiryInput('');
    setNotesInput('');
    setFormError('');
    setModalOpen(true);
  }

  function openEditModal(item: InventoryItem) {
    setEditingItem(item);
    setNameInput(item.name);
    setCategoryInput(item.category);
    setUnitInput(item.unit);
    setQuantityInput(String(item.quantity));
    setMinStockInput(String(item.minStock));
    setUnitCostInput(String(item.unitCost));
    setSupplierInput(item.supplier ?? '');
    setExpiryInput(item.expiryDate ?? '');
    setNotesInput(item.notes ?? '');
    setFormError('');
    setModalOpen(true);
  }

  async function handleSaveItem(e: React.FormEvent) {
    e.preventDefault();
    setFormError('');
    const cleanName = nameInput.trim();
    const cleanUnit = unitInput.trim();
    const qty = Number(quantityInput);
    const minStock = Number(minStockInput);
    const unitCost = Number(unitCostInput || '0');

    if (cleanName.length < 2) {
      setFormError('يرجى كتابة اسم الصنف أو المستلزم الطبي (حرفان على الأقل).');
      return;
    }
    if (!cleanUnit) {
      setFormError('يرجى تحديد وحدة القياس (مثل: علبة، قطعة، عبوة).');
      return;
    }
    if (!Number.isFinite(qty) || qty < 0) {
      setFormError('يرجى إدخال كمية حالية صحيحة (0 أو أكثر).');
      return;
    }
    if (!Number.isFinite(minStock) || minStock < 0) {
      setFormError('يرجى إدخال حد أدنى للتنبيه صحيح (0 أو أكثر).');
      return;
    }
    if (!Number.isFinite(unitCost) || unitCost < 0) {
      setFormError('يرجى إدخال تكلفة وحدة صحيحة (0 أو أكثر).');
      return;
    }

    const payload: CreateInventoryItemPayload = {
      name: cleanName,
      category: categoryInput,
      unit: cleanUnit,
      quantity: Math.round(qty * 100) / 100,
      minStock: Math.round(minStock * 100) / 100,
      unitCost: Math.round(unitCost * 100) / 100,
      supplier: supplierInput.trim() || undefined,
      expiryDate: expiryInput.trim() || undefined,
      notes: notesInput.trim() || undefined,
    };

    setSavingItem(true);
    try {
      if (editingItem) {
        const updated = await onUpdateItem(editingItem.id, payload);
        setNotice(`تم تحديث بيانات الصنف «${updated.name}» بنجاح.`);
      } else {
        const created = await onCreateItem(payload);
        setNotice(`تمت إضافة الصنف «${created.name}» إلى المخزون بنجاح.`);
      }
      setModalOpen(false);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'تعذر حفظ بيانات الصنف.');
    } finally {
      setSavingItem(false);
    }
  }

  async function handleQuickDelta(item: InventoryItem, delta: number) {
    if (!canManage || busyId) return;
    if (item.quantity + delta < 0) {
      setActionError(`الكمية المتاحة من «${item.name}» هي 0 ولا يمكن صرف المزيد.`);
      return;
    }
    setActionError('');
    setBusyId(item.id);
    try {
      const updated = await onAdjustStock(
        item.id,
        delta,
        delta > 0 ? `وارد سريع (+${delta})` : `منصرف سريع (${delta})`
      );
      setNotice(
        `تم تحديث رصيد «${updated.name}» إلى ${updated.quantity} ${updated.unit}.`
      );
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'تعذر تحديث كمية الصنف.');
    } finally {
      setBusyId(null);
    }
  }

  function openMovementModal(item: InventoryItem) {
    setAdjustItem(item);
    setMovementType('in');
    setMovementAmount('1');
    setMovementNote('');
    setMovementError('');
  }

  async function handleSubmitMovement(e: React.FormEvent) {
    e.preventDefault();
    if (!adjustItem) return;
    setMovementError('');
    const amt = Number(movementAmount);
    if (!Number.isFinite(amt) || amt <= 0) {
      setMovementError('يرجى إدخال كمية موجبة أكبر من صفر.');
      return;
    }
    const delta = movementType === 'in' ? amt : -amt;
    if (adjustItem.quantity + delta < 0) {
      setMovementError(
        `الكمية المطلوب صرفها (${amt}) أكبر من الرصيد المتاح (${adjustItem.quantity} ${adjustItem.unit}).`
      );
      return;
    }

    setSavingMovement(true);
    try {
      const defaultNote =
        movementType === 'in' ? `توريد للمخزون (+${amt})` : `صرف مستلزمات (-${amt})`;
      const updated = await onAdjustStock(
        adjustItem.id,
        delta,
        movementNote.trim() || defaultNote
      );
      setNotice(
        `تم تسجيل حركة ${movementType === 'in' ? 'الوارد' : 'المنصرف'} لـ «${updated.name}» — الرصيد الحالي: ${updated.quantity} ${updated.unit}.`
      );
      setAdjustItem(null);
    } catch (err) {
      setMovementError(err instanceof Error ? err.message : 'تعذر تسجيل حركة المخزون.');
    } finally {
      setSavingMovement(false);
    }
  }

  async function handleDelete(item: InventoryItem) {
    if (!canManage || busyId) return;
    setActionError('');
    setBusyId(item.id);
    try {
      await onDeleteItem(item.id);
      setConfirmDeleteId(null);
      setNotice(`تم حذف الصنف «${item.name}» من المخزون.`);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'تعذر حذف الصنف.');
    } finally {
      setBusyId(null);
    }
  }

  function handleExportCsv() {
    const header = [
      'اسم الصنف',
      'التصنيف',
      'الكمية الحالية',
      'الوحدة',
      'الحد الأدنى',
      'الحالة',
      'سعر الوحدة (ج.م)',
      'إجمالي القيمة (ج.م)',
      'المورد',
      'تاريخ الصلاحية',
      'آخر حركة',
      'ملاحظات',
    ];
    const escapeCell = (val: string | number | undefined) => {
      const str = String(val ?? '').replace(/"/g, '""');
      return `"${str}"`;
    };
    const lines = [
      header.map(escapeCell).join(','),
      ...filteredItems.map((item) =>
        [
          item.name,
          CATEGORY_LABELS[item.category],
          item.quantity,
          item.unit,
          item.minStock,
          item.quantity <= item.minStock ? 'ناقص - يحتاج توريد' : 'متوفر',
          item.unitCost,
          Math.round(item.quantity * item.unitCost * 100) / 100,
          item.supplier ?? '',
          item.expiryDate ?? '',
          item.lastMovementNote ?? '',
          item.notes ?? '',
        ]
          .map(escapeCell)
          .join(',')
      ),
    ];

    const blob = new Blob([`\uFEFF${lines.join('\n')}`], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `medical-inventory-${todayIso}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }

  return (
    <section
      aria-labelledby="inventory-section-heading"
      className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-5"
    >
      {/* Mint-Sage Header Banner */}
      <div className="bg-[#E9F3F0] border border-[#D0E4DD] rounded-2xl p-5 sm:p-6 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-start gap-3.5">
          <div className="w-11 h-11 rounded-xl bg-white text-[#155E53] border border-[#C6DDD5] flex items-center justify-center shrink-0 shadow-2xs">
            <Package className="w-5 h-5" aria-hidden="true" />
          </div>
          <div>
            <h1
              id="inventory-section-heading"
              className="font-display text-xl sm:text-2xl font-extrabold text-[#12433C]"
            >
              إدارة المخزون والمستلزمات الطبية
            </h1>
            <p className="text-xs sm:text-sm text-[#4A6B63] mt-0.5">
              متابعة الأرصدة اليومية، تنبيهات النواقص وانتهاء الصلاحية، وحركات الوارد والمنصرف لحظياً
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <LiveClockDate variant="light" compact />
          {canManage && (
            <button
              type="button"
              onClick={openCreateModal}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs sm:text-sm font-bold text-white bg-[#155E53] hover:bg-[#12433C] rounded-xl transition-colors cursor-pointer whitespace-nowrap shadow-xs"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              <span>إضافة صنف جديد</span>
            </button>
          )}
        </div>
      </div>

      {/* 4-column KPI strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">إجمالي الأصناف المسجلة</p>
          <p className="text-xl font-extrabold text-slate-900 tabular-nums mt-1">
            {stats.totalItems}
          </p>
        </div>
        <button
          type="button"
          onClick={() => setStockFilter((prev) => (prev === 'low' ? 'all' : 'low'))}
          className={`text-right border rounded-xl p-4 transition-colors cursor-pointer ${
            stockFilter === 'low'
              ? 'bg-amber-50 border-amber-400'
              : 'bg-white border-slate-200 hover:border-slate-300'
          }`}
        >
          <p className="text-xs text-slate-500">أصناف تحت الحد الأدنى (نواقص)</p>
          <p
            className={`text-xl font-extrabold tabular-nums mt-1 ${
              stats.lowStockCount > 0 ? 'text-amber-700' : 'text-teal-800'
            }`}
          >
            {stats.lowStockCount}
          </p>
        </button>
        <button
          type="button"
          onClick={() => setStockFilter((prev) => (prev === 'expiry' ? 'all' : 'expiry'))}
          className={`text-right border rounded-xl p-4 transition-colors cursor-pointer ${
            stockFilter === 'expiry'
              ? 'bg-rose-50 border-rose-400'
              : 'bg-white border-slate-200 hover:border-slate-300'
          }`}
        >
          <p className="text-xs text-slate-500">صلاحية منتهية أو خلال 30 يوماً</p>
          <p
            className={`text-xl font-extrabold tabular-nums mt-1 ${
              stats.expiryAlertCount > 0 ? 'text-rose-700' : 'text-teal-800'
            }`}
          >
            {stats.expiryAlertCount}
          </p>
        </button>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">القيمة التقديرية للمخزون</p>
          <p className="text-xl font-extrabold text-teal-800 tabular-nums mt-1">
            {stats.totalValue.toLocaleString('en-US', { maximumFractionDigits: 2 })} ج.م
          </p>
        </div>
      </div>

      {/* Filter Toolbar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5 flex-1">
          <div className="relative flex-1 min-w-[200px] max-w-sm">
            <Search
              className="w-3.5 h-3.5 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="بحث باسم الصنف، المورد، الوحدة..."
              className="w-full bg-slate-50 border border-slate-300 rounded-lg pr-8 pl-3 py-1.5 text-xs sm:text-sm text-slate-900 focus:outline-none focus:border-teal-700"
            />
          </div>

          <select
            aria-label="تصفية حسب التصنيف"
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value as 'all' | InventoryCategory)}
            className="bg-slate-50 border border-slate-300 rounded-lg px-3 py-1.5 text-xs font-medium text-slate-800"
          >
            <option value="all">جميع التصنيفات</option>
            {(Object.keys(CATEGORY_LABELS) as InventoryCategory[]).map((cat) => (
              <option key={cat} value={cat}>
                {CATEGORY_LABELS[cat]}
              </option>
            ))}
          </select>

          <div
            role="tablist"
            aria-label="تصفية حالة المخزون"
            className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg"
          >
            {(
              [
                { id: 'all', label: 'الكل' },
                { id: 'low', label: 'النواقص فقط' },
                { id: 'expiry', label: 'تنبيهات الصلاحية' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={stockFilter === tab.id}
                onClick={() => setStockFilter(tab.id)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                  stockFilter === tab.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        {filteredItems.length > 0 && (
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

      {notice && (
        <div
          role="status"
          className="p-3.5 rounded-lg bg-teal-50 border border-teal-200 text-xs sm:text-sm text-teal-900 font-medium flex items-center justify-between gap-2"
        >
          <span>{notice}</span>
          <button
            type="button"
            onClick={() => setNotice('')}
            aria-label="إغلاق"
            className="text-teal-700 hover:text-teal-900 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {actionError && (
        <div
          role="alert"
          className="p-3.5 rounded-lg bg-rose-50 border border-rose-200 text-xs sm:text-sm text-rose-800 font-medium flex items-center justify-between gap-2"
        >
          <span>{actionError}</span>
          <button
            type="button"
            onClick={() => setActionError('')}
            aria-label="إغلاق"
            className="text-rose-700 hover:text-rose-900 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Inventory Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="font-bold text-slate-900">
            سجل أصناف المخزون ({filteredItems.length})
          </span>
          {!canManage && (
            <span className="text-slate-500">
              وضع العرض فقط (صلاحية التعديل غير مفعلة لهذا الدور)
            </span>
          )}
        </div>

        {loading ? (
          <div className="p-10 text-center text-sm text-slate-500">
            جاري تحميل بيانات المخزون والمستلزمات الطبية...
          </div>
        ) : filteredItems.length === 0 ? (
          <div className="p-10 text-center space-y-3">
            <p className="text-sm font-semibold text-slate-800">
              {items.length === 0
                ? 'لا توجد أصناف مسجلة في المخزون حتى الآن'
                : 'لا توجد أصناف مطابقة لمعايير البحث الحالية'}
            </p>
            {items.length === 0 && canManage && (
              <button
                type="button"
                onClick={openCreateModal}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                <span>إضافة أول صنف للمخزون</span>
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-right border-collapse text-xs sm:text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-semibold text-slate-600">
                  <th className="py-3 px-4 whitespace-nowrap">الصنف والمورد</th>
                  <th className="py-3 px-4 whitespace-nowrap">التصنيف</th>
                  <th className="py-3 px-4 whitespace-nowrap">الرصيد الحالي</th>
                  <th className="py-3 px-4 whitespace-nowrap">القيمة والتكلفة</th>
                  <th className="py-3 px-4 whitespace-nowrap">الصلاحية وآخر حركة</th>
                  {canManage && <th className="py-3 px-4 whitespace-nowrap">إجراءات</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredItems.map((item) => {
                  const isLow = item.quantity <= item.minStock;
                  const expStatus = getExpiryStatus(item.expiryDate, todayIso);
                  const isBusy = busyId === item.id;
                  const itemTotal = Math.round(item.quantity * item.unitCost * 100) / 100;

                  return (
                    <tr key={item.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4">
                        <div className="font-bold text-slate-900">{item.name}</div>
                        {(item.supplier || item.notes) && (
                          <div className="text-xs text-slate-500 mt-0.5 max-w-[240px] truncate">
                            {[item.supplier ? `المورد: ${item.supplier}` : '', item.notes ?? '']
                              .filter(Boolean)
                              .join(' · ')}
                          </div>
                        )}
                      </td>

                      <td className="py-3 px-4 whitespace-nowrap text-xs font-medium text-slate-700">
                        {CATEGORY_LABELS[item.category]}
                      </td>

                      <td className="py-3 px-4 whitespace-nowrap">
                        <div className="flex items-center gap-2">
                          <span
                            className={`font-extrabold tabular-nums ${
                              item.quantity === 0
                                ? 'text-rose-700'
                                : isLow
                                ? 'text-amber-700'
                                : 'text-teal-800'
                            }`}
                          >
                            {item.quantity} {item.unit}
                          </span>
                          {isLow && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-bold bg-amber-100 text-amber-900 rounded">
                              <AlertTriangle className="w-3 h-3" aria-hidden="true" />
                              <span>{item.quantity === 0 ? 'نفد' : 'ناقص'}</span>
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-500 tabular-nums mt-0.5">
                          الحد الأدنى للتنبيه: {item.minStock} {item.unit}
                        </div>
                      </td>

                      <td className="py-3 px-4 whitespace-nowrap tabular-nums">
                        <div className="font-semibold text-slate-900">
                          {itemTotal.toLocaleString('en-US', { maximumFractionDigits: 2 })} ج.م
                        </div>
                        <div className="text-[11px] text-slate-500">
                          سعر الوحدة: {item.unitCost.toLocaleString('en-US', { maximumFractionDigits: 2 })} ج.م
                        </div>
                      </td>

                      <td className="py-3 px-4">
                        {item.expiryDate ? (
                          <div
                            className={`text-xs font-semibold tabular-nums ${
                              expStatus === 'expired'
                                ? 'text-rose-700'
                                : expStatus === 'soon'
                                ? 'text-amber-700'
                                : 'text-slate-700'
                            }`}
                          >
                            {formatIsoDateArabic(item.expiryDate)}
                            {expStatus === 'expired' && ' (منتهي الصلاحية)'}
                            {expStatus === 'soon' && ' (قارب الانتهاء)'}
                          </div>
                        ) : (
                          <span className="text-xs text-slate-400">بدون تاريخ صلاحية</span>
                        )}
                        {item.lastMovementNote && (
                          <div className="text-[11px] text-slate-500 mt-0.5 max-w-[220px] truncate">
                            {item.lastMovementNote}
                            {item.updatedByName ? ` · ${item.updatedByName}` : ''}
                          </div>
                        )}
                      </td>

                      {canManage && (
                        <td className="py-3 px-4 whitespace-nowrap">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <button
                              type="button"
                              disabled={isBusy || item.quantity <= 0}
                              onClick={() => void handleQuickDelta(item, -1)}
                              title="صرف 1"
                              aria-label={`صرف وحدة واحدة من ${item.name}`}
                              className="p-1.5 text-rose-700 bg-rose-50 hover:bg-rose-100 disabled:opacity-40 rounded-md transition-colors cursor-pointer"
                            >
                              <Minus className="w-3.5 h-3.5" aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleQuickDelta(item, 1)}
                              title="وارد +1"
                              aria-label={`إضافة وحدة واحدة إلى ${item.name}`}
                              className="p-1.5 text-teal-800 bg-teal-50 hover:bg-teal-100 disabled:opacity-40 rounded-md transition-colors cursor-pointer"
                            >
                              <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => openMovementModal(item)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-md transition-colors cursor-pointer"
                            >
                              <ArrowDownUp className="w-3 h-3" aria-hidden="true" />
                              <span>حركة</span>
                            </button>
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => openEditModal(item)}
                              aria-label={`تعديل ${item.name}`}
                              className="p-1.5 text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors cursor-pointer"
                            >
                              <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                            </button>
                            {confirmDeleteId === item.id ? (
                              <div className="inline-flex items-center gap-1">
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => void handleDelete(item)}
                                  className="px-2 py-1 text-[11px] font-semibold text-white bg-rose-700 hover:bg-rose-800 rounded cursor-pointer"
                                >
                                  تأكيد
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteId(null)}
                                  className="px-1.5 py-1 text-[11px] text-slate-600 cursor-pointer"
                                >
                                  تراجع
                                </button>
                              </div>
                            ) : (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => setConfirmDeleteId(item.id)}
                                aria-label={`حذف ${item.name}`}
                                className="p-1.5 text-rose-700 bg-rose-50 hover:bg-rose-100 rounded-md transition-colors cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                              </button>
                            )}
                          </div>
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Add / Edit Item Modal */}
      {modalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="inv-modal-title"
          className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4 overflow-y-auto"
        >
          <form
            onSubmit={handleSaveItem}
            className="bg-white border border-slate-200 rounded-xl max-w-lg w-full p-6 space-y-4 my-6"
          >
            <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-200">
              <div>
                <h3 id="inv-modal-title" className="font-display text-base font-bold text-slate-900">
                  {editingItem ? `تعديل الصنف: ${editingItem.name}` : 'إضافة صنف للمخزون الطبي'}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  سجل بيانات الصنف والحد الأدنى للتنبيه وتاريخ الصلاحية إن وجد
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="إغلاق"
                className="p-1 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {formError && (
              <div
                role="alert"
                className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800"
              >
                {formError}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div className="sm:col-span-2 space-y-1">
                <label htmlFor="inv-name" className="block text-xs font-semibold text-slate-700">
                  اسم الصنف / المستلزم <span className="text-rose-600">*</span>
                </label>
                <input
                  id="inv-name"
                  type="text"
                  required
                  maxLength={120}
                  value={nameInput}
                  onChange={(e) => setNameInput(e.target.value)}
                  placeholder="مثال: جوانتي طبي لاتكس، سرنجات 5 سم، مطهر بيتادين..."
                  className="w-full bg-white border border-slate-300 rounded-lg px-3.5 py-2 text-sm text-slate-900 focus:outline-none focus:border-teal-700"
                />
              </div>

              <div className="space-y-1">
                <label htmlFor="inv-cat" className="block text-xs font-semibold text-slate-700">
                  التصنيف
                </label>
                <select
                  id="inv-cat"
                  value={categoryInput}
                  onChange={(e) => setCategoryInput(e.target.value as InventoryCategory)}
                  className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-sm text-slate-900"
                >
                  {(Object.keys(CATEGORY_LABELS) as InventoryCategory[]).map((cat) => (
                    <option key={cat} value={cat}>
                      {CATEGORY_LABELS[cat]}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <label htmlFor="inv-unit" className="block text-xs font-semibold text-slate-700">
                  وحدة القياس <span className="text-rose-600">*</span>
                </label>
                <input
                  id="inv-unit"
                  type="text"
                  required
                  maxLength={30}
                  value={unitInput}
                  onChange={(e) => setUnitInput(e.target.value)}
                  placeholder="علبة / قطعة / زجاجة"
                  className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-sm text-slate-900"
                />
                <div className="flex flex-wrap gap-1 pt-0.5">
                  {UNIT_PRESETS.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setUnitInput(preset)}
                      className={`px-2 py-0.5 text-[11px] rounded border cursor-pointer ${
                        unitInput === preset
                          ? 'bg-teal-50 border-teal-600 text-teal-900 font-semibold'
                          : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100'
                      }`}
                    >
                      {preset}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1">
                <label htmlFor="inv-qty" className="block text-xs font-semibold text-slate-700">
                  الكمية الحالية
                </label>
                <input
                  id="inv-qty"
                  type="number"
                  min={0}
                  step="0.5"
                  required
                  value={quantityInput}
                  onChange={(e) => setQuantityInput(e.target.value)}
                  className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-sm font-mono text-slate-900"
                />
              </div>

              <div className="space-y-1">
                <label htmlFor="inv-min" className="block text-xs font-semibold text-slate-700">
                  الحد الأدنى للتنبيه بالنواقص
                </label>
                <input
                  id="inv-min"
                  type="number"
                  min={0}
                  step="0.5"
                  required
                  value={minStockInput}
                  onChange={(e) => setMinStockInput(e.target.value)}
                  className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-sm font-mono text-slate-900"
                />
              </div>

              <div className="space-y-1">
                <label htmlFor="inv-cost" className="block text-xs font-semibold text-slate-700">
                  سعر الوحدة التقديري (ج.م)
                </label>
                <input
                  id="inv-cost"
                  type="number"
                  min={0}
                  step="0.5"
                  value={unitCostInput}
                  onChange={(e) => setUnitCostInput(e.target.value)}
                  className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-sm font-mono text-slate-900"
                />
              </div>

              <div className="space-y-1">
                <label htmlFor="inv-expiry" className="block text-xs font-semibold text-slate-700">
                  تاريخ انتهاء الصلاحية (اختياري)
                </label>
                <input
                  id="inv-expiry"
                  type="date"
                  value={expiryInput}
                  onChange={(e) => setExpiryInput(e.target.value)}
                  className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-sm font-mono text-slate-900"
                />
              </div>

              <div className="sm:col-span-2 space-y-1">
                <label htmlFor="inv-supplier" className="block text-xs font-semibold text-slate-700">
                  اسم المورد / الشركة (اختياري)
                </label>
                <input
                  id="inv-supplier"
                  type="text"
                  maxLength={120}
                  value={supplierInput}
                  onChange={(e) => setSupplierInput(e.target.value)}
                  placeholder="اسم المورد أو مخزن الأدوية"
                  className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-sm text-slate-900"
                />
              </div>

              <div className="sm:col-span-2 space-y-1">
                <label htmlFor="inv-notes" className="block text-xs font-semibold text-slate-700">
                  ملاحظات (اختياري)
                </label>
                <input
                  id="inv-notes"
                  type="text"
                  maxLength={300}
                  value={notesInput}
                  onChange={(e) => setNotesInput(e.target.value)}
                  placeholder="ملاحظات التخزين أو العيادة المخصصة للصنف..."
                  className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-sm text-slate-900"
                />
              </div>
            </div>

            <div className="pt-2 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="px-4 py-2 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="submit"
                disabled={savingItem}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:bg-slate-300 rounded-lg transition-colors cursor-pointer"
              >
                <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                <span>{savingItem ? 'جاري الحفظ...' : editingItem ? 'حفظ التعديل' : 'إضافة الصنف'}</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Stock Movement Modal */}
      {adjustItem && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="inv-move-title"
          className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4"
        >
          <form
            onSubmit={handleSubmitMovement}
            className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6 space-y-4"
          >
            <div className="flex items-start justify-between gap-3 pb-3 border-b border-slate-200">
              <div>
                <h3 id="inv-move-title" className="font-display text-base font-bold text-slate-900">
                  تسجيل حركة وارد / منصرف
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {adjustItem.name} · الرصيد الحالي: {adjustItem.quantity} {adjustItem.unit}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAdjustItem(null)}
                aria-label="إغلاق"
                className="p-1 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {movementError && (
              <div
                role="alert"
                className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800"
              >
                {movementError}
              </div>
            )}

            <div className="grid grid-cols-2 gap-2 p-1 bg-slate-100 rounded-lg">
              <button
                type="button"
                onClick={() => setMovementType('in')}
                className={`py-2 text-xs font-bold rounded-md transition-colors cursor-pointer ${
                  movementType === 'in'
                    ? 'bg-teal-700 text-white shadow-xs'
                    : 'text-slate-700 hover:text-slate-900'
                }`}
              >
                وارد للمخزن (+)
              </button>
              <button
                type="button"
                onClick={() => setMovementType('out')}
                className={`py-2 text-xs font-bold rounded-md transition-colors cursor-pointer ${
                  movementType === 'out'
                    ? 'bg-rose-700 text-white shadow-xs'
                    : 'text-slate-700 hover:text-slate-900'
                }`}
              >
                منصرف للعيادة (-)
              </button>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="inv-move-amt" className="block text-xs font-semibold text-slate-700">
                الكمية ({adjustItem.unit})
              </label>
              <input
                id="inv-move-amt"
                type="number"
                min={0.5}
                step="0.5"
                required
                value={movementAmount}
                onChange={(e) => setMovementAmount(e.target.value)}
                className="w-full bg-white border border-slate-300 rounded-lg px-3.5 py-2 text-sm font-mono text-slate-900 focus:outline-none focus:border-teal-700"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="inv-move-note" className="block text-xs font-semibold text-slate-700">
                بيان الحركة (اختياري)
              </label>
              <input
                id="inv-move-note"
                type="text"
                maxLength={200}
                value={movementNote}
                onChange={(e) => setMovementNote(e.target.value)}
                placeholder={
                  movementType === 'in'
                    ? 'مثال: توريد فاتورة شراء رقم...'
                    : 'مثال: صرف لعيادة الجراحة / قسم المعمل'
                }
                className="w-full bg-white border border-slate-300 rounded-lg px-3.5 py-2 text-sm text-slate-900 focus:outline-none focus:border-teal-700"
              />
            </div>

            <div className="pt-2 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setAdjustItem(null)}
                className="px-4 py-2 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="submit"
                disabled={savingMovement}
                className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs sm:text-sm font-semibold text-white rounded-lg transition-colors cursor-pointer disabled:bg-slate-300 ${
                  movementType === 'in'
                    ? 'bg-teal-700 hover:bg-teal-800'
                    : 'bg-rose-700 hover:bg-rose-800'
                }`}
              >
                <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                <span>{savingMovement ? 'جاري التنفيذ...' : 'تأكيد الحركة'}</span>
              </button>
            </div>
          </form>
        </div>
      )}
    </section>
  );
}
