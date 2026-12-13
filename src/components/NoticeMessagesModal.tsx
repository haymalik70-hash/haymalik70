import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Check,
  Clock,
  Eye,
  EyeOff,
  Megaphone,
  RotateCcw,
  Save,
  Send,
  Trash2,
  X,
} from 'lucide-react';
import { DEFAULT_BOOKING_NOTICES } from '../data/clinics.ts';
import type { BookingNotice, BookingNoticeIcon, BookingNoticeTone } from '../types.ts';

interface NoticeMessagesModalProps {
  notices: BookingNotice[];
  onSaveNotices: (nextNotices: BookingNotice[]) => Promise<void>;
  onClose: () => void;
}

const TONE_OPTIONS: { id: BookingNoticeTone; label: string; previewClass: string }[] = [
  {
    id: 'teal',
    label: 'تنويه عادي (أخضر)',
    previewClass: 'bg-teal-50 border-teal-200 text-teal-900',
  },
  {
    id: 'rose',
    label: 'تنويه هام (أحمر)',
    previewClass: 'bg-rose-50 border-rose-200 text-rose-900',
  },
  {
    id: 'amber',
    label: 'تحذير / تنبيه (أصفر)',
    previewClass: 'bg-amber-50 border-amber-300 text-amber-950',
  },
];

const ICON_OPTIONS: { id: BookingNoticeIcon; label: string }[] = [
  { id: 'megaphone', label: 'مكبر صوت' },
  { id: 'clock', label: 'ساعة / ميعاد' },
  { id: 'alert', label: 'مثلث تحذير' },
];

function NoticeIconPreview({
  icon,
  tone,
}: {
  icon?: BookingNoticeIcon;
  tone: BookingNoticeTone;
}) {
  const colorClass =
    tone === 'rose' ? 'text-rose-700' : tone === 'amber' ? 'text-amber-700' : 'text-teal-700';
  const resolvedIcon = icon ?? (tone === 'amber' ? 'alert' : 'clock');
  if (resolvedIcon === 'alert') {
    return <AlertTriangle className={`w-4 h-4 shrink-0 ${colorClass}`} aria-hidden="true" />;
  }
  if (resolvedIcon === 'megaphone') {
    return <Megaphone className={`w-4 h-4 shrink-0 ${colorClass}`} aria-hidden="true" />;
  }
  return <Clock className={`w-4 h-4 shrink-0 ${colorClass}`} aria-hidden="true" />;
}

