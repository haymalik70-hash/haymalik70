import { useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  HelpCircle,
  MessageSquareWarning,
  Search,
  Send,
  UserCheck,
} from 'lucide-react';
import type {
  AuthActor,
  Clinic,
  CreateInquiryPayload,
  Inquiry,
  InquiryStatus,
  InquiryType,
} from '../types.ts';

interface ComplaintInquirySectionProps {
  id?: string;
  mode?: 'full' | 'track-only';
  clinics: Clinic[];
  hotline: string;
  authToken?: string | null;
  currentActor?: AuthActor | null;
  inquirySource?: 'staff_app' | 'public_portal';
  onInquirySubmitted?: () => void;
}

type PublicInquiry = Omit<Inquiry, 'senderPhone'>;

function normalizeInputDigits(raw: string): string {
  return raw
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)));
}

function getStatusDisplay(status: InquiryStatus): { label: string; className: string } {
  if (status === 'replied') {
    return {
      label: 'تم الرد من الإدارة',
      className: 'bg-teal-50 text-teal-800 border-teal-200',
    };
  }
  if (status === 'closed') {
    return {
      label: 'مغلق',
      className: 'bg-slate-100 text-slate-700 border-slate-200',
    };
  }
  return {
    label: 'قيد المراجعة',
    className: 'bg-amber-50 text-amber-800 border-amber-200',
  };
}

