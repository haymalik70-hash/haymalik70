import { useMemo, useState } from 'react';
import { MessageSquareText, Search, Trash2, X } from 'lucide-react';
import type { Inquiry, InquiryStatus, InquiryType } from '../types.ts';

interface ComplaintsAdminInboxProps {
  inquiries: Inquiry[];
  onUpdateInquiry: (
    id: string,
    updates: { status?: InquiryStatus; adminReply?: string }
  ) => Promise<void>;
  onDeleteInquiry: (id: string) => Promise<void>;
}

export function ComplaintsAdminInbox({
  inquiries,
  onUpdateInquiry,
  onDeleteInquiry,
}: ComplaintsAdminInboxProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | InquiryStatus>('all');
  const [typeFilter, setTypeFilter] = useState<'all' | InquiryType>('all');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [actionError, setActionError] = useState('');

  const [replyingInquiry, setReplyingInquiry] = useState<Inquiry | null>(null);
  const [replyTextInput, setReplyTextInput] = useState('');
  const [replyStatusInput, setReplyStatusInput] = useState<InquiryStatus>('replied');
  const [replyError, setReplyError] = useState('');

  const filteredInquiries = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return inquiries.filter((i) => {
      if (statusFilter !== 'all' && i.status !== statusFilter) return false;
      if (typeFilter !== 'all' && i.type !== typeFilter) return false;
      if (!q) return true;
      return (
        i.senderName.toLowerCase().includes(q) ||
        i.senderPhone.toLowerCase().includes(q) ||
        i.referenceCode.toLowerCase().includes(q) ||
        i.subject.toLowerCase().includes(q) ||
        i.message.toLowerCase().includes(q) ||
        (i.clinicName ?? '').toLowerCase().includes(q)
      );
    });
  }, [inquiries, statusFilter, typeFilter, searchQuery]);

  function openReplyModal(item: Inquiry) {
    setReplyingInquiry(item);
    setReplyTextInput(item.adminReply ?? '');
    setReplyStatusInput(item.status === 'open' ? 'replied' : item.status);
    setReplyError('');
  }

  async function handleSaveReply(e: React.FormEvent) {
    e.preventDefault();
    if (!replyingInquiry) return;
    setReplyError('');
    setBusyId(replyingInquiry.id);
    try {
      await onUpdateInquiry(replyingInquiry.id, {
        status: replyStatusInput,
        adminReply: replyTextInput.trim(),
      });
      setReplyingInquiry(null);
    } catch (err) {
      setReplyError(err instanceof Error ? err.message : 'تعذر حفظ الرد.');
    } finally {
      setBusyId(null);
    }
  }

  async function handleDelete(id: string) {
    setActionError('');
    setBusyId(id);
    try {
      await onDeleteInquiry(id);
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'تعذر حذف الشكوى أو الاستفسار.');
    } finally {
      setBusyId(null);
    }
  }

  return (
    <section className="py-6 lg:py-8">
      <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 space-y-5">
        <div className="bg-[#E9F3F0] border border-[#D0E4DD] rounded-2xl p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <h2 className="font-display text-xl sm:text-2xl font-extrabold text-[#12433C] inline-flex items-center gap-2">
              <MessageSquareText className="w-5 h-5 text-[#155E53]" aria-hidden="true" />
              <span>سجل الشكاوى والاستفسارات الواردة ({inquiries.length})</span>
            </h2>
            <p className="text-xs sm:text-sm text-[#4A6B63]">
              متابعة الشكاوى والاستفسارات الواردة من المرضى والرد عليها إلكترونياً.
            </p>
          </div>

          <div className="relative">
            <Search
              className="w-4 h-4 text-[#5A7A72] absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="ابحث بالاسم، الهاتف، أو كود المتابعة..."
              aria-label="ابحث في الشكاوى والاستفسارات"
              className="w-full sm:w-64 bg-white border border-[#C6DDD5] rounded-xl pr-10 pl-3.5 py-2 text-sm text-[#12433C] placeholder:text-slate-400 focus:outline-none focus:border-[#155E53]"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 bg-white border border-[#D9E5E1] rounded-2xl p-4">
          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                { id: 'all', label: 'الكل' },
                { id: 'open', label: 'قيد المراجعة' },
                { id: 'replied', label: 'تم الرد' },
                { id: 'closed', label: 'مغلق' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStatusFilter(tab.id)}
                className={`px-3 py-1.5 text-xs font-bold rounded-xl border transition-colors cursor-pointer ${
                  statusFilter === tab.id
                    ? 'bg-[#155E53] text-white border-[#155E53]'
                    : 'bg-[#F4F7F6] text-[#355A52] border-[#D9E5E1] hover:bg-[#E9F3F0]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            {(
              [
                { id: 'all', label: 'الكل' },
                { id: 'complaint', label: 'الشكاوى' },
                { id: 'inquiry', label: 'الاستفسارات' },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTypeFilter(t.id)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors cursor-pointer ${
                  typeFilter === t.id
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>

        {actionError && (
          <div
            role="alert"
            className="p-3.5 rounded-lg bg-rose-50 border border-rose-200 text-sm text-rose-800"
          >
            {actionError}
          </div>
        )}

        {filteredInquiries.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-2">
            <p className="text-sm font-semibold text-slate-700">
              لا توجد شكاوى أو استفسارات مطابقة للتصفية الحالية.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-4">
            {filteredInquiries.map((item) => {
              const statusBadge =
                item.status === 'replied'
                  ? 'bg-teal-50 text-teal-800 border-teal-200'
                  : item.status === 'closed'
                  ? 'bg-slate-100 text-slate-700 border-slate-200'
                  : 'bg-amber-50 text-amber-800 border-amber-200';
              const statusLabel =
                item.status === 'replied'
                  ? 'تم الرد'
                  : item.status === 'closed'
                  ? 'مغلق'
                  : 'قيد المراجعة';

              return (
                <div
                  key={item.id}
                  className="bg-white border border-slate-200 rounded-xl p-5 space-y-3"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3 pb-3 border-b border-slate-100">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`px-2 py-0.5 text-xs font-semibold rounded border ${
                            item.type === 'complaint'
                              ? 'bg-rose-50 text-rose-800 border-rose-200'
                              : 'bg-sky-50 text-sky-800 border-sky-200'
                          }`}
                        >
                          {item.type === 'complaint' ? 'شكوى' : 'استفسار'}
                        </span>
                        <span className={`px-2 py-0.5 text-xs font-semibold rounded border ${statusBadge}`}>
                          {statusLabel}
                        </span>
                        <span className="font-mono text-xs text-slate-500">
                          {item.referenceCode}
                        </span>
                        {item.clinicName && (
                          <span className="text-xs font-semibold text-teal-800">
                            · {item.clinicName}
                          </span>
                        )}
                      </div>
                      <h3 className="font-display text-base font-bold text-slate-900">
                        {item.subject}
                      </h3>
                      <p className="text-xs text-slate-500">
                        المرسل: <strong className="text-slate-800">{item.senderName}</strong> ·{' '}
                        <span dir="ltr" className="font-mono text-slate-700">
                          {item.senderPhone}
                        </span>
                        {item.createdByName && (
                          <span className="text-slate-500">
                            {' '}
                            · سُجل بواسطة: <strong className="text-slate-700">{item.createdByName}</strong>
                          </span>
                        )}
                      </p>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        disabled={busyId === item.id}
                        onClick={() => openReplyModal(item)}
                        className="px-3 py-1.5 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors cursor-pointer"
                      >
                        {item.adminReply ? 'تعديل الرد / الحالة' : 'الرد والمتابعة'}
                      </button>
                      <button
                        type="button"
                        disabled={busyId === item.id}
                        onClick={() => void handleDelete(item.id)}
                        aria-label="حذف الشكوى أو الاستفسار"
                        className="p-1.5 text-slate-400 hover:text-rose-700 rounded-lg transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" aria-hidden="true" />
                      </button>
                    </div>
                  </div>

                  <p className="text-sm text-slate-700 leading-relaxed whitespace-pre-line">
                    {item.message}
                  </p>

                  {item.adminReply && (
                    <div className="bg-teal-50 border border-teal-200 rounded-lg p-3.5 space-y-1">
                      <p className="text-xs font-bold text-teal-900">
                        رد الإدارة{item.repliedByName ? ` · بواسطة: ${item.repliedByName}` : ''}:
                      </p>
                      <p className="text-sm text-slate-800 leading-relaxed whitespace-pre-line">
                        {item.adminReply}
                      </p>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>

      {replyingInquiry && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="reply-inquiry-title"
          className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4"
        >
          <div className="bg-white border border-slate-200 rounded-xl max-w-lg w-full p-6 space-y-4">
            <div className="flex items-start justify-between gap-4 pb-3 border-b border-slate-200">
              <div>
                <h3 id="reply-inquiry-title" className="font-display text-lg font-bold text-slate-900">
                  الرد على {replyingInquiry.type === 'complaint' ? 'الشكوى' : 'الاستفسار'}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {replyingInquiry.referenceCode} · {replyingInquiry.senderName}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setReplyingInquiry(null)}
                aria-label="إغلاق النافذة"
                className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="bg-slate-50 border border-slate-200 rounded-lg p-3.5 space-y-1">
              <p className="text-xs font-bold text-slate-900">{replyingInquiry.subject}</p>
              <p className="text-xs text-slate-700 leading-relaxed whitespace-pre-line">
                {replyingInquiry.message}
              </p>
            </div>

            <form onSubmit={handleSaveReply} noValidate className="space-y-4">
              <div className="space-y-1.5">
                <label htmlFor="replyStatusSelect" className="block text-xs font-semibold text-slate-700">
                  الحالة
                </label>
                <select
                  id="replyStatusSelect"
                  value={replyStatusInput}
                  onChange={(e) => setReplyStatusInput(e.target.value as InquiryStatus)}
                  className="w-full bg-white border border-slate-300 rounded-lg px-3.5 py-2 text-sm text-slate-900 focus:outline-none focus:border-teal-700"
                >
                  <option value="open">قيد المراجعة</option>
                  <option value="replied">تم الرد</option>
                  <option value="closed">مغلق</option>
                </select>
              </div>

              <div className="space-y-1.5">
                <label htmlFor="replyTextArea" className="block text-xs font-semibold text-slate-700">
                  رد الإدارة (يظهر للمريض عند المتابعة بكود الطلب)
                </label>
                <textarea
                  id="replyTextArea"
                  rows={4}
                  maxLength={1500}
                  value={replyTextInput}
                  onChange={(e) => setReplyTextInput(e.target.value)}
                  placeholder="اكتب رد الإدارة هنا..."
                  className="w-full bg-white border border-slate-300 rounded-lg px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-teal-700"
                />
              </div>

              {replyError && (
                <p className="text-xs text-rose-700 font-medium">{replyError}</p>
              )}

              <div className="pt-3 border-t border-slate-200 flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setReplyingInquiry(null)}
                  className="px-4 py-2 text-sm font-medium text-slate-700 hover:text-slate-900 cursor-pointer"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  disabled={busyId === replyingInquiry.id}
                  className="px-5 py-2 text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:bg-slate-300 rounded-lg transition-colors cursor-pointer"
                >
                  {busyId === replyingInquiry.id ? 'جاري الحفظ...' : 'حفظ الرد والحالة'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </section>
  );
}