export function NoticeMessagesModal({
  notices,
  onSaveNotices,
  onClose,
}: NoticeMessagesModalProps) {
  const [draftNotices, setDraftNotices] = useState<BookingNotice[]>(() =>
    notices.map((n) => ({ ...n }))
  );

  const [newText, setNewText] = useState('');
  const [newTone, setNewTone] = useState<BookingNoticeTone>('teal');
  const [newIcon, setNewIcon] = useState<BookingNoticeIcon>('megaphone');
  const [placeAtTop, setPlaceAtTop] = useState(true);

  const [savingId, setSavingId] = useState<string | null>(null);
  const [savedId, setSavedId] = useState<string | null>(null);
  const [sendingNew, setSendingNew] = useState(false);
  const [savingAll, setSavingAll] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  useEffect(() => {
    setDraftNotices(notices.map((n) => ({ ...n })));
  }, [notices]);

  function updateItem(id: string, patch: Partial<BookingNotice>) {
    setDraftNotices((prev) => prev.map((item) => (item.id === id ? { ...item, ...patch } : item)));
  }

  function showBriefSuccess(msg: string, itemId?: string) {
    setErrorMsg('');
    setSuccessMsg(msg);
    if (itemId) {
      setSavedId(itemId);
      window.setTimeout(() => {
        setSavedId((prev) => (prev === itemId ? null : prev));
      }, 2200);
    }
    window.setTimeout(() => {
      setSuccessMsg((prev) => (prev === msg ? '' : prev));
    }, 3000);
  }

  async function persistList(nextList: BookingNotice[], msg: string, itemId?: string) {
    for (const item of nextList) {
      if (item.text.trim().length < 2) {
        setErrorMsg('يرجى التأكد من كتابة نص كل تنويه (حرفان على الأقل) قبل الحفظ.');
        return;
      }
    }
    try {
      setErrorMsg('');
      await onSaveNotices(nextList);
      showBriefSuccess(msg, itemId);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر حفظ رسائل التنويه.');
    }
  }

  async function handleSaveSingleNotice(id: string) {
    setSavingId(id);
    try {
      await persistList(draftNotices, 'تم حفظ التنويه ونشره على صفحة الحجز.', id);
    } finally {
      setSavingId(null);
    }
  }

  async function handleSendNewNotice(e: React.FormEvent) {
    e.preventDefault();
    const clean = newText.trim();
    if (clean.length < 2) {
      setErrorMsg('يرجى كتابة نص الرسالة قبل إرسالها إلى صفحة الحجز.');
      return;
    }
    if (draftNotices.length >= 15) {
      setErrorMsg('وصلت للحد الأقصى (15 رسالة تنويه). يرجى حذف رسالة قديمة أولاً.');
      return;
    }

    const created: BookingNotice = {
      id: `notice-${Date.now().toString(36)}`,
      text: clean,
      tone: newTone,
      icon: newIcon,
      enabled: true,
    };

    const nextList = placeAtTop ? [created, ...draftNotices] : [...draftNotices, created];
    setSendingNew(true);
    try {
      await persistList(nextList, 'تم إرسال الرسالة ونشرها مباشرة على صفحة الحجز.');
      setDraftNotices(nextList);
      setNewText('');
    } finally {
      setSendingNew(false);
    }
  }

  async function handleDeleteNotice(id: string) {
    const nextList = draftNotices.filter((item) => item.id !== id);
    setSavingId(id);
    try {
      await persistList(nextList, 'تم حذف التنويه وتحديث صفحة الحجز.');
      setDraftNotices(nextList);
    } finally {
      setSavingId(null);
    }
  }

  async function handleMoveNotice(index: number, direction: -1 | 1) {
    const targetIdx = index + direction;
    if (targetIdx < 0 || targetIdx >= draftNotices.length) return;
    const nextList = [...draftNotices];
    const [moved] = nextList.splice(index, 1);
    nextList.splice(targetIdx, 0, moved);
    setDraftNotices(nextList);
    setSavingAll(true);
    try {
      await persistList(nextList, 'تم تحديث ترتيب رسائل التنويه.');
    } finally {
      setSavingAll(false);
    }
  }

  async function handleSaveAll() {
    setSavingAll(true);
    try {
      await persistList(draftNotices, 'تم حفظ جميع رسائل التنويه على صفحة الحجز.');
    } finally {
      setSavingAll(false);
    }
  }

  async function handleResetDefaultNotices() {
    const defaults = DEFAULT_BOOKING_NOTICES.map((n) => ({ ...n }));
    setSavingAll(true);
    try {
      await persistList(defaults, 'تمت استعادة التنويهات الافتراضية على صفحة الحجز.');
      setDraftNotices(defaults);
    } finally {
      setSavingAll(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="notices-modal-title"
    >
      <div className="bg-white border border-slate-200 rounded-xl w-full max-w-3xl max-h-[92vh] flex flex-col overflow-hidden shadow-xl">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-3 bg-white">
          <div className="flex items-center gap-2.5">
            <span className="w-9 h-9 rounded-lg bg-amber-50 border border-amber-200 text-amber-700 flex items-center justify-center shrink-0">
              <Megaphone className="w-4 h-4" aria-hidden="true" />
            </span>
            <div>
              <h2 id="notices-modal-title" className="font-display text-lg font-bold text-slate-900">
                رسائل تنويه صفحة الحجز
              </h2>
              <p className="text-xs text-slate-500">
                تعديل أو إخفاء البنود في أي وقت وإرسال رسالة فورية تظهر مباشرة أعلى صفحة الحجز.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق نافذة رسائل التنويه"
            className="p-2 text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-6 bg-slate-50">
          {errorMsg && (
            <div className="px-4 py-3 rounded-lg bg-rose-50 border border-rose-200 text-xs sm:text-sm font-medium text-rose-800">
              {errorMsg}
            </div>
          )}

          {successMsg && (
            <div className="px-4 py-3 rounded-lg bg-teal-50 border border-teal-200 text-xs sm:text-sm font-medium text-teal-900 flex items-center gap-2">
              <Check className="w-4 h-4 text-teal-700 shrink-0" aria-hidden="true" />
              <span>{successMsg}</span>
            </div>
          )}

          <form
            onSubmit={handleSendNewNotice}
            className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 space-y-4"
          >
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-display text-sm sm:text-base font-bold text-slate-900 flex items-center gap-2">
                <Send className="w-4 h-4 text-teal-700" aria-hidden="true" />
                <span>إرسال رسالة جديدة على صفحة الحجز</span>
              </h3>
              <span className="text-[11px] font-medium text-slate-500">تظهر فوراً للمرضى</span>
            </div>

            <div>
              <label htmlFor="new-notice-text" className="sr-only">
                نص رسالة التنويه الجديدة
              </label>
              <textarea
                id="new-notice-text"
                rows={2}
                maxLength={400}
                value={newText}
                onChange={(e) => setNewText(e.target.value)}
                placeholder="اكتب الرسالة التي تريد إرسالها لتظهر على صفحة الحجز (مثلاً: العيادة تعمل اليوم حتى الساعة 3 عصراً)..."
                className="w-full px-3.5 py-2.5 text-sm bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">لون الرسالة</label>
                <select
                  value={newTone}
                  onChange={(e) => setNewTone(e.target.value as BookingNoticeTone)}
                  className="w-full px-3 py-2 text-xs sm:text-sm bg-white border border-slate-200 rounded-lg text-slate-900"
                >
                  {TONE_OPTIONS.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">الأيقونة</label>
                <select
                  value={newIcon}
                  onChange={(e) => setNewIcon(e.target.value as BookingNoticeIcon)}
                  className="w-full px-3 py-2 text-xs sm:text-sm bg-white border border-slate-200 rounded-lg text-slate-900"
                >
                  {ICON_OPTIONS.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 py-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={placeAtTop}
                  onChange={(e) => setPlaceAtTop(e.target.checked)}
                  className="rounded border-slate-300 text-teal-700 focus:ring-teal-700"
                />
                <span>إظهارها في أول البنود</span>
              </label>
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={sendingNew || savingAll}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs sm:text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
              >
                <Send className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{sendingNew ? 'جاري الإرسال...' : 'إرسال على صفحة الحجز'}</span>
              </button>
            </div>
          </form>

          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-display text-sm sm:text-base font-bold text-slate-900">
                بنود رسائل التنويه الحالية ({draftNotices.length})
              </h3>
              <button
                type="button"
                onClick={() => void handleResetDefaultNotices()}
                disabled={savingAll}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:text-slate-900 bg-white border border-slate-200 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                <span>استعادة التنويهات الافتراضية</span>
              </button>
            </div>

            {draftNotices.length === 0 ? (
              <div className="bg-white border border-slate-200 rounded-xl p-6 text-center text-sm text-slate-500">
                لا توجد رسائل تنويه حالياً على صفحة الحجز. يمكنك إرسال رسالة جديدة من الأعلى أو استعادة
                التنويهات الافتراضية.
              </div>
            ) : (
              <div className="space-y-3">
                {draftNotices.map((item, idx) => {
                  const toneMeta = TONE_OPTIONS.find((t) => t.id === item.tone) ?? TONE_OPTIONS[0];
                  const isBusy = savingId === item.id;
                  const isJustSaved = savedId === item.id;

                  return (
                    <div
                      key={item.id}
                      className={`bg-white border rounded-xl p-4 space-y-3 transition-colors ${
                        item.enabled ? 'border-slate-200' : 'border-slate-200/80 opacity-75'
                      }`}
                    >
                      <div className="flex flex-col lg:flex-row lg:items-start gap-3">
                        <div className="flex-1 space-y-2">
                          <div className="flex items-center justify-between gap-2">
                            <span
                              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-[11px] font-semibold ${toneMeta.previewClass}`}
                            >
                              <NoticeIconPreview icon={item.icon} tone={item.tone} />
                              <span>بند #{idx + 1}</span>
                              {!item.enabled && <span className="text-slate-500">(مخفي)</span>}
                            </span>

                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => void handleMoveNotice(idx, -1)}
                                disabled={idx === 0 || savingAll}
                                title="تحريك لأعلى"
                                aria-label="تحريك التنويه لأعلى"
                                className="p-1.5 text-slate-500 hover:text-slate-900 disabled:opacity-30 rounded hover:bg-slate-100 cursor-pointer"
                              >
                                <ArrowUp className="w-3.5 h-3.5" aria-hidden="true" />
                              </button>
                              <button
                                type="button"
                                onClick={() => void handleMoveNotice(idx, 1)}
                                disabled={idx === draftNotices.length - 1 || savingAll}
                                title="تحريك لأسفل"
                                aria-label="تحريك التنويه لأسفل"
                                className="p-1.5 text-slate-500 hover:text-slate-900 disabled:opacity-30 rounded hover:bg-slate-100 cursor-pointer"
                              >
                                <ArrowDown className="w-3.5 h-3.5" aria-hidden="true" />
                              </button>
                            </div>
                          </div>

                          <textarea
                            rows={2}
                            maxLength={400}
                            value={item.text}
                            onChange={(e) => updateItem(item.id, { text: e.target.value })}
                            aria-label={`نص التنويه رقم ${idx + 1}`}
                            className="w-full px-3 py-2 text-sm bg-slate-50 border border-slate-200 rounded-lg text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-700/20 focus:border-teal-700"
                          />

                          <div className="flex flex-wrap items-center gap-2">
                            <select
                              value={item.tone}
                              onChange={(e) =>
                                updateItem(item.id, { tone: e.target.value as BookingNoticeTone })
                              }
                              aria-label="لون التنويه"
                              className="px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-800"
                            >
                              {TONE_OPTIONS.map((opt) => (
                                <option key={opt.id} value={opt.id}>
                                  {opt.label}
                                </option>
                              ))}
                            </select>

                            <select
                              value={item.icon ?? (item.tone === 'amber' ? 'alert' : 'clock')}
                              onChange={(e) =>
                                updateItem(item.id, { icon: e.target.value as BookingNoticeIcon })
                              }
                              aria-label="أيقونة التنويه"
                              className="px-2.5 py-1.5 text-xs bg-white border border-slate-200 rounded-lg text-slate-800"
                            >
                              {ICON_OPTIONS.map((opt) => (
                                <option key={opt.id} value={opt.id}>
                                  {opt.label}
                                </option>
                              ))}
                            </select>

                            <button
                              type="button"
                              onClick={() => updateItem(item.id, { enabled: !item.enabled })}
                              className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-lg border transition-colors cursor-pointer ${
                                item.enabled
                                  ? 'bg-teal-50 border-teal-200 text-teal-800 hover:bg-teal-100'
                                  : 'bg-slate-100 border-slate-200 text-slate-600 hover:bg-slate-200'
                              }`}
                            >
                              {item.enabled ? (
                                <>
                                  <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                                  <span>ظاهر</span>
                                </>
                              ) : (
                                <>
                                  <EyeOff className="w-3.5 h-3.5" aria-hidden="true" />
                                  <span>مخفي</span>
                                </>
                              )}
                            </button>

                            <button
                              type="button"
                              onClick={() => void handleDeleteNotice(item.id)}
                              disabled={isBusy || savingAll}
                              title="حذف هذا البند"
                              aria-label="حذف التنويه"
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded-lg transition-colors cursor-pointer disabled:opacity-50"
                            >
                              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>حذف</span>
                            </button>
                          </div>
                        </div>

                        <div className="flex lg:flex-col items-center justify-end gap-2 shrink-0 lg:pt-6">
                          <button
                            type="button"
                            onClick={() => void handleSaveSingleNotice(item.id)}
                            disabled={isBusy || savingAll}
                            className={`inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs sm:text-sm font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap disabled:opacity-60 ${
                              isJustSaved
                                ? 'bg-emerald-600 text-white'
                                : 'bg-teal-700 hover:bg-teal-800 text-white'
                            }`}
                          >
                            {isJustSaved ? (
                              <>
                                <Check className="w-3.5 h-3.5" aria-hidden="true" />
                                <span>تم الحفظ</span>
                              </>
                            ) : (
                              <>
                                <Save className="w-3.5 h-3.5" aria-hidden="true" />
                                <span>{isBusy ? 'جاري الحفظ...' : 'حفظ التنويه'}</span>
                              </>
                            )}
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        <div className="px-5 py-3.5 border-t border-slate-200 bg-white flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs sm:text-sm font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors cursor-pointer"
          >
            إغلاق
          </button>

          <button
            type="button"
            onClick={() => void handleSaveAll()}
            disabled={savingAll}
            className="inline-flex items-center gap-2 px-5 py-2 text-xs sm:text-sm font-semibold text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-60 rounded-lg transition-colors cursor-pointer"
          >
            <Save className="w-4 h-4" aria-hidden="true" />
            <span>{savingAll ? 'جاري الحفظ...' : 'حفظ كل البنود'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