export function ComplaintInquirySection({
  id = 'complaints',
  mode = 'full',
  clinics,
  hotline,
  authToken,
  currentActor,
  inquirySource = 'public_portal',
  onInquirySubmitted,
}: ComplaintInquirySectionProps) {
  const isTrackOnly = mode === 'track-only';
  const [sectionTab, setSectionTab] = useState<'submit' | 'track'>(
    isTrackOnly ? 'track' : 'submit'
  );
  const effectiveTab = isTrackOnly ? 'track' : sectionTab;

  // Submit state
  const [type, setType] = useState<InquiryType>('inquiry');
  const [clinicId, setClinicId] = useState('');
  const [senderName, setSenderName] = useState('');
  const [senderPhone, setSenderPhone] = useState('');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [createdInquiry, setCreatedInquiry] = useState<PublicInquiry | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);

  // Track state
  const [trackRef, setTrackRef] = useState('');
  const [trackPhone, setTrackPhone] = useState('');
  const [tracking, setTracking] = useState(false);
  const [trackError, setTrackError] = useState('');
  const [trackedInquiry, setTrackedInquiry] = useState<PublicInquiry | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (isTrackOnly) return;
    setSubmitError('');

    const cleanName = senderName.trim();
    const cleanPhone = normalizeInputDigits(senderPhone).trim();
    const cleanSubject = subject.trim();
    const cleanMessage = message.trim();

    if (cleanName.length < 3) {
      setSubmitError('يرجى إدخال الاسم كاملاً (3 أحرف على الأقل).');
      return;
    }
    if (!/^[\d+\-\s]{8,16}$/.test(cleanPhone)) {
      setSubmitError('يرجى إدخال رقم تليفون صحيح.');
      return;
    }
    if (cleanSubject.length < 3) {
      setSubmitError('يرجى كتابة عنوان مختصر للموضوع.');
      return;
    }
    if (cleanMessage.length < 5) {
      setSubmitError('يرجى كتابة تفاصيل الشكوى أو الاستفسار بوضوح.');
      return;
    }

    const payload: CreateInquiryPayload = {
      type,
      senderName: cleanName,
      senderPhone: cleanPhone,
      ...(clinicId ? { clinicId } : {}),
      subject: cleanSubject,
      message: cleanMessage,
      inquirySource,
    };

    setSubmitting(true);
    try {
      const res = await fetch('/api/inquiries', {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
          ...(inquirySource === 'staff_app' && authToken
            ? { Authorization: `Bearer ${authToken}` }
            : {}),
        },
        body: JSON.stringify(payload),
      });

      const data = (await res.json().catch(() => ({}))) as {
        inquiry?: PublicInquiry;
        error?: string;
      };
      if (!res.ok || !data.inquiry) {
        throw new Error(data.error || 'تعذر إرسال الشكوى أو الاستفسار.');
      }

      setCreatedInquiry(data.inquiry);
      setTrackRef(data.inquiry.referenceCode);
      setTrackPhone(cleanPhone);
      setSubject('');
      setMessage('');
      onInquirySubmitted?.();
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : 'حدث خطأ أثناء الإرسال.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCopyCode(code: string) {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedCode(true);
      window.setTimeout(() => setCopiedCode(false), 2000);
    } catch {
      // Ignore clipboard permission errors
    }
  }

  async function handleTrack(e: React.FormEvent) {
    e.preventDefault();
    setTrackError('');
    setTrackedInquiry(null);

    const cleanRef = normalizeInputDigits(trackRef).trim();
    const cleanPhone = normalizeInputDigits(trackPhone).trim();
    if (!cleanRef || cleanPhone.replace(/[^\d]/g, '').length < 8) {
      setTrackError('يرجى إدخال كود المتابعة ورقم التليفون الصحيح.');
      return;
    }

    setTracking(true);
    try {
      const params = new URLSearchParams({
        ref: cleanRef,
        phone: cleanPhone,
      });
      const res = await fetch(`/api/inquiries/lookup?${params.toString()}`, {
        cache: 'no-store',
        credentials: 'same-origin',
      });
      const data = (await res.json().catch(() => ({}))) as {
        inquiry?: PublicInquiry;
        error?: string;
      };
      if (!res.ok || !data.inquiry) {
        throw new Error(data.error || 'لم يتم العثور على سجل مطابق.');
      }
      setTrackedInquiry(data.inquiry);
    } catch (err) {
      setTrackError(err instanceof Error ? err.message : 'تعذر الاستعلام عن الطلب.');
    } finally {
      setTracking(false);
    }
  }

  return (
    <section id={id} className="py-12 lg:py-16 bg-white border-b border-slate-200">
      <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div className="space-y-1.5">
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-slate-900">
              الشكاوى والاستفسارات
            </h2>
            <p className="text-sm sm:text-base text-slate-600">
              {isTrackOnly ? (
                <>
                  استعلم عن حالة الشكوى أو الاستفسار واطّلع على رد الإدارة بكود المتابعة ورقم
                  التليفون المسجل (تقديم الشكاوى والاستفسارات متاح من صفحة الحجز فقط)، أو تواصل عبر{' '}
                  <span className="font-semibold text-slate-800 tabular-nums">{hotline}</span>.
                </>
              ) : (
                <>
                  أرسل شكوى أو استفسار لإدارة المركز وتابع الرد إلكترونياً بكود المتابعة، أو تواصل
                  عبر <span className="font-semibold text-slate-800 tabular-nums">{hotline}</span>.
                </>
              )}
            </p>
          </div>

          {!isTrackOnly && (
            <div
              role="tablist"
              aria-label="الشكاوى والاستفسارات"
              className="inline-flex items-center gap-1 p-1 bg-slate-100 rounded-lg self-start"
            >
              <button
                type="button"
                role="tab"
                aria-selected={effectiveTab === 'submit'}
                onClick={() => setSectionTab('submit')}
                className={`px-3.5 py-2 text-xs sm:text-sm font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                  effectiveTab === 'submit'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                تقديم شكوى أو استفسار
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={effectiveTab === 'track'}
                onClick={() => setSectionTab('track')}
                className={`px-3.5 py-2 text-xs sm:text-sm font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                  effectiveTab === 'track'
                    ? 'bg-white text-teal-800 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                متابعة رد الإدارة
              </button>
            </div>
          )}
        </div>

        {effectiveTab === 'submit' ? (
          createdInquiry ? (
            <div className="bg-teal-50/70 border border-teal-200 rounded-xl p-6 space-y-5">
              <div className="flex items-start gap-3">
                <CheckCircle2 className="w-6 h-6 text-teal-700 shrink-0 mt-0.5" aria-hidden="true" />
                <div className="space-y-1">
                  <h3 className="font-display text-lg font-bold text-slate-900">
                    تم استلام {createdInquiry.type === 'complaint' ? 'الشكوى' : 'الاستفسار'} بنجاح
                  </h3>
                  <p className="text-sm text-slate-700 leading-relaxed">
                    احتفظ بكود المتابعة التالي للاطلاع على رد الإدارة لاحقاً من تبويب «متابعة رد الإدارة».
                  </p>
                </div>
              </div>

              <div className="bg-white border border-teal-200 rounded-lg p-4 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-xs text-slate-500">كود المتابعة</p>
                  <p className="font-mono text-lg font-extrabold text-teal-800 tabular-nums mt-0.5">
                    {createdInquiry.referenceCode}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void handleCopyCode(createdInquiry.referenceCode)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors cursor-pointer"
                >
                  {copiedCode ? (
                    <>
                      <Check className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>تم النسخ</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>نسخ الكود</span>
                    </>
                  )}
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => setSectionTab('track')}
                  className="px-4 py-2 text-xs sm:text-sm font-semibold text-teal-800 bg-white border border-teal-300 hover:bg-teal-50 rounded-lg cursor-pointer"
                >
                  متابعة حالة الطلب الآن
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setCreatedInquiry(null);
                    setSubmitError('');
                  }}
                  className="px-4 py-2 text-xs sm:text-sm font-medium text-slate-700 hover:text-slate-900 cursor-pointer"
                >
                  إرسال رسالة أخرى
                </button>
              </div>
            </div>
          ) : (
            <form
              onSubmit={handleSubmit}
              noValidate
              className="bg-slate-50 border border-slate-200 rounded-xl p-5 sm:p-6 space-y-5"
            >
              {/* Type selector */}
              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => setType('inquiry')}
                  className={`flex items-center justify-center gap-2 py-2.5 px-3 rounded-lg border text-sm font-semibold transition-colors cursor-pointer ${
                    type === 'inquiry'
                      ? 'bg-teal-700 text-white border-teal-700'
                      : 'bg-white text-slate-700 border-slate-300 hover:border-teal-600'
                  }`}
                >
                  <HelpCircle className="w-4 h-4" aria-hidden="true" />
                  <span>استفسار</span>
                </button>
                <button
                  type="button"
                  onClick={() => setType('complaint')}
                  className={`flex items-center justify-center gap-2 py-2.5 px-3 rounded-lg border text-sm font-semibold transition-colors cursor-pointer ${
                    type === 'complaint'
                      ? 'bg-rose-700 text-white border-rose-700'
                      : 'bg-white text-slate-700 border-slate-300 hover:border-rose-500'
                  }`}
                >
                  <MessageSquareWarning className="w-4 h-4" aria-hidden="true" />
                  <span>شكوى</span>
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label htmlFor={`${id}-name`} className="block text-xs font-semibold text-slate-700">
                    الاسم <span className="text-rose-600">*</span>
                  </label>
                  <input
                    id={`${id}-name`}
                    type="text"
                    required
                    maxLength={120}
                    value={senderName}
                    onChange={(e) => setSenderName(e.target.value)}
                    placeholder="مثال: أحمد محمود"
                    className="w-full bg-white border border-slate-300 rounded-lg px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-teal-700"
                  />
                </div>

                <div className="space-y-1.5">
                  <label htmlFor={`${id}-phone`} className="block text-xs font-semibold text-slate-700">
                    رقم التليفون <span className="text-rose-600">*</span>
                  </label>
                  <input
                    id={`${id}-phone`}
                    type="tel"
                    dir="ltr"
                    required
                    maxLength={20}
                    value={senderPhone}
                    onChange={(e) => setSenderPhone(e.target.value)}
                    placeholder="01012345678"
                    className="w-full bg-white border border-slate-300 rounded-lg px-3.5 py-2.5 text-sm text-slate-900 text-right font-mono placeholder:text-slate-400 focus:outline-none focus:border-teal-700"
                  />
                </div>

                <div className="space-y-1.5">
                  <label htmlFor={`${id}-clinic`} className="block text-xs font-semibold text-slate-700">
                    العيادة أو القسم المعني (اختياري)
                  </label>
                  <select
                    id={`${id}-clinic`}
                    value={clinicId}
                    onChange={(e) => setClinicId(e.target.value)}
                    className="w-full bg-white border border-slate-300 rounded-lg px-3.5 py-2.5 text-sm text-slate-900 focus:outline-none focus:border-teal-700"
                  >
                    <option value="">عام / الإدارة</option>
                    {clinics.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label htmlFor={`${id}-subject`} className="block text-xs font-semibold text-slate-700">
                    عنوان الموضوع <span className="text-rose-600">*</span>
                  </label>
                  <input
                    id={`${id}-subject`}
                    type="text"
                    required
                    maxLength={160}
                    value={subject}
                    onChange={(e) => setSubject(e.target.value)}
                    placeholder={
                      type === 'complaint'
                        ? 'مثال: تأخر موعد الكشف أو ملاحظة بالاستقبال'
                        : 'مثال: استفسار عن مواعيد الأشعة أو الكشف'
                    }
                    className="w-full bg-white border border-slate-300 rounded-lg px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-teal-700"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label htmlFor={`${id}-message`} className="block text-xs font-semibold text-slate-700">
                  التفاصيل <span className="text-rose-600">*</span>
                </label>
                <textarea
                  id={`${id}-message`}
                  rows={4}
                  required
                  maxLength={1500}
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder="اكتب تفاصيل الشكوى أو الاستفسار بوضوح..."
                  className="w-full bg-white border border-slate-300 rounded-lg px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-teal-700"
                />
              </div>

              {submitError && (
                <div
                  role="alert"
                  className="bg-rose-50 border border-rose-200 rounded-lg px-3.5 py-2.5 text-xs sm:text-sm text-rose-800 flex items-center gap-2"
                >
                  <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" aria-hidden="true" />
                  <span>{submitError}</span>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3">
                {inquirySource === 'staff_app' && currentActor ? (
                  <span className="inline-flex items-center gap-1.5 text-xs font-medium text-teal-800">
                    <UserCheck className="w-3.5 h-3.5 text-teal-700" aria-hidden="true" />
                    <span>سيتم تسجيل الطلب باسم: {currentActor.name}</span>
                  </span>
                ) : (
                  <span />
                )}
                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:bg-slate-400 rounded-lg transition-colors cursor-pointer"
                >
                  <Send className="w-4 h-4 rotate-180" aria-hidden="true" />
                  <span>
                    {submitting
                      ? 'جاري الإرسال...'
                      : type === 'complaint'
                      ? 'إرسال الشكوى'
                      : 'إرسال الاستفسار'}
                  </span>
                </button>
              </div>
            </form>
          )
        ) : (
          <div className="bg-slate-50 border border-slate-200 rounded-xl p-5 sm:p-6 space-y-5">
            <form onSubmit={handleTrack} noValidate className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
              <div className="sm:col-span-5 space-y-1.5">
                <label htmlFor={`${id}-track-ref`} className="block text-xs font-semibold text-slate-700">
                  كود المتابعة
                </label>
                <input
                  id={`${id}-track-ref`}
                  type="text"
                  inputMode="numeric"
                  dir="ltr"
                  value={trackRef}
                  onChange={(e) => setTrackRef(e.target.value)}
                  placeholder="مثال: 01"
                  className="w-full bg-white border border-slate-300 rounded-lg px-3.5 py-2.5 text-sm font-mono text-right text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-teal-700"
                />
              </div>

              <div className="sm:col-span-4 space-y-1.5">
                <label htmlFor={`${id}-track-phone`} className="block text-xs font-semibold text-slate-700">
                  رقم التليفون المسجل
                </label>
                <input
                  id={`${id}-track-phone`}
                  type="tel"
                  dir="ltr"
                  value={trackPhone}
                  onChange={(e) => setTrackPhone(e.target.value)}
                  placeholder="01012345678"
                  className="w-full bg-white border border-slate-300 rounded-lg px-3.5 py-2.5 text-sm font-mono text-slate-900 text-right placeholder:text-slate-400 focus:outline-none focus:border-teal-700"
                />
              </div>

              <div className="sm:col-span-3">
                <button
                  type="submit"
                  disabled={tracking}
                  className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:bg-slate-400 rounded-lg transition-colors cursor-pointer"
                >
                  <Search className="w-4 h-4" aria-hidden="true" />
                  <span>{tracking ? 'جاري البحث...' : 'بحث عن الرد'}</span>
                </button>
              </div>
            </form>

            {trackError && (
              <div
                role="alert"
                className="bg-rose-50 border border-rose-200 rounded-lg px-3.5 py-2.5 text-xs sm:text-sm text-rose-800 flex items-center gap-2"
              >
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" aria-hidden="true" />
                <span>{trackError}</span>
              </div>
            )}

            {trackedInquiry && (
              <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200">
                  <div className="flex items-center gap-2">
                    <span
                      className={`px-2.5 py-0.5 text-xs font-semibold rounded-md border ${
                        trackedInquiry.type === 'complaint'
                          ? 'bg-rose-50 text-rose-800 border-rose-200'
                          : 'bg-sky-50 text-sky-800 border-sky-200'
                      }`}
                    >
                      {trackedInquiry.type === 'complaint' ? 'شكوى' : 'استفسار'}
                    </span>
                    <span className="font-mono text-xs font-semibold text-slate-600">
                      {trackedInquiry.referenceCode}
                    </span>
                  </div>
                  <span
                    className={`px-2.5 py-1 text-xs font-semibold rounded-md border ${
                      getStatusDisplay(trackedInquiry.status).className
                    }`}
                  >
                    {getStatusDisplay(trackedInquiry.status).label}
                  </span>
                </div>

                <div className="space-y-1.5">
                  <p className="text-sm font-bold text-slate-900">{trackedInquiry.subject}</p>
                  {trackedInquiry.clinicName && (
                    <p className="text-xs text-teal-800 font-medium">
                      القسم: {trackedInquiry.clinicName}
                    </p>
                  )}
                  <p className="text-sm text-slate-700 leading-relaxed whitespace-pre-line">
                    {trackedInquiry.message}
                  </p>
                </div>

                {trackedInquiry.adminReply ? (
                  <div className="bg-teal-50 border border-teal-200 rounded-lg p-4 space-y-1">
                    <p className="text-xs font-bold text-teal-900">رد الإدارة:</p>
                    <p className="text-sm text-slate-800 leading-relaxed whitespace-pre-line">
                      {trackedInquiry.adminReply}
                    </p>
                  </div>
                ) : (
                  <p className="text-xs text-slate-500 bg-slate-50 border border-slate-200 rounded-lg px-3.5 py-2.5">
                    لم يتم إضافة رد من الإدارة حتى الآن. الطلب قيد المراجعة.
                  </p>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
