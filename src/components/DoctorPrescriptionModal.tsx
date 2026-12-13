import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Download,
  FilePlus2,
  Plus,
  Printer,
  RotateCcw,
  Trash2,
  X,
} from 'lucide-react';
import type { Booking, Clinic, WorkspaceRecord } from '../types.ts';
import { formatIsoDateArabic } from '../utils/dates.ts';

interface PrescriptionMedication {
  id: string;
  drugName: string;
  dosage: string;
  duration: string;
  instructions: string;
}

interface PrescriptionDraft {
  doctorName: string;
  diagnosis: string;
  medications: PrescriptionMedication[];
  investigations: string;
  followUp: string;
  updatedAt: string;
}

import { DEFAULT_CENTER_LOGO } from '../data/clinics.ts';

interface DoctorPrescriptionModalProps {
  booking: Booking;
  clinic?: Clinic;
  centerName: string;
  hotline: string;
  logoUrl?: string;
  catalogMedications?: WorkspaceRecord[];
  onClose: () => void;
}

const DOSAGE_PRESETS = [
  'قرص كل 12 ساعة',
  'قرص كل 8 ساعات',
  'قرص مرة يومياً',
  '5 مل كل 8 ساعات',
  'دهان موضعي مرتين يومياً',
] as const;

const DURATION_PRESETS = ['5 أيام', '7 أيام', '10 أيام', 'أسبوعان', 'شهر'] as const;

const INSTRUCTION_PRESETS = ['بعد الأكل', 'قبل الأكل', 'عند اللزوم', 'صباحاً', 'مساءً'] as const;

