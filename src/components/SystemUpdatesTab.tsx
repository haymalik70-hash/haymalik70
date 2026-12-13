import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  ClipboardList,
  Lock,
  Plus,
  RefreshCw,
  Rocket,
  ShieldCheck,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { APP_RELEASE_DATE } from '../data/releases.ts';
import type { AppUpdatesController } from '../hooks/useAppUpdates.ts';
import type {
  SystemRequirement,
  SystemRequirementCategory,
  SystemRequirementPriority,
  SystemRequirementStatus,
} from '../types.ts';
import { formatCairoDateTimeArabic } from '../utils/dates.ts';

interface SystemUpdatesTabProps {
  authToken?: string | null;
  settingsToken?: string | null;
  appUpdates?: AppUpdatesController;
  onBroadcastRefresh?: (message?: string) => Promise<void>;
  onSessionExpired?: () => void;
  onSettingsExpired?: () => void;
}

const CATEGORY_LABELS: Record<SystemRequirementCategory, string> = {
  clinical: 'إكلينيكي وعيادات',
  security: 'أمان وحماية بيانات',
  operations: 'تشغيل وإدارة',
  ui: 'واجهة وتجربة استخدام',
  performance: 'أداء ومزامنة',
};

const PRIORITY_LABELS: Record<SystemRequirementPriority, { label: string; className: string }> = {
  critical: { label: 'عاجل', className: 'text-rose-800 bg-rose-50 border-rose-200' },
  high: { label: 'مرتفع', className: 'text-amber-800 bg-amber-50 border-amber-200' },
  medium: { label: 'متوسط', className: 'text-teal-800 bg-teal-50 border-teal-200' },
  low: { label: 'منخفض', className: 'text-slate-700 bg-slate-100 border-slate-200' },
};

const STATUS_LABELS: Record<SystemRequirementStatus, { label: string; className: string }> = {
  proposed: { label: 'مقترح', className: 'text-slate-700 bg-slate-100 border-slate-200' },
  in_progress: { label: 'قيد التطوير', className: 'text-amber-800 bg-amber-50 border-amber-200' },
  released: { label: 'مكتمل ومفعل', className: 'text-teal-800 bg-teal-50 border-teal-200' },
};

const SECURITY_COMPLIANCE_ITEMS: { title: string; detail: string }[] = [
  {
    title: 'عزل السجلات الطبية والبيانات الشخصية',
    detail:
      'يتم حجب التاريخ المرضي والرقم القومي والعنوان وبيانات الغرف والملاحظات المالية عن أي استعلام عام أو مستخدم غير مصرح له.',
  },
  {
    title: 'تشفير كلمات السر وتوقيع الجلسات',
    detail:
      'حفظ كافة أرقام المرور بتجزئة scrypt مع salt عشوائي لكل حساب، والتحقق من الجلسات عبر توقيع HMAC-SHA256 وملفات HttpOnly.',
  },
  {
    title: 'حماية الواجهات ومنع التخزين المؤقت',
    detail:
      'تطبيق فحص مصدر الطلبات (CSRF) وتحديد معدل المحاولات والاستعلامات (Rate Limiting) مع ترويسات no-store للسجلات الطبية.',
  },
  {
    title: 'قواعد أمان قاعدة البيانات السحابية',
    detail:
      'فرض تحقق صارم على الحقول والصلاحيات وحدود الاستعلام في Firestore Security Rules ورفض أي حقول غير مصرح بها.',
  },
];

