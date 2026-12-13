import { useEffect, useState, type FormEvent } from 'react';
import {
  BedDouble,
  CheckCircle2,
  CreditCard,
  FileText,
  Lock,
  LockOpen,
  MapPin,
  Phone,
  Printer,
  Save,
  Stethoscope,
  User,
  UserMinus,
  X,
} from 'lucide-react';
import type { Room } from '../types.ts';

interface RoomPatientPayload {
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

interface RoomPatientModalProps {
  room: Room;
  onSavePatient: (roomId: string, payload: RoomPatientPayload) => Promise<void>;
  onClearPatient: (roomId: string) => Promise<void>;
  onOpenReport: (room: Room) => void;
  onClose: () => void;
}

function normalizeDigits(value: string): string {
  return value
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0));
}

export function RoomPatientModal({
  room,
  onSavePatient,
  onClearPatient,
  onOpenReport,
  onClose,
}: RoomPatientModalProps) {
  const [patientName, setPatientName] = useState(room.patientName ?? '');
  const [patientAge, setPatientAge] = useState(
    typeof room.patientAge === 'number' && room.patientAge > 0 ? String(room.patientAge) : ''
  );
  const [diagnosis, setDiagnosis] = useState(room.diagnosis ?? '');
  const [address, setAddress] = useState(room.address ?? '');
  const [patientPhone, setPatientPhone] = useState(room.patientPhone ?? '');
  const [nationalId, setNationalId] = useState(room.nationalId ?? '');
  const [profession, setProfession] = useState(room.profession ?? '');
  const [treatingDoctor, setTreatingDoctor] = useState(room.treatingDoctor ?? '');
  const [doctorPhone, setDoctorPhone] = useState(room.doctorPhone ?? '');

  const [errorMsg, setErrorMsg] = useState('');
  const [saving, setSaving] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);

  useEffect(() => {
    setPatientName(room.patientName ?? '');
    setPatientAge(
      typeof room.patientAge === 'number' && room.patientAge > 0 ? String(room.patientAge) : ''
    );
    setDiagnosis(room.diagnosis ?? '');
    setAddress(room.address ?? '');
    setPatientPhone(room.patientPhone ?? '');
    setNationalId(room.nationalId ?? '');
    setProfession(room.profession ?? '');
    setTreatingDoctor(room.treatingDoctor ?? '');
    setDoctorPhone(room.doctorPhone ?? '');
    setErrorMsg('');
    setConfirmClear(false);
  }, [room.id]);

  const hasExistingPatient = Boolean(room.patientName && room.patientName.trim().length > 0);
  const isPaid =
    room.isBooked &&
    (room.paymentStatus === 'paid' ||
      (room.price > 0 && (room.paidAmount ?? 0) >= room.price) ||
      ((room.paidAmount ?? 0) > 0 && room.price === 0));
  const isPartialPaid = room.isBooked && !isPaid && (room.paidAmount ?? 0) > 0;

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (room.isLocked) {
      setErrorMsg('هذه الغرفة مقفولة من الإعدادات ولا يمكن تسجيل بيانات مريض بها.');
      return;
    }

    const cleanName = patientName.trim();
    const ageNum = Number(normalizeDigits(patientAge).trim());
    const cleanDiagnosis = diagnosis.trim();
    const cleanAddress = address.trim();
    const cleanPhone = normalizeDigits(patientPhone).trim();
    const cleanNationalId = normalizeDigits(nationalId).replace(/\D/g, '');
    const cleanProfession = profession.trim();
    const cleanTreatingDoctor = treatingDoctor.trim();
    const cleanDoctorPhone = normalizeDigits(doctorPhone).trim();

    if (cleanName.length < 3) {
      setErrorMsg('يرجى إدخال اسم المريض كاملاً (3 أحرف على الأقل).');
      return;
    }
    if (!Number.isFinite(ageNum) || !Number.isInteger(ageNum) || ageNum < 1 || ageNum > 120) {
      setErrorMsg('يرجى إدخال سن المريض بشكل صحيح (من 1 إلى 120).');
      return;
    }
    if (cleanDiagnosis.length < 2) {
      setErrorMsg('يرجى إدخال التشخيص الطبي (حرفان على الأقل).');
      return;
    }
    if (cleanAddress.length < 3) {
      setErrorMsg('يرجى إدخال عنوان المريض (3 أحرف على الأقل).');
      return;
    }
    if (!/^[\d+\-\s]{8,20}$/.test(cleanPhone) || cleanPhone.replace(/\D/g, '').length < 8) {
      setErrorMsg('يرجى إدخال رقم تليفون صحيح (8 أرقام على الأقل).');
      return;
    }
    if (!/^\d{14}$/.test(cleanNationalId)) {
      setErrorMsg('يرجى إدخال رقم البطاقة المكون من 14 رقماً بالضبط.');
      return;
    }

    setErrorMsg('');
    setSaving(true);
    try {
      await onSavePatient(room.id, {
        patientName: cleanName,
        patientAge: ageNum,
        diagnosis: cleanDiagnosis,
        address: cleanAddress,
        patientPhone: cleanPhone,
        nationalId: cleanNationalId,
        treatingDoctor: cleanTreatingDoctor,
        profession: cleanProfession,
        doctorPhone: cleanDoctorPhone,
      });
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر حفظ بيانات المريض بالغرفة.');
    } finally {
      setSaving(false);
    }
  }

  async function handleConfirmClear() {
    setErrorMsg('');
    setSaving(true);
    try {
      await onClearPatient(room.id);
      onClose();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر إخلاء بيانات الغرفة.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-[2px] flex items-center justify-center p-4 overflow-y-auto print:hidden"
      role="dialog"
      aria-modal="true"
      aria-labelledby="room-patient-modal-title"
    >
      <div className="bg-white border border-slate-200 rounded-2xl shadow-2xl w-full max-w-xl my-auto overflow-hidden">
        {/* Header */}
        <div className="px-5 py-4 bg-slate-50 border-b border-slate-200 flex items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-teal-700 text-white flex items-center justify-center shrink-0">
              <BedDouble className="w-5 h-5" aria-hidden="true" />
            </div>
            <div>
              <h2
                id="room-patient-modal-title"
                className="font-display text-lg font-bold text-slate-900"
              >
                غرفة رقم <span className="tabular-nums">{room.roomNumber}</span>
              </h2>
              <p className="text-xs text-slate-600 mt-0.5">
                تسجيل ومتابعة بيانات المريض داخل الغرفة
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => onOpenReport(room)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-teal-800 bg-teal-50 hover:bg-teal-100 border border-teal-200 rounded-lg cursor-pointer"
            >
              <Printer className="w-3.5 h-3.5" aria-hidden="true" />
              <span>تقرير وطباعة</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="إغلاق نافذة الغرفة"
              className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
            >
              <X className="w-5 h-5" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Room Status & Accounting Confirmation Summary */}
        <div className="px-5 py-3.5 bg-slate-50/60 border-b border-slate-200 space-y-2.5">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <div className="bg-white border border-slate-200 rounded-lg px-3 py-2">
              <p className="text-[11px] text-slate-500">حالة الدفع بالحسابات</p>
              <p
                className={`text-xs font-bold mt-0.5 ${
                  !room.isBooked
                    ? 'text-slate-500'
                    : isPaid
                    ? 'text-emerald-700'
                    : isPartialPaid
                    ? 'text-amber-700'
                    : 'text-rose-700'
                }`}
              >
                {!room.isBooked
                  ? 'متاحة / غير محجوزة'
                  : isPaid
                  ? 'تم تأكيد الدفع من خلال الحسابات'
                  : isPartialPaid
                  ? 'تم تأكيد دفعة من الحسابات'
                  : 'بانتظار تأكيد الدفع من الحسابات'}
              </p>
            </div>

            <div className="bg-white border border-slate-200 rounded-lg px-3 py-2 flex items-center justify-between sm:block">
              <p className="text-[11px] text-slate-500">حالة القفل</p>
              <span
                className={`inline-flex items-center gap-1 text-xs font-semibold mt-0.5 ${
                  room.isLocked ? 'text-rose-700' : 'text-teal-800'
                }`}
              >
                {room.isLocked ? (
                  <>
                    <Lock className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>مقفولة</span>
                  </>
                ) : (
                  <>
                    <LockOpen className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>مفتوحة</span>
                  </>
                )}
              </span>
            </div>

            <div className="bg-white border border-slate-200 rounded-lg px-3 py-2 flex items-center justify-between sm:block">
              <p className="text-[11px] text-slate-500">حالة الحجز</p>
              <span
                className={`inline-flex items-center gap-1 text-xs font-semibold mt-0.5 ${
                  room.isBooked ? 'text-amber-800' : 'text-emerald-700'
                }`}
              >
                {room.isBooked ? (
                  <>
                    <BedDouble className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>محجوزة</span>
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>غير محجوزة</span>
                  </>
                )}
              </span>
            </div>
          </div>

          {room.notes && room.notes.trim().length > 0 && (
            <div className="flex items-start gap-1.5 text-xs text-slate-700 bg-white border border-slate-200 rounded-lg px-3 py-2">
              <FileText className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" aria-hidden="true" />
              <p className="break-words">
                <span className="font-semibold text-slate-800">ملاحظات الغرفة: </span>
                {room.notes}
              </p>
            </div>
          )}
        </div>

        {/* Patient Form */}
        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          {room.isLocked && (
            <div
              role="alert"
              className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800 font-medium leading-relaxed flex items-start gap-2"
            >
              <Lock className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <span>
                هذه الغرفة مقفولة من الإعدادات. لفتح الغرفة وتسجيل مريض يرجى الدخول إلى الإعدادات.
              </span>
            </div>
          )}

          {errorMsg && (
            <div
              role="alert"
              className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs font-medium text-rose-800"
            >
              {errorMsg}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3.5">
            <div className="sm:col-span-8 space-y-1.5">
              <label
                htmlFor="room-patient-name"
                className="flex items-center gap-1.5 text-xs font-semibold text-slate-700"
              >
                <User className="w-3.5 h-3.5 text-teal-700" aria-hidden="true" />
                <span>اسم المريض</span>
              </label>
              <input
                id="room-patient-name"
                type="text"
                required
                minLength={3}
                maxLength={120}
                disabled={room.isLocked || saving}
                value={patientName}
                onChange={(e) => setPatientName(e.target.value)}
                placeholder="الاسم ثلاثي أو رباعي"
                className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-teal-700 disabled:bg-slate-100 disabled:text-slate-500"
              />
            </div>

            <div className="sm:col-span-4 space-y-1.5">
              <label
                htmlFor="room-patient-age"
                className="block text-xs font-semibold text-slate-700"
              >
                السن
              </label>
              <input
                id="room-patient-age"
                type="text"
                inputMode="numeric"
                required
                disabled={room.isLocked || saving}
                value={patientAge}
                onChange={(e) =>
                  setPatientAge(normalizeDigits(e.target.value).replace(/\D/g, '').slice(0, 3))
                }
                placeholder="مثال: 45"
                className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-sm text-slate-900 tabular-nums placeholder:text-slate-400 focus:outline-none focus:border-teal-700 disabled:bg-slate-100 disabled:text-slate-500"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="room-patient-diagnosis"
              className="flex items-center gap-1.5 text-xs font-semibold text-slate-700"
            >
              <Stethoscope className="w-3.5 h-3.5 text-teal-700" aria-hidden="true" />
              <span>التشخيص</span>
            </label>
            <textarea
              id="room-patient-diagnosis"
              rows={2}
              required
              minLength={2}
              maxLength={300}
              disabled={room.isLocked || saving}
              value={diagnosis}
              onChange={(e) => setDiagnosis(e.target.value)}
              placeholder="اكتب التشخيص الطبي للحالة..."
              className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-teal-700 disabled:bg-slate-100 disabled:text-slate-500 resize-y"
            />
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="room-patient-address"
              className="flex items-center gap-1.5 text-xs font-semibold text-slate-700"
            >
              <MapPin className="w-3.5 h-3.5 text-teal-700" aria-hidden="true" />
              <span>العنوان</span>
            </label>
            <input
              id="room-patient-address"
              type="text"
              required
              minLength={3}
              maxLength={200}
              disabled={room.isLocked || saving}
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder="القرية / الشارع / المركز"
              className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-teal-700 disabled:bg-slate-100 disabled:text-slate-500"
            />
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="room-patient-phone"
              className="flex items-center gap-1.5 text-xs font-semibold text-slate-700"
            >
              <Phone className="w-3.5 h-3.5 text-teal-700" aria-hidden="true" />
              <span>رقم التليفون</span>
            </label>
            <input
              id="room-patient-phone"
              type="tel"
              dir="ltr"
              inputMode="tel"
              required
              maxLength={20}
              disabled={room.isLocked || saving}
              value={patientPhone}
              onChange={(e) =>
                setPatientPhone(
                  normalizeDigits(e.target.value)
                    .replace(/[^\d+\-\s]/g, '')
                    .slice(0, 20)
                )
              }
              placeholder="01xxxxxxxxx"
              className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-sm text-left font-mono tracking-wider text-slate-900 tabular-nums placeholder:text-right placeholder:font-sans placeholder:tracking-normal placeholder:text-slate-400 focus:outline-none focus:border-teal-700 disabled:bg-slate-100 disabled:text-slate-500"
            />
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="room-patient-national-id"
                className="flex items-center gap-1.5 text-xs font-semibold text-slate-700"
              >
                <CreditCard className="w-3.5 h-3.5 text-teal-700" aria-hidden="true" />
                <span>رقم البطاقة (14 رقم)</span>
              </label>
              <span
                className={`text-[11px] font-semibold tabular-nums ${
                  nationalId.length === 14 ? 'text-teal-700' : 'text-slate-500'
                }`}
              >
                {nationalId.length}/14
              </span>
            </div>
            <input
              id="room-patient-national-id"
              type="text"
              dir="ltr"
              inputMode="numeric"
              required
              maxLength={14}
              disabled={room.isLocked || saving}
              value={nationalId}
              onChange={(e) =>
                setNationalId(normalizeDigits(e.target.value).replace(/\D/g, '').slice(0, 14))
              }
              placeholder="14 رقماً للرقم القومي"
              className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-sm text-left font-mono tracking-wider text-slate-900 tabular-nums placeholder:text-right placeholder:font-sans placeholder:tracking-normal placeholder:text-slate-400 focus:outline-none focus:border-teal-700 disabled:bg-slate-100 disabled:text-slate-500"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            <div className="space-y-1.5">
              <label
                htmlFor="room-patient-profession"
                className="block text-xs font-semibold text-slate-700"
              >
                المهنة <span className="text-[11px] font-normal text-slate-400">(اختياري)</span>
              </label>
              <input
                id="room-patient-profession"
                type="text"
                maxLength={120}
                disabled={room.isLocked || saving}
                value={profession}
                onChange={(e) => setProfession(e.target.value)}
                placeholder="مثال: موظف / طالب"
                className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-teal-700 disabled:bg-slate-100 disabled:text-slate-500"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="room-treating-doctor"
                className="block text-xs font-semibold text-slate-700"
              >
                الطبيب المعالج <span className="text-[11px] font-normal text-slate-400">(اختياري)</span>
              </label>
              <input
                id="room-treating-doctor"
                type="text"
                maxLength={120}
                disabled={room.isLocked || saving}
                value={treatingDoctor}
                onChange={(e) => setTreatingDoctor(e.target.value)}
                placeholder="د. ..."
                className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-teal-700 disabled:bg-slate-100 disabled:text-slate-500"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="room-doctor-phone"
                className="block text-xs font-semibold text-slate-700"
              >
                تليفون الطبيب <span className="text-[11px] font-normal text-slate-400">(اختياري)</span>
              </label>
              <input
                id="room-doctor-phone"
                type="tel"
                dir="ltr"
                inputMode="tel"
                maxLength={40}
                disabled={room.isLocked || saving}
                value={doctorPhone}
                onChange={(e) =>
                  setDoctorPhone(
                    normalizeDigits(e.target.value)
                      .replace(/[^\d+\-\s]/g, '')
                      .slice(0, 40)
                  )
                }
                placeholder="01xxxxxxxxx"
                className="w-full bg-white border border-slate-300 rounded-lg px-3 py-2 text-sm text-left font-mono tracking-wider text-slate-900 tabular-nums placeholder:text-right placeholder:font-sans placeholder:tracking-normal placeholder:text-slate-400 focus:outline-none focus:border-teal-700 disabled:bg-slate-100 disabled:text-slate-500"
              />
            </div>
          </div>

          {!room.isLocked && (
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-700 leading-relaxed">
              يتم السداد وتأكيد الدفع للغرفة حصرياً من خلال شاشة{' '}
              <strong className="text-teal-800">الحسابات والخزنة</strong> وتظهر حالة التأكيد هنا
              تلقائياً.
            </div>
          )}

          {/* Actions */}
          <div className="pt-3 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2.5">
            <div>
              {hasExistingPatient && !room.isLocked && (
                confirmClear ? (
                  <div className="inline-flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => void handleConfirmClear()}
                      className="px-3 py-2 text-xs font-semibold text-white bg-rose-700 hover:bg-rose-800 rounded-lg cursor-pointer disabled:opacity-60"
                    >
                      تأكيد الإخلاء
                    </button>
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => setConfirmClear(false)}
                      className="px-2.5 py-2 text-xs text-slate-600 hover:text-slate-900 cursor-pointer"
                    >
                      تراجع
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => setConfirmClear(true)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-200 rounded-lg cursor-pointer disabled:opacity-60"
                  >
                    <UserMinus className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>إخلاء الغرفة</span>
                  </button>
                )
              )}
            </div>

            <div className="flex items-center gap-2 mr-auto">
              <button
                type="button"
                disabled={saving}
                onClick={onClose}
                className="px-4 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="submit"
                disabled={room.isLocked || saving}
                className="inline-flex items-center gap-1.5 px-5 py-2 text-xs sm:text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <Save className="w-4 h-4" aria-hidden="true" />
                <span>{saving ? 'جاري الحفظ...' : 'حفظ'}</span>
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