function createEmptyMedication(): PrescriptionMedication {
  return {
    id: `med-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    drugName: '',
    dosage: '',
    duration: '',
    instructions: '',
  };
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function loadSavedDoctorName(clinicId: string): string {
  try {
    return window.localStorage.getItem(`clinic_rx_doctor_v1_${clinicId}`) ?? '';
  } catch {
    return '';
  }
}

function saveDoctorName(clinicId: string, doctorName: string): void {
  try {
    if (doctorName.trim()) {
      window.localStorage.setItem(`clinic_rx_doctor_v1_${clinicId}`, doctorName.trim());
    }
  } catch {
    // Ignore storage quota errors
  }
}

function loadPrescriptionDraft(booking: Booking): PrescriptionDraft {
  const storageKey = `clinic_rx_v1_${booking.id}`;
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<PrescriptionDraft>;
      const meds =
        Array.isArray(parsed.medications) && parsed.medications.length > 0
          ? parsed.medications.map((m, idx) => ({
              id: typeof m?.id === 'string' && m.id ? m.id : `med-${idx}-${Date.now()}`,
              drugName: typeof m?.drugName === 'string' ? m.drugName : '',
              dosage: typeof m?.dosage === 'string' ? m.dosage : '',
              duration: typeof m?.duration === 'string' ? m.duration : '',
              instructions: typeof m?.instructions === 'string' ? m.instructions : '',
            }))
          : [createEmptyMedication()];
      return {
        doctorName:
          typeof parsed.doctorName === 'string' && parsed.doctorName.trim()
            ? parsed.doctorName
            : loadSavedDoctorName(booking.clinicId),
        diagnosis: typeof parsed.diagnosis === 'string' ? parsed.diagnosis : '',
        medications: meds,
        investigations: typeof parsed.investigations === 'string' ? parsed.investigations : '',
        followUp: typeof parsed.followUp === 'string' ? parsed.followUp : '',
        updatedAt: typeof parsed.updatedAt === 'string' ? parsed.updatedAt : new Date().toISOString(),
      };
    }
  } catch {
    // Fallback cleanly if storage is corrupt or restricted
  }

  return {
    doctorName: loadSavedDoctorName(booking.clinicId),
    diagnosis: booking.paymentNotes?.trim() || '',
    medications: [createEmptyMedication()],
    investigations: '',
    followUp: '',
    updatedAt: new Date().toISOString(),
  };
}

export function DoctorPrescriptionModal({
  booking,
  clinic,
  centerName,
  hotline,
  logoUrl: customLogoUrl,
  catalogMedications = [],
  onClose,
}: DoctorPrescriptionModalProps) {
  const effectiveLogo = customLogoUrl || DEFAULT_CENTER_LOGO;
  const [draft, setDraft] = useState<PrescriptionDraft>(() => loadPrescriptionDraft(booking));
  const [activeMedIndex, setActiveMedIndex] = useState<number>(0);

  const formattedVisitDate = useMemo(() => formatIsoDateArabic(booking.date), [booking.date]);

  useEffect(() => {
    try {
      window.localStorage.setItem(
        `clinic_rx_v1_${booking.id}`,
        JSON.stringify({ ...draft, updatedAt: new Date().toISOString() })
      );
    } catch {
      // Ignore storage quota errors
    }
    if (draft.doctorName.trim()) {
      saveDoctorName(booking.clinicId, draft.doctorName);
    }
  }, [booking.id, booking.clinicId, draft]);

  function updateField<K extends keyof PrescriptionDraft>(field: K, value: PrescriptionDraft[K]) {
    setDraft((prev) => ({ ...prev, [field]: value }));
  }

  function updateMedication(
    medId: string,
    field: keyof Omit<PrescriptionMedication, 'id'>,
    value: string
  ) {
    setDraft((prev) => ({
      ...prev,
      medications: prev.medications.map((m) => (m.id === medId ? { ...m, [field]: value } : m)),
    }));
  }

  function applyCatalogMedication(catalogMed: WorkspaceRecord) {
    setDraft((prev) => {
      const target = prev.medications[activeMedIndex];
      const nextItem: PrescriptionMedication = {
        id: target && !target.drugName.trim() ? target.id : `med-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        drugName: catalogMed.title,
        dosage: catalogMed.secondaryTitle || target?.dosage || '',
        duration: catalogMed.schedule || target?.duration || '',
        instructions: catalogMed.notes || target?.instructions || '',
      };
      if (target && !target.drugName.trim()) {
        return {
          ...prev,
          medications: prev.medications.map((m, idx) => (idx === activeMedIndex ? nextItem : m)),
        };
      }
      const next = [...prev.medications, nextItem];
      setActiveMedIndex(next.length - 1);
      return { ...prev, medications: next };
    });
  }

  function handleAddMedication() {
    setDraft((prev) => {
      const next = [...prev.medications, createEmptyMedication()];
      setActiveMedIndex(next.length - 1);
      return { ...prev, medications: next };
    });
  }

  function handleRemoveMedication(medId: string) {
    setDraft((prev) => {
      if (prev.medications.length <= 1) {
        return { ...prev, medications: [createEmptyMedication()] };
      }
      const next = prev.medications.filter((m) => m.id !== medId);
      setActiveMedIndex((idx) => Math.max(0, Math.min(idx, next.length - 1)));
      return { ...prev, medications: next };
    });
  }

  function handleResetDraft() {
    const empty: PrescriptionDraft = {
      doctorName: draft.doctorName,
      diagnosis: '',
      medications: [createEmptyMedication()],
      investigations: '',
      followUp: '',
      updatedAt: new Date().toISOString(),
    };
    setDraft(empty);
    setActiveMedIndex(0);
  }

  function handlePrint() {
    document.body.classList.add('printing-prescription');
    const cleanup = () => {
      document.body.classList.remove('printing-prescription');
      window.removeEventListener('afterprint', cleanup);
    };
    window.addEventListener('afterprint', cleanup);
    window.print();
    window.setTimeout(cleanup, 1200);
  }

  function handleDownloadHtml() {
    const logoUrl =
      effectiveLogo.startsWith('data:') || /^https?:\/\//i.test(effectiveLogo)
        ? effectiveLogo
        : `${window.location.origin}${effectiveLogo.startsWith('/') ? effectiveLogo : `/${effectiveLogo}`}`;
    const filledMeds = draft.medications.filter(
      (m) =>
        m.drugName.trim() ||
        m.dosage.trim() ||
        m.duration.trim() ||
        m.instructions.trim()
    );

    const medsRowsHtml =
      filledMeds.length > 0
        ? filledMeds
            .map(
              (m, idx) => `
          <tr>
            <td class="num">${idx + 1}</td>
            <td><strong>${escapeHtml(m.drugName || '—')}</strong></td>
            <td>${escapeHtml(m.dosage || '—')}</td>
            <td>${escapeHtml(m.duration || '—')}</td>
            <td>${escapeHtml(m.instructions || '—')}</td>
          </tr>`
            )
            .join('')
        : `<tr><td colspan="5" class="empty">لم يتم إدراج أدوية محددة</td></tr>`;

    const html = `<!doctype html>
<html lang="ar" dir="rtl">
<head>
  <meta charset="UTF-8" />
  <title>روشتة علاجية - ${escapeHtml(booking.patientName)}</title>
  <style>
    @page { size: A4; margin: 14mm; }
    body { font-family: Tahoma, Arial, sans-serif; color: #0f172a; margin: 0; padding: 24px; background: #fff; }
    .sheet { max-width: 780px; margin: 0 auto; border: 1.5px solid #0f766e; border-radius: 10px; padding: 24px 28px; }
    .header { display: flex; justify-content: space-between; align-items: center; gap: 16px; border-bottom: 2px solid #0f766e; padding-bottom: 14px; margin-bottom: 16px; }
    .brand { display: flex; align-items: center; gap: 12px; }
    .brand img { width: 64px; height: 64px; object-fit: contain; border: 1px solid #cbd5e1; border-radius: 8px; padding: 3px; }
    .brand h1 { margin: 0 0 4px; font-size: 19px; color: #0f172a; }
    .brand p { margin: 0; font-size: 13px; color: #0f766e; font-weight: bold; }
    .meta { text-align: left; font-size: 12px; color: #475569; line-height: 1.7; }
    .patient-box { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 8px; padding: 12px 14px; margin-bottom: 16px; font-size: 13px; }
    .patient-box span { display: block; font-size: 11px; color: #64748b; margin-bottom: 2px; }
    .section { margin-bottom: 16px; }
    .section-title { font-size: 14px; font-weight: bold; color: #0f766e; margin: 0 0 8px; }
    .diag-box { padding: 10px 12px; border: 1px solid #cbd5e1; border-radius: 6px; font-size: 13px; min-height: 24px; white-space: pre-wrap; }
    .rx-section { direction: ltr; text-align: left; }
    .rx-section .section-title { text-align: left; }
    table { width: 100%; border-collapse: collapse; font-size: 13px; direction: ltr; }
    th, td { border: 1px solid #cbd5e1; padding: 8px 10px; text-align: left; }
    th { background: #f1f5f9; color: #0f172a; font-size: 12px; }
    td.num { width: 32px; text-align: center; font-weight: bold; color: #0f766e; }
    td.empty { text-align: center; color: #64748b; padding: 14px; }
    .footer { margin-top: 28px; padding-top: 14px; border-top: 1px solid #cbd5e1; display: flex; justify-content: space-between; align-items: flex-end; font-size: 12px; color: #475569; }
    .sig { text-align: left; }
    .sig strong { display: block; color: #0f172a; font-size: 13px; margin-top: 4px; }
  </style>
</head>
<body>
  <div class="sheet">
    <div class="header">
      <div class="brand">
        <img src="${escapeHtml(logoUrl)}" alt="شعار العيادة" />
        <div>
          <h1>${escapeHtml(centerName)}</h1>
          <p>${escapeHtml(clinic?.name || booking.clinicName)}${clinic?.floor ? ` · ${escapeHtml(clinic.floor)}` : ''}</p>
        </div>
      </div>
      <div class="meta">
        <div>التاريخ: ${escapeHtml(formattedVisitDate)}</div>
        <div>المرجع: ${escapeHtml(booking.referenceCode)}</div>
        <div>هاتف: ${escapeHtml(clinic?.phone || hotline)}</div>
      </div>
    </div>

    <div class="patient-box">
      <div><span>اسم المريض</span><strong>${escapeHtml(booking.patientName)}</strong></div>
      <div><span>السن / النوع</span><strong>${booking.patientAge} سنة${booking.patientGender ? ` · ${escapeHtml(booking.patientGender)}` : ''}</strong></div>
      <div><span>رقم التليفون</span><strong dir="ltr">${escapeHtml(booking.patientPhone)}</strong></div>
      <div><span>الطبيب المعالج</span><strong>${escapeHtml(draft.doctorName.trim() || 'الطبيب المختص')}</strong></div>
    </div>

    ${
      draft.diagnosis.trim()
        ? `<div class="section"><h2 class="section-title">التشخيص الطبي</h2><div class="diag-box">${escapeHtml(draft.diagnosis.trim())}</div></div>`
        : ''
    }

    <div class="section rx-section" dir="ltr">
      <h2 class="section-title">℞ Prescribed Medications</h2>
      <table dir="ltr">
        <thead>
          <tr>
            <th>#</th>
            <th>Drug Name & Strength</th>
            <th>Dosage</th>
            <th>Duration</th>
            <th>Instructions</th>
          </tr>
        </thead>
        <tbody>${medsRowsHtml}</tbody>
      </table>
    </div>

    ${
      draft.investigations.trim() || draft.followUp.trim()
        ? `<div class="section"><h2 class="section-title">التوصيات والفحوصات المطلوبة</h2><div class="diag-box">${escapeHtml(
            [
              draft.investigations.trim(),
              draft.followUp.trim() ? `موعد المتابعة: ${draft.followUp.trim()}` : '',
            ]
              .filter(Boolean)
              .join('\n')
          )}</div></div>`
        : ''
    }

    <div class="footer">
      <div>
        <div>${escapeHtml(centerName)}</div>
        <div>الاستعلامات: ${escapeHtml(hotline)}</div>
      </div>
      <div class="sig">
        <span>توقيع وختم الطبيب</span>
        <strong>${escapeHtml(draft.doctorName.trim() || 'د. / .......................')}</strong>
      </div>
    </div>
  </div>
</body>
</html>`;

    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `روشتة-${booking.patientName.replace(/\s+/g, '-')}-${booking.referenceCode}.html`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }

  const activeMed = draft.medications[activeMedIndex] ?? draft.medications[0];
  const filledMedications = draft.medications.filter(
    (m) =>
      m.drugName.trim() ||
      m.dosage.trim() ||
      m.duration.trim() ||
      m.instructions.trim()
  );

  return createPortal(
    <div
      id="doctor-prescription-modal"
      role="dialog"
      aria-modal="true"
      aria-labelledby="rx-modal-title"
      dir="rtl"
      className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-[2px] flex items-center justify-center p-3 sm:p-5 overflow-y-auto print:static print:bg-white print:p-0"
    >
      <div className="bg-white border border-slate-200 rounded-2xl shadow-2xl max-w-3xl w-full my-4 overflow-hidden flex flex-col max-h-[92vh] print:max-h-none print:shadow-none print:border-0 print:rounded-none print:my-0">
        {/* Top Modal Controls (Screen Only) */}
        <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50 flex items-center justify-between gap-3 shrink-0 print:hidden">
          <div className="flex items-center gap-2.5">
            <FilePlus2 className="w-5 h-5 text-teal-700 shrink-0" aria-hidden="true" />
            <div>
              <h2 id="rx-modal-title" className="font-display text-base sm:text-lg font-bold text-slate-900">
                إصدار وطباعة روشتة علاجية
              </h2>
              <p className="text-xs text-slate-500">
                {booking.patientName} · {clinic?.name || booking.clinicName}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق الروشتة العلاجية"
            className="p-2 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Printable Prescription Sheet */}
        <div className="p-5 sm:p-7 overflow-y-auto flex-1 print:p-2 print:overflow-visible">
          <div className="border-2 border-teal-800/30 rounded-xl p-5 sm:p-6 space-y-5 bg-white print:border-teal-800 print:rounded-lg">
            {/* Branded Clinic Header */}
            <div className="pb-4 border-b-2 border-teal-700 flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-3.5">
                <img
                  src={effectiveLogo}
                  onError={(e) => {
                    e.currentTarget.src = DEFAULT_CENTER_LOGO;
                  }}
                  alt={`شعار ${centerName}`}
                  className="w-16 h-16 sm:w-20 sm:h-20 rounded-xl object-contain bg-white border border-slate-200 p-1 shrink-0"
                />
                <div>
                  <h3 className="font-display text-lg sm:text-xl font-extrabold text-slate-900">
                    {centerName}
                  </h3>
                  <p className="text-sm font-bold text-teal-800 mt-0.5">
                    {clinic?.name || booking.clinicName}
                  </p>
                  {clinic?.floor && (
                    <p className="text-xs text-slate-600 mt-0.5">{clinic.floor}</p>
                  )}
                </div>
              </div>

              <div className="text-right sm:text-left text-xs text-slate-600 space-y-1 tabular-nums">
                <p>
                  التاريخ: <strong className="text-slate-900">{formattedVisitDate}</strong>
                </p>
                <p>
                  رقم التذكرة:{' '}
                  <strong className="font-mono text-slate-900">{booking.referenceCode}</strong>
                  {typeof booking.queueNumber === 'number' ? ` · دور #${booking.queueNumber}` : ''}
                </p>
                <p>
                  هاتف:{' '}
                  <strong dir="ltr" className="font-mono text-slate-900">
                    {clinic?.phone || hotline}
                  </strong>
                </p>
              </div>
            </div>

            {/* Patient & Doctor Metadata */}
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 bg-slate-50 border border-slate-200 rounded-xl p-4 text-xs sm:text-sm">
              <div className="sm:col-span-4">
                <span className="block text-[11px] text-slate-500">اسم المريض</span>
                <strong className="text-slate-900 mt-0.5 block">{booking.patientName}</strong>
              </div>
              <div className="sm:col-span-2">
                <span className="block text-[11px] text-slate-500">السن / النوع</span>
                <strong className="text-slate-900 tabular-nums mt-0.5 block">
                  {booking.patientAge} سنة{booking.patientGender ? ` · ${booking.patientGender}` : ''}
                </strong>
              </div>
              <div className="sm:col-span-2">
                <span className="block text-[11px] text-slate-500">التليفون</span>
                <strong dir="ltr" className="font-mono text-slate-900 tabular-nums mt-0.5 block text-right">
                  {booking.patientPhone}
                </strong>
              </div>
              <div className="sm:col-span-4">
                <label htmlFor="rx-doctor-name" className="block text-[11px] text-slate-500">
                  الطبيب المعالج
                </label>
                <input
                  id="rx-doctor-name"
                  type="text"
                  maxLength={90}
                  value={draft.doctorName}
                  onChange={(e) => updateField('doctorName', e.target.value)}
                  placeholder="د. / اسم الطبيب المعالج"
                  className="print:hidden w-full mt-1 bg-white border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs sm:text-sm font-semibold text-slate-900 focus:outline-none focus:border-teal-700"
                />
                <strong className="hidden print:block text-slate-900 mt-0.5">
                  {draft.doctorName.trim() || 'الطبيب المختص'}
                </strong>
              </div>
              {booking.medicalHistory && (
                <div className="sm:col-span-12 pt-2 border-t border-slate-200 text-xs">
                  <span className="text-slate-500 font-semibold">التاريخ المرضي المسجل: </span>
                  <span className="text-slate-800">{booking.medicalHistory}</span>
                </div>
              )}
            </div>

            {/* Clinical Diagnosis */}
            <div className="space-y-1.5">
              <label htmlFor="rx-diagnosis" className="block text-xs sm:text-sm font-bold text-teal-900">
                التشخيص الطبي (Diagnosis)
              </label>
              <input
                id="rx-diagnosis"
                type="text"
                maxLength={250}
                value={draft.diagnosis}
                onChange={(e) => updateField('diagnosis', e.target.value)}
                placeholder="اكتب التشخيص المبدئي أو النهائي للحالة..."
                className="print:hidden w-full bg-white border border-slate-300 rounded-lg px-3.5 py-2 text-sm text-slate-900 focus:outline-none focus:border-teal-700"
              />
              <div className="hidden print:block text-sm font-semibold text-slate-900 border border-slate-200 rounded-lg px-3 py-2 min-h-[32px]">
                {draft.diagnosis.trim() || '—'}
              </div>
            </div>

            {/* Rx Medications (Left-to-Right) */}
            <div dir="ltr" className="space-y-3 text-left">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span
                    aria-hidden="true"
                    className="font-serif text-2xl font-extrabold text-teal-800 leading-none"
                  >
                    ℞
                  </span>
                  <h4 className="font-display text-sm sm:text-base font-bold text-slate-900">
                    Prescribed Medications · الأدوية والعلاج الموصوف
                  </h4>
                </div>
                <button
                  type="button"
                  onClick={handleAddMedication}
                  className="print:hidden inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-teal-800 bg-teal-50 hover:bg-teal-100 border border-teal-200 rounded-lg transition-colors cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Add Drug / إضافة دواء</span>
                </button>
              </div>

              {/* Screen Interactive Rows (LTR) */}
              <div className="space-y-2.5 print:hidden">
                {catalogMedications.filter((m) => m.isActive).length > 0 && (
                  <div className="bg-sky-50/70 border border-sky-200 rounded-xl p-2.5 space-y-1.5 text-xs">
                    <span className="block font-semibold text-sky-900">
                      اختيار سريع من قائمة أدوية الروشتات:
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {catalogMedications
                        .filter((m) => m.isActive)
                        .slice(0, 18)
                        .map((medItem) => (
                          <button
                            key={medItem.id}
                            type="button"
                            onClick={() => applyCatalogMedication(medItem)}
                            className="px-2.5 py-1 rounded-md bg-white border border-sky-200 hover:border-sky-600 text-slate-800 hover:text-sky-900 font-medium transition-colors cursor-pointer"
                          >
                            {medItem.title}
                          </button>
                        ))}
                    </div>
                  </div>
                )}

                {draft.medications.map((med, idx) => (
                  <div
                    key={med.id}
                    onFocus={() => setActiveMedIndex(idx)}
                    className={`p-3 rounded-xl border transition-colors ${
                      activeMedIndex === idx
                        ? 'bg-teal-50/40 border-teal-700/40'
                        : 'bg-slate-50/70 border-slate-200'
                    }`}
                  >
                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-center">
                      <div className="sm:col-span-4">
                        <label
                          htmlFor={`med-name-${med.id}`}
                          className="block text-[11px] font-semibold text-slate-600 mb-1"
                        >
                          {idx + 1}. Drug Name & Strength
                        </label>
                        <input
                          id={`med-name-${med.id}`}
                          type="text"
                          dir="ltr"
                          value={med.drugName}
                          onChange={(e) => updateMedication(med.id, 'drugName', e.target.value)}
                          placeholder="e.g. Augmentin 1g Tab"
                          className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-xs sm:text-sm text-left text-slate-900 focus:outline-none focus:border-teal-700"
                        />
                      </div>

                      <div className="sm:col-span-3">
                        <label
                          htmlFor={`med-dosage-${med.id}`}
                          className="block text-[11px] font-semibold text-slate-600 mb-1"
                        >
                          Dosage / الجرعة
                        </label>
                        <input
                          id={`med-dosage-${med.id}`}
                          type="text"
                          value={med.dosage}
                          onChange={(e) => updateMedication(med.id, 'dosage', e.target.value)}
                          placeholder="1 tab q12h / قرص كل 12 ساعة"
                          className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-xs sm:text-sm text-slate-900 focus:outline-none focus:border-teal-700"
                        />
                      </div>

                      <div className="sm:col-span-2">
                        <label
                          htmlFor={`med-duration-${med.id}`}
                          className="block text-[11px] font-semibold text-slate-600 mb-1"
                        >
                          Duration / المدة
                        </label>
                        <input
                          id={`med-duration-${med.id}`}
                          type="text"
                          value={med.duration}
                          onChange={(e) => updateMedication(med.id, 'duration', e.target.value)}
                          placeholder="7 days"
                          className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-xs sm:text-sm text-slate-900 focus:outline-none focus:border-teal-700"
                        />
                      </div>

                      <div className="sm:col-span-2">
                        <label
                          htmlFor={`med-notes-${med.id}`}
                          className="block text-[11px] font-semibold text-slate-600 mb-1"
                        >
                          Instructions
                        </label>
                        <input
                          id={`med-notes-${med.id}`}
                          type="text"
                          value={med.instructions}
                          onChange={(e) => updateMedication(med.id, 'instructions', e.target.value)}
                          placeholder="After meals"
                          className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-xs sm:text-sm text-slate-900 focus:outline-none focus:border-teal-700"
                        />
                      </div>

                      <div className="sm:col-span-1 flex justify-end pt-4 sm:pt-5">
                        <button
                          type="button"
                          onClick={() => handleRemoveMedication(med.id)}
                          aria-label={`حذف الدواء رقم ${idx + 1}`}
                          className="p-2 text-slate-400 hover:text-rose-700 rounded-lg transition-colors cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  </div>
                ))}

                {/* Quick Presets for Active Row */}
                {activeMed && (
                  <div dir="rtl" className="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-2 text-xs text-right">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-slate-500 font-semibold ml-1">جرعات سريعة:</span>
                      {DOSAGE_PRESETS.map((preset) => (
                        <button
                          key={preset}
                          type="button"
                          onClick={() => updateMedication(activeMed.id, 'dosage', preset)}
                          className="px-2.5 py-1 rounded-md bg-white border border-slate-200 hover:border-teal-700 text-slate-700 hover:text-teal-800 transition-colors cursor-pointer"
                        >
                          {preset}
                        </button>
                      ))}
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-slate-500 font-semibold ml-1">المدة:</span>
                      {DURATION_PRESETS.map((preset) => (
                        <button
                          key={preset}
                          type="button"
                          onClick={() => updateMedication(activeMed.id, 'duration', preset)}
                          className="px-2.5 py-1 rounded-md bg-white border border-slate-200 hover:border-teal-700 text-slate-700 hover:text-teal-800 transition-colors cursor-pointer"
                        >
                          {preset}
                        </button>
                      ))}
                      <span className="text-slate-500 font-semibold mx-1">· تعليمات:</span>
                      {INSTRUCTION_PRESETS.map((preset) => (
                        <button
                          key={preset}
                          type="button"
                          onClick={() => updateMedication(activeMed.id, 'instructions', preset)}
                          className="px-2.5 py-1 rounded-md bg-white border border-slate-200 hover:border-teal-700 text-slate-700 hover:text-teal-800 transition-colors cursor-pointer"
                        >
                          {preset}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* Clean Print-Only Medications Table (LTR) */}
              <div dir="ltr" className="hidden print:block border border-slate-300 rounded-lg overflow-hidden">
                <table dir="ltr" className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-slate-100 border-b border-slate-300">
                      <th className="py-2 px-2.5 w-8 text-center font-bold text-slate-700">#</th>
                      <th className="py-2 px-2.5 font-bold text-slate-800">Drug Name & Strength</th>
                      <th className="py-2 px-2.5 font-bold text-slate-800">Dosage</th>
                      <th className="py-2 px-2.5 font-bold text-slate-800">Duration</th>
                      <th className="py-2 px-2.5 font-bold text-slate-800">Instructions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {filledMedications.length > 0 ? (
                      filledMedications.map((med, idx) => (
                        <tr key={med.id}>
                          <td className="py-2.5 px-2.5 text-center font-bold text-teal-800 tabular-nums">
                            {idx + 1}
                          </td>
                          <td className="py-2.5 px-2.5 font-bold text-slate-900">
                            {med.drugName || '—'}
                          </td>
                          <td className="py-2.5 px-2.5 text-slate-800">{med.dosage || '—'}</td>
                          <td className="py-2.5 px-2.5 text-slate-800">{med.duration || '—'}</td>
                          <td className="py-2.5 px-2.5 text-slate-700">{med.instructions || '—'}</td>
                        </tr>
                      ))
                    ) : (
                      <tr>
                        <td colSpan={5} className="py-6 text-center text-slate-500">
                          No medications prescribed
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Investigations & Follow-up */}
            <div className="grid grid-cols-1 sm:grid-cols-12 gap-4">
              <div className="sm:col-span-8 space-y-1.5">
                <label
                  htmlFor="rx-investigations"
                  className="block text-xs font-bold text-slate-700"
                >
                  التوصيات والفحوصات المطلوبة (اختياري)
                </label>
                <textarea
                  id="rx-investigations"
                  rows={2}
                  maxLength={500}
                  value={draft.investigations}
                  onChange={(e) => updateField('investigations', e.target.value)}
                  placeholder="أشعة مطلوبة، نظام غذائي، راحة تامة، أو تعليمات خاصة..."
                  className="print:hidden w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-xs sm:text-sm text-slate-900 focus:outline-none focus:border-teal-700"
                />
                <div className="hidden print:block text-xs text-slate-800 whitespace-pre-wrap border border-slate-200 rounded-lg p-2.5 min-h-[42px]">
                  {draft.investigations.trim() || 'لا توجد توصيات إضافية'}
                </div>
              </div>

              <div className="sm:col-span-4 space-y-1.5">
                <label htmlFor="rx-followup" className="block text-xs font-bold text-slate-700">
                  موعد المتابعة / الإعادة
                </label>
                <input
                  id="rx-followup"
                  type="text"
                  maxLength={120}
                  value={draft.followUp}
                  onChange={(e) => updateField('followUp', e.target.value)}
                  placeholder="مثال: بعد أسبوع أو عند اللزوم"
                  className="print:hidden w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-xs sm:text-sm text-slate-900 focus:outline-none focus:border-teal-700"
                />
                <div className="hidden print:block text-xs font-semibold text-slate-900 border border-slate-200 rounded-lg p-2.5 min-h-[42px]">
                  {draft.followUp.trim() || 'حسب اللزوم'}
                </div>
              </div>
            </div>

            {/* Footer & Signature */}
            <div className="pt-4 border-t border-slate-200 flex flex-wrap items-end justify-between gap-4 text-xs text-slate-600">
              <div className="space-y-0.5">
                <p className="font-semibold text-slate-800">{centerName}</p>
                <p className="tabular-nums">هاتف الاستعلامات: {hotline}</p>
              </div>
              <div className="text-left">
                <span className="block text-[11px] text-slate-500">توقيع وختم الطبيب المعالج</span>
                <p className="font-display font-bold text-sm text-slate-900 mt-1">
                  {draft.doctorName.trim() || 'د. / ........................................'}
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Footer Action Bar (Screen Only) */}
        <div className="px-5 py-3.5 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-3 shrink-0 print:hidden">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={handleResetDraft}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-slate-600 hover:text-rose-700 hover:bg-rose-50 rounded-lg transition-colors cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
              <span>إفراغ الحقول</span>
            </button>
            <span className="hidden sm:inline text-[11px] text-slate-500">
              تُحفظ الروشتة تلقائياً لهذا الكشف
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleDownloadHtml}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs sm:text-sm font-semibold text-slate-800 bg-white border border-slate-300 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
            >
              <Download className="w-4 h-4 text-teal-700" aria-hidden="true" />
              <span>تنزيل نسخة</span>
            </button>

            <button
              type="button"
              onClick={handlePrint}
              className="inline-flex items-center gap-1.5 px-5 py-2 text-xs sm:text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors cursor-pointer"
            >
              <Printer className="w-4 h-4" aria-hidden="true" />
              <span>طباعة الروشتة</span>
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}