export function SystemUpdatesTab({
  authToken,
  settingsToken,
  appUpdates,
  onBroadcastRefresh,
  onSessionExpired,
  onSettingsExpired,
}: SystemUpdatesTabProps) {
  const [requirements, setRequirements] = useState<SystemRequirement[]>([]);
  const [loadingReqs, setLoadingReqs] = useState(true);
  const [reqError, setReqError] = useState('');
  const [reqNotice, setReqNotice] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | SystemRequirementStatus>('all');

  const [newTitle, setNewTitle] = useState('');
  const [newDetails, setNewDetails] = useState('');
  const [newCategory, setNewCategory] = useState<SystemRequirementCategory>('clinical');
  const [newPriority, setNewPriority] = useState<SystemRequirementPriority>('medium');
  const [newTargetVersion, setNewTargetVersion] = useState('');
  const [creatingReq, setCreatingReq] = useState(false);

  const [busyReqId, setBusyReqId] = useState<string | null>(null);
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [noteDraft, setNoteDraft] = useState('');

  const [broadcasting, setBroadcasting] = useState(false);
  const [broadcastFeedback, setBroadcastFeedback] = useState('');

  const buildHeaders = useCallback(
    (withJson = false) => ({
      ...(withJson ? { 'Content-Type': 'application/json' } : {}),
      'X-Requested-With': 'XMLHttpRequest',
      ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
      ...(settingsToken ? { 'X-Settings-Token': settingsToken } : {}),
    }),
    [authToken, settingsToken]
  );

  const handleAuthError = useCallback(
    (status: number, code?: string): boolean => {
      if (status === 401) {
        onSessionExpired?.();
        return true;
      }
      if (status === 403 && code === 'SETTINGS_AUTH_REQUIRED') {
        onSettingsExpired?.();
        return true;
      }
      return false;
    },
    [onSessionExpired, onSettingsExpired]
  );

  const loadRequirements = useCallback(async () => {
    setLoadingReqs(true);
    setReqError('');
    try {
      const res = await fetch('/api/system/requirements', {
        cache: 'no-store',
        credentials: 'same-origin',
        headers: buildHeaders(false),
      });
      const data = (await res.json()) as {
        requirements?: SystemRequirement[];
        error?: string;
        code?: string;
      };
      if (!res.ok) {
        if (handleAuthError(res.status, data.code)) return;
        throw new Error(data.error || 'تعذر تحميل سجل التطوير والمتطلبات.');
      }
      setRequirements(data.requirements ?? []);
    } catch (err) {
      setReqError(err instanceof Error ? err.message : 'تعذر تحميل سجل التطوير والمتطلبات.');
    } finally {
      setLoadingReqs(false);
    }
  }, [buildHeaders, handleAuthError]);

  useEffect(() => {
    void loadRequirements();
  }, [loadRequirements]);

  async function handleCheckNow() {
    setBroadcastFeedback('');
    if (!appUpdates) return;
    await appUpdates.checkForUpdates({ alsoRefreshConfig: true });
  }

  async function handleBroadcastSync() {
    if (!onBroadcastRefresh || broadcasting) return;
    setBroadcasting(true);
    setBroadcastFeedback('');
    try {
      await onBroadcastRefresh();
      setBroadcastFeedback('تم إرسال إشعار التحديث والمزامنة لجميع أجهزة المؤسسة المتصلة الآن.');
    } catch (err) {
      setBroadcastFeedback(
        err instanceof Error ? err.message : 'تعذر إرسال إشعار المزامنة للأجهزة.'
      );
    } finally {
      setBroadcasting(false);
    }
  }

  async function handleCreateRequirement(e: React.FormEvent) {
    e.preventDefault();
    setReqError('');
    setReqNotice('');

    const cleanTitle = newTitle.trim();
    if (cleanTitle.length < 3) {
      setReqError('يرجى كتابة عنوان واضح للمتطلب التطويري (3 أحرف على الأقل).');
      return;
    }

    setCreatingReq(true);
    try {
      const res = await fetch('/api/system/requirements', {
        method: 'POST',
        credentials: 'same-origin',
        headers: buildHeaders(true),
        body: JSON.stringify({
          title: cleanTitle,
          details: newDetails.trim() || undefined,
          category: newCategory,
          priority: newPriority,
          targetVersion: newTargetVersion.trim() || undefined,
        }),
      });
      const data = (await res.json()) as {
        requirement?: SystemRequirement;
        error?: string;
        code?: string;
      };
      if (!res.ok || !data.requirement) {
        if (handleAuthError(res.status, data.code)) return;
        throw new Error(data.error || 'تعذر تسجيل المتطلب التطويري.');
      }
      setRequirements((prev) => [data.requirement!, ...prev]);
      setNewTitle('');
      setNewDetails('');
      setNewTargetVersion('');
      setReqNotice('تم تسجيل متطلب المؤسسة وحفظه في سجل التطوير السحابي.');
    } catch (err) {
      setReqError(err instanceof Error ? err.message : 'تعذر تسجيل المتطلب التطويري.');
    } finally {
      setCreatingReq(false);
    }
  }

  async function handleStatusChange(req: SystemRequirement, nextStatus: SystemRequirementStatus) {
    if (req.status === nextStatus) return;
    setBusyReqId(req.id);
    setReqError('');
    setReqNotice('');
    try {
      const res = await fetch(`/api/system/requirements/${encodeURIComponent(req.id)}`, {
        method: 'PATCH',
        credentials: 'same-origin',
        headers: buildHeaders(true),
        body: JSON.stringify({ status: nextStatus }),
      });
      const data = (await res.json()) as {
        requirement?: SystemRequirement;
        error?: string;
        code?: string;
      };
      if (!res.ok || !data.requirement) {
        if (handleAuthError(res.status, data.code)) return;
        throw new Error(data.error || 'تعذر تحديث حالة المتطلب.');
      }
      setRequirements((prev) =>
        prev.map((item) => (item.id === data.requirement!.id ? data.requirement! : item))
      );
    } catch (err) {
      setReqError(err instanceof Error ? err.message : 'تعذر تحديث حالة المتطلب.');
    } finally {
      setBusyReqId(null);
    }
  }

  async function handleSaveNote(req: SystemRequirement) {
    setBusyReqId(req.id);
    setReqError('');
    try {
      const res = await fetch(`/api/system/requirements/${encodeURIComponent(req.id)}`, {
        method: 'PATCH',
        credentials: 'same-origin',
        headers: buildHeaders(true),
        body: JSON.stringify({ notes: noteDraft.trim() }),
      });
      const data = (await res.json()) as {
        requirement?: SystemRequirement;
        error?: string;
        code?: string;
      };
      if (!res.ok || !data.requirement) {
        if (handleAuthError(res.status, data.code)) return;
        throw new Error(data.error || 'تعذر حفظ الملاحظات.');
      }
      setRequirements((prev) =>
        prev.map((item) => (item.id === data.requirement!.id ? data.requirement! : item))
      );
      setEditingNoteId(null);
      setNoteDraft('');
    } catch (err) {
      setReqError(err instanceof Error ? err.message : 'تعذر حفظ الملاحظات.');
    } finally {
      setBusyReqId(null);
    }
  }

  async function handleDeleteRequirement(reqId: string) {
    setBusyReqId(reqId);
    setReqError('');
    try {
      const res = await fetch(`/api/system/requirements/${encodeURIComponent(reqId)}`, {
        method: 'DELETE',
        credentials: 'same-origin',
        headers: buildHeaders(false),
      });
      const data = (await res.json()) as { ok?: boolean; error?: string; code?: string };
      if (!res.ok) {
        if (handleAuthError(res.status, data.code)) return;
        throw new Error(data.error || 'تعذر حذف المتطلب.');
      }
      setRequirements((prev) => prev.filter((item) => item.id !== reqId));
    } catch (err) {
      setReqError(err instanceof Error ? err.message : 'تعذر حذف المتطلب.');
    } finally {
      setBusyReqId(null);
    }
  }

  const filteredRequirements = useMemo(() => {
    if (statusFilter === 'all') return requirements;
    return requirements.filter((item) => item.status === statusFilter);
  }, [requirements, statusFilter]);

  const counts = useMemo(
    () => ({
      all: requirements.length,
      proposed: requirements.filter((r) => r.status === 'proposed').length,
      in_progress: requirements.filter((r) => r.status === 'in_progress').length,
      released: requirements.filter((r) => r.status === 'released').length,
    }),
    [requirements]
  );

  const releases = appUpdates?.releases ?? [];

  return (
    <div className="space-y-6">
      {/* 1. Live System Version & Updates Card */}
      <div className="p-5 bg-slate-50 border border-slate-200 rounded-xl space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="p-2.5 rounded-xl bg-teal-700 text-white shrink-0">
              <Rocket className="w-5 h-5" aria-hidden="true" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-base font-bold text-slate-900">
                  إدارة التحديثات الدورية للبرنامج
                </h3>
                <span className="px-2.5 py-0.5 text-xs font-mono font-bold text-teal-900 bg-teal-50 border border-teal-200 rounded-md tabular-nums">
                  v{appUpdates?.currentVersion ?? '2.4.0'}
                </span>
              </div>
              <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                تاريخ الإصدار الحالي: <span className="font-mono">{APP_RELEASE_DATE}</span>
                {appUpdates?.lastCheckedAt
                  ? ` · آخر فحص: ${formatCairoDateTimeArabic(appUpdates.lastCheckedAt)?.fullLabel ?? 'الآن'}`
                  : ''}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => void handleCheckNow()}
              disabled={appUpdates?.checkingUpdates}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-800 bg-white hover:bg-slate-100 border border-slate-300 rounded-lg transition-colors cursor-pointer disabled:opacity-60"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${appUpdates?.checkingUpdates ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              <span>
                {appUpdates?.checkingUpdates ? 'جاري الفحص...' : 'فحص التحديثات الآن'}
              </span>
            </button>

            {onBroadcastRefresh && (
              <button
                type="button"
                onClick={() => void handleBroadcastSync()}
                disabled={broadcasting}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors cursor-pointer disabled:bg-slate-300"
              >
                <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                <span>
                  {broadcasting ? 'جاري الإرسال...' : 'مزامنة التحديثات مع جميع الأجهزة'}
                </span>
              </button>
            )}
          </div>
        </div>

        {appUpdates?.updateAvailable ? (
          <div className="p-3.5 rounded-lg bg-amber-50 border border-amber-200 flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs text-amber-950">
              <strong className="font-bold">يتوفر إصدار أو تحديث جديد جاهز للتطبيق</strong>
              <p className="text-amber-800 mt-0.5">
                اضغط على زر تطبيق التحديث لإعادة تحميل الواجهة بأحدث التعديلات فوراً.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void appUpdates.applyUpdateNow()}
              className="px-4 py-2 text-xs font-bold text-white bg-amber-700 hover:bg-amber-800 rounded-lg cursor-pointer"
            >
              تطبيق التحديث الآن
            </button>
          </div>
        ) : (
          appUpdates?.updateCheckStatus === 'up_to_date' && (
            <div className="p-3 rounded-lg bg-teal-50 border border-teal-200 flex items-center gap-2 text-xs text-teal-900">
              <CheckCircle2 className="w-4 h-4 text-teal-700 shrink-0" aria-hidden="true" />
              <span>النظام يعمل حالياً على أحدث إصدار معتمد وكافة الأجهزة متزامنة.</span>
            </div>
          )
        )}

        {broadcastFeedback && (
          <div className="p-3 rounded-lg bg-white border border-teal-200 text-xs text-teal-900">
            {broadcastFeedback}
          </div>
        )}
      </div>

      {/* 2. Institutional Security & Medical Records Protection Compliance */}
      <div className="p-5 bg-white border border-slate-200 rounded-xl space-y-4">
        <div className="flex items-start gap-2.5">
          <div className="p-2 rounded-lg bg-teal-50 text-teal-700 shrink-0">
            <ShieldCheck className="w-5 h-5" aria-hidden="true" />
          </div>
          <div>
            <h3 className="text-sm sm:text-base font-bold text-slate-900">
              معايير الأمان وحماية السجلات الطبية والبيانات الشخصية
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              الضوابط الأمنية المفعّلة لحماية بيانات المرضى والسجلات الطبية وسرية حسابات المؤسسة
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {SECURITY_COMPLIANCE_ITEMS.map((item) => (
            <div
              key={item.title}
              className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 space-y-1.5"
            >
              <div className="flex items-center gap-2">
                <Lock className="w-3.5 h-3.5 text-teal-700 shrink-0" aria-hidden="true" />
                <h4 className="text-xs sm:text-sm font-bold text-slate-900">{item.title}</h4>
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">{item.detail}</p>
            </div>
          ))}
        </div>
      </div>

      {/* 3. Medical Institution Development Requirements Tracker */}
      <div className="p-5 bg-white border border-slate-200 rounded-xl space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-start gap-2.5">
            <div className="p-2 rounded-lg bg-slate-100 text-slate-800 shrink-0">
              <ClipboardList className="w-5 h-5" aria-hidden="true" />
            </div>
            <div>
              <h3 className="text-sm sm:text-base font-bold text-slate-900">
                سجل متطلبات وتطويرات المؤسسة الطبية
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                توثيق التعديلات المطلوبة ومتابعة تنفيذها لمواكبة احتياجات العيادات المتغيرة
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            {(
              [
                { id: 'all', label: `الكل (${counts.all})` },
                { id: 'proposed', label: `مقترح (${counts.proposed})` },
                { id: 'in_progress', label: `قيد التطوير (${counts.in_progress})` },
                { id: 'released', label: `مكتمل (${counts.released})` },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setStatusFilter(f.id)}
                className={`px-2.5 py-1 rounded-md border transition-colors cursor-pointer tabular-nums ${
                  statusFilter === f.id
                    ? 'bg-teal-700 text-white border-teal-700 font-semibold'
                    : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        {/* Add Requirement Form */}
        <form
          onSubmit={handleCreateRequirement}
          className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-3"
        >
          <div className="text-xs font-bold text-slate-800">تسجيل متطلب أو تطوير جديد للمؤسسة</div>
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
            <div className="sm:col-span-6">
              <input
                type="text"
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                placeholder="عنوان التطوير المطلوب (مثال: إضافة تقرير شهري لعيادة الباطنة)"
                maxLength={160}
                className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-xs sm:text-sm focus:outline-none focus:border-teal-700"
              />
            </div>
            <div className="sm:col-span-3">
              <select
                value={newCategory}
                onChange={(e) => setNewCategory(e.target.value as SystemRequirementCategory)}
                aria-label="تصنيف المتطلب"
                className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-xs sm:text-sm focus:outline-none focus:border-teal-700"
              >
                {Object.entries(CATEGORY_LABELS).map(([k, label]) => (
                  <option key={k} value={k}>
                    {label}
                  </option>
                ))}
              </select>
            </div>
            <div className="sm:col-span-3">
              <select
                value={newPriority}
                onChange={(e) => setNewPriority(e.target.value as SystemRequirementPriority)}
                aria-label="أولوية التنفيذ"
                className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-xs sm:text-sm focus:outline-none focus:border-teal-700"
              >
                <option value="low">أولوية منخفضة</option>
                <option value="medium">أولوية متوسطة</option>
                <option value="high">أولوية مرتفعة</option>
                <option value="critical">عاجل ومطلوب فوراً</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
            <div className="sm:col-span-9">
              <textarea
                rows={2}
                value={newDetails}
                onChange={(e) => setNewDetails(e.target.value)}
                placeholder="وصف المتطلب والهدف الطبي أو الإداري منه (اختياري)..."
                maxLength={1500}
                className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-xs sm:text-sm focus:outline-none focus:border-teal-700"
              />
            </div>
            <div className="sm:col-span-3 flex flex-col justify-between gap-2">
              <input
                type="text"
                dir="ltr"
                value={newTargetVersion}
                onChange={(e) => setNewTargetVersion(e.target.value)}
                placeholder="الإصدار المستهدف (2.5.0)"
                maxLength={40}
                className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-xs font-mono focus:outline-none focus:border-teal-700"
              />
              <button
                type="submit"
                disabled={creatingReq}
                className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:bg-slate-300 rounded-lg cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{creatingReq ? 'جاري الحفظ...' : 'إضافة للمتابعة'}</span>
              </button>
            </div>
          </div>
        </form>

        {reqError && (
          <div role="alert" className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800">
            {reqError}
          </div>
        )}
        {reqNotice && (
          <div className="p-3 rounded-lg bg-teal-50 border border-teal-200 text-xs text-teal-900">
            {reqNotice}
          </div>
        )}

        {loadingReqs ? (
          <div className="py-8 text-center text-xs text-slate-500">
            جاري تحميل سجل المتطلبات والتطويرات...
          </div>
        ) : filteredRequirements.length === 0 ? (
          <div className="p-6 bg-slate-50 border border-slate-200 rounded-xl text-center text-xs text-slate-500">
            لا توجد متطلبات مسجلة في هذا التصنيف حالياً. يمكنك إضافة أي متطلبات أو تطويرات جديدة أعلاه.
          </div>
        ) : (
          <div className="space-y-3">
            {filteredRequirements.map((req) => {
              const priorityMeta = PRIORITY_LABELS[req.priority];
              const statusMeta = STATUS_LABELS[req.status];
              const isBusy = busyReqId === req.id;
              const isEditingNote = editingNoteId === req.id;

              return (
                <div
                  key={req.id}
                  className="p-4 border border-slate-200 rounded-xl bg-white space-y-2.5"
                >
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h4 className="text-sm font-bold text-slate-900">{req.title}</h4>
                        <span
                          className={`px-2 py-0.5 text-[11px] font-semibold border rounded ${priorityMeta.className}`}
                        >
                          {priorityMeta.label}
                        </span>
                        <span className="px-2 py-0.5 text-[11px] font-medium text-slate-700 bg-slate-100 border border-slate-200 rounded">
                          {CATEGORY_LABELS[req.category]}
                        </span>
                        {req.targetVersion && (
                          <span className="px-2 py-0.5 text-[11px] font-mono text-teal-900 bg-teal-50 border border-teal-200 rounded">
                            {req.targetVersion}
                          </span>
                        )}
                      </div>
                      {req.details && (
                        <p className="text-xs text-slate-600 leading-relaxed">{req.details}</p>
                      )}
                      <p className="text-[11px] text-slate-400">
                        {req.requestedByName ? `مسجل بواسطة: ${req.requestedByName} · ` : ''}
                        آخر تحديث:{' '}
                        {formatCairoDateTimeArabic(req.updatedAt)?.fullLabel ?? req.updatedAt}
                      </p>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <select
                        value={req.status}
                        disabled={isBusy}
                        onChange={(e) =>
                          void handleStatusChange(req, e.target.value as SystemRequirementStatus)
                        }
                        aria-label={`حالة المتطلب ${req.title}`}
                        className={`px-2.5 py-1.5 text-xs font-semibold border rounded-lg cursor-pointer focus:outline-none ${statusMeta.className}`}
                      >
                        <option value="proposed">مقترح</option>
                        <option value="in_progress">قيد التطوير</option>
                        <option value="released">مكتمل ومفعل</option>
                      </select>

                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleDeleteRequirement(req.id)}
                        aria-label={`حذف ${req.title}`}
                        className="p-1.5 text-slate-400 hover:text-rose-700 hover:bg-rose-50 rounded-lg cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  {isEditingNote ? (
                    <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 pt-2 border-t border-slate-100">
                      <input
                        type="text"
                        value={noteDraft}
                        onChange={(e) => setNoteDraft(e.target.value)}
                        placeholder="أضف ملاحظات التنفيذ أو التوافق الطبي..."
                        maxLength={800}
                        className="flex-1 bg-slate-50 border border-slate-300 rounded-lg px-3 py-1.5 text-xs focus:outline-none focus:border-teal-700"
                      />
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleSaveNote(req)}
                          className="px-3 py-1.5 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg cursor-pointer"
                        >
                          حفظ الملاحظة
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingNoteId(null);
                            setNoteDraft('');
                          }}
                          className="px-2.5 py-1.5 text-xs text-slate-600 hover:text-slate-900 cursor-pointer"
                        >
                          إلغاء
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-slate-100 text-xs">
                      <span className="text-slate-600">
                        {req.notes ? `ملاحظات التنفيذ: ${req.notes}` : 'لا توجد ملاحظات تنفيذ بعد'}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingNoteId(req.id);
                          setNoteDraft(req.notes ?? '');
                        }}
                        className="text-teal-700 hover:text-teal-900 font-medium cursor-pointer shrink-0"
                      >
                        {req.notes ? 'تعديل الملاحظة' : 'إضافة ملاحظة'}
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* 4. System Releases Changelog */}
      <div className="p-5 bg-white border border-slate-200 rounded-xl space-y-4">
        <div>
          <h3 className="text-sm sm:text-base font-bold text-slate-900">
            سجل الإصدارات والتحديثات الدورية للبرنامج
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            توثيق مستمر للتحديثات الأمنية والوظيفية المضافة للمؤسسة الطبية
          </p>
        </div>

        <div className="space-y-3">
          {releases.map((rel, idx) => (
            <div
              key={rel.version}
              className={`p-4 rounded-xl border ${
                idx === 0 ? 'bg-teal-50/40 border-teal-200' : 'bg-slate-50 border-slate-200'
              } space-y-2`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="px-2 py-0.5 text-xs font-mono font-bold text-teal-900 bg-white border border-teal-200 rounded">
                    v{rel.version}
                  </span>
                  <h4 className="text-sm font-bold text-slate-900">{rel.title}</h4>
                </div>
                <span className="text-xs font-mono text-slate-500">{rel.date}</span>
              </div>
              <ul className="space-y-1 text-xs text-slate-700 list-disc list-inside pr-1">
                {rel.highlights.map((hl) => (
                  <li key={hl}>{hl}</li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
