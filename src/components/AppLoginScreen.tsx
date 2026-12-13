import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  CalendarDays,
  Clock,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  QrCode,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import type {
  AuthActor,
  PublicEditorOption,
  PublicStationConfiguredMap,
  StationRole,
} from '../types.ts';
import { formatIsoDateArabic, getCairoTodayIso } from '../utils/dates.ts';
import { getPublicBookingUrl } from '../utils/portalUrl.ts';
import { parseJsonResponseSafe } from '../utils/safeFetch.ts';

import { DEFAULT_CENTER_LOGO } from '../data/clinics.ts';

interface AppLoginScreenProps {
  centerName: string;
  logoUrl?: string;
  configured: boolean;
  initialStation?: StationRole;
  stationConfigured?: PublicStationConfiguredMap;
  onAuthenticated: (token: string, managedByEnv: boolean, actor?: AuthActor) => void;
}

const STATION_OPTIONS: { id: 'doctor' | 'lab' | 'accounting' | 'inventory'; label: string }[] = [
  { id: 'doctor', label: 'الطبيب' },
  { id: 'lab', label: 'المعمل' },
  { id: 'accounting', label: 'الحسابات' },
  { id: 'inventory', label: 'المخزن' },
];

const EXTERIOR_BG_SRC =
  '/assets/aistudio/1b091a7d-9daa-482e-95eb-d4c0b5216cc9-1024x1024_670da279.webp';

function formatCairoClockParts(date: Date): { time: string; period: string } {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Africa/Cairo',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: true,
  }).formatToParts(date);
  const hour = parts.find((p) => p.type === 'hour')?.value ?? '12';
  const minute = parts.find((p) => p.type === 'minute')?.value ?? '00';
  const second = parts.find((p) => p.type === 'second')?.value ?? '00';
  const dayPeriod = parts.find((p) => p.type === 'dayPeriod')?.value ?? '';
  return {
    time: `${hour}:${minute}:${second}`,
    period: dayPeriod.toUpperCase() === 'AM' ? 'ص' : 'م',
  };
}

export function AppLoginScreen({
  centerName,
  logoUrl,
  configured,
  initialStation = 'admin',
  stationConfigured,
  onAuthenticated,
}: AppLoginScreenProps) {
  const effectiveLogo = logoUrl || DEFAULT_CENTER_LOGO;
  const [bgFailed, setBgFailed] = useState(false);
  const [loginMode, setLoginMode] = useState<'admin' | 'editor'>('admin');
  const [stationRole, setStationRole] = useState<StationRole>(() =>
    initialStation === 'doctor' ||
    initialStation === 'lab' ||
    initialStation === 'accounting' ||
    initialStation === 'inventory'
      ? initialStation
      : 'admin'
  );
  const [editors, setEditors] = useState<PublicEditorOption[]>([]);
  const [loadingEditors, setLoadingEditors] = useState(false);
  const [selectedEditorId, setSelectedEditorId] = useState('');
  const [passcode, setPasscode] = useState('');
  const [confirmPasscode, setConfirmPasscode] = useState('');
  const [showPasscode, setShowPasscode] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [now, setNow] = useState<Date>(() => new Date());

  useEffect(() => {
    const timer = window.setInterval(() => {
      setNow(new Date());
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  const currentDateLabel = formatIsoDateArabic(getCairoTodayIso(now));
  const currentTimeParts = formatCairoClockParts(now);

  const [liveStationConfigured, setLiveStationConfigured] = useState<
    PublicStationConfiguredMap | undefined
  >(stationConfigured);

  useEffect(() => {
    setLiveStationConfigured(stationConfigured);
  }, [stationConfigured]);

  useEffect(() => {
    if (!configured) return;
    let active = true;
    fetch('/api/auth/status', { cache: 'no-store', credentials: 'same-origin' })
      .then((res) => (res.ok ? res.json() : null))
      .catch(() => null)
      .then((data: { stationConfigured?: PublicStationConfiguredMap } | null) => {
        if (!active || !data?.stationConfigured) return;
        setLiveStationConfigured(data.stationConfigured);
      });
    return () => {
      active = false;
    };
  }, [configured]);

  const effectiveStationConfigured = liveStationConfigured ?? stationConfigured;

  useEffect(() => {
    if (!configured) return;
    let active = true;
    setLoadingEditors(true);
    fetch('/api/auth/editors', { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .catch(() => null)
      .then((data: { editors?: PublicEditorOption[] } | null) => {
        if (!active || !data?.editors) return;
        setEditors(data.editors);
        if (data.editors.length > 0) {
          setSelectedEditorId((prev) =>
            data.editors!.some((e) => e.id === prev) ? prev : data.editors![0].id
          );
        }
      })
      .finally(() => {
        if (active) setLoadingEditors(false);
      });

    return () => {
      active = false;
    };
  }, [configured]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg('');

    const cleanPass = passcode.trim();
    if (!cleanPass) {
      setErrorMsg('يرجى إدخال الرقم السري.');
      return;
    }

    if (configured && loginMode === 'editor' && !selectedEditorId) {
      setErrorMsg('يرجى اختيار اسم موظف الاستقبال أولاً.');
      return;
    }

    if (!configured) {
      if (cleanPass.length < 4) {
        setErrorMsg('يرجى اختيار رقم سري لا يقل عن 4 أرقام أو أحرف.');
        return;
      }
      if (confirmPasscode.trim() !== cleanPass) {
        setErrorMsg('الرقم السري وتأكيده غير متطابقين.');
        return;
      }
    }

    setSubmitting(true);
    try {
      const endpoint = configured ? '/api/auth/login' : '/api/auth/setup';
      const bodyPayload = !configured
        ? { passcode: cleanPass, confirmPasscode: confirmPasscode.trim() }
        : loginMode === 'editor'
        ? { mode: 'editor', editorId: selectedEditorId, stationRole, passcode: cleanPass }
        : {
            mode: stationRole === 'admin' ? 'admin' : 'station',
            stationRole,
            passcode: cleanPass,
          };

      const res = await fetch(endpoint, {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
        },
        body: JSON.stringify(bodyPayload),
      });

      const parsed = await parseJsonResponseSafe<{
        token?: string;
        managedByEnv?: boolean;
        actor?: AuthActor;
        error?: string;
      }>(res, 'تعذر التحقق من الرقم السري.');

      if (!parsed.ok || !parsed.data?.token) {
        throw new Error(parsed.errorMessage || 'تعذر التحقق من الرقم السري.');
      }

      onAuthenticated(parsed.data.token, Boolean(parsed.data.managedByEnv), parsed.data.actor);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'حدث خطأ أثناء تسجيل الدخول.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="relative min-h-screen w-full flex flex-col justify-start overflow-hidden bg-gradient-to-br from-slate-900 via-teal-950 to-slate-900">
      {!bgFailed && (
        <img
          src={EXTERIOR_BG_SRC}
          alt={`الفريق الطبي في ${centerName}`}
          referrerPolicy="no-referrer"
          onError={() => setBgFailed(true)}
          className="absolute inset-0 w-full h-full object-cover object-top"
        />
      )}

      <div
        aria-hidden="true"
        className="absolute inset-0 bg-gradient-to-b from-slate-950/80 via-slate-950/35 to-slate-950/50"
      />
      <div
        aria-hidden="true"
        className="absolute inset-0 bg-gradient-to-l from-slate-950/55 via-slate-950/25 to-slate-950/30"
      />

      <div className="relative z-10 w-full px-4 sm:px-6 lg:px-8 pt-3 sm:pt-4 flex justify-end">
        <div className="inline-flex flex-wrap items-center gap-x-2.5 gap-y-1 px-3 py-1.5 rounded-lg bg-white/10 border border-white/20 backdrop-blur-sm text-xs text-slate-100">
          <span className="inline-flex items-center gap-1.5 font-medium whitespace-nowrap">
            <CalendarDays className="w-3.5 h-3.5 text-teal-300 shrink-0" aria-hidden="true" />
            <span>{currentDateLabel}</span>
          </span>
          <span aria-hidden="true" className="text-white/30">|</span>
          <span className="inline-flex items-center gap-1.5 font-semibold text-white whitespace-nowrap">
            <Clock className="w-3.5 h-3.5 text-teal-300 shrink-0" aria-hidden="true" />
            <span dir="ltr" className="font-mono tabular-nums">
              {currentTimeParts.time}
            </span>
            <span>{currentTimeParts.period}</span>
          </span>
        </div>
      </div>

      <div className="relative z-10 w-full max-w-6xl mx-auto flex-1 flex items-stretch px-4 sm:px-6 lg:px-8 pt-3 sm:pt-4 pb-4">
        <div className="w-full grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-start">
          {/* Welcome & Identity — Pinned at Top Above the Image Subject */}
          <div className="lg:col-span-7 text-white space-y-2.5 sm:space-y-3 pt-1">
            <div className="flex items-center gap-2.5">
              <img
                src={effectiveLogo}
                onError={(e) => {
                  e.currentTarget.src = DEFAULT_CENTER_LOGO;
                }}
                alt={`شعار ${centerName}`}
                className="w-10 h-10 rounded-xl object-contain bg-white p-1 shadow-sm shrink-0"
              />
              <p className="text-sm sm:text-base font-semibold text-teal-300 tracking-wide">
                {centerName}
              </p>
            </div>

            <h1
              className="font-display font-extrabold leading-snug text-white sm:whitespace-nowrap"
              style={{ fontSize: 'clamp(1rem, 1.55vw, 1.45rem)' }}
            >
              منظومة إدارة وحجز مواعيد العيادات الطبية
            </h1>

            <p className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs sm:text-sm font-medium text-slate-100">
              <span>مسئول تكنولوجيا المعلومات: م . محمد راشد</span>
              <span aria-hidden="true" className="text-white/40">|</span>
              <span dir="ltr" className="font-mono font-semibold text-teal-300 tabular-nums">
                01284833995 - 01018883648
              </span>
            </p>

            <div className="pt-0.5">
              <a
                href={getPublicBookingUrl('/?mode=book')}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-2 px-3.5 py-2 text-xs sm:text-sm font-medium text-white bg-white/10 hover:bg-white/20 border border-white/25 rounded-lg backdrop-blur-sm transition-colors whitespace-nowrap"
              >
                <QrCode className="w-4 h-4 text-teal-300" aria-hidden="true" />
                <span>الانتقال لبوابة حجز المرضى المباشرة</span>
                <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
              </a>
            </div>
          </div>

          {/* Passcode Login / Setup Card */}
          <div className="lg:col-span-5 flex lg:justify-end lg:self-center">
            <div className="w-full max-w-md bg-slate-950/30 backdrop-blur-sm border border-white/25 rounded-xl shadow-2xl p-6 sm:p-8 space-y-5 text-white">
              <div className="pb-4 border-b border-white/20 flex items-start gap-3">
                <img
                  src={effectiveLogo}
                  onError={(e) => {
                    e.currentTarget.src = DEFAULT_CENTER_LOGO;
                  }}
                  alt={`شعار ${centerName}`}
                  className="w-11 h-11 rounded-lg object-contain bg-white/90 border border-white/30 p-0.5 shrink-0"
                />
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-1.5">
                    {configured ? (
                      <Lock className="w-4 h-4 text-teal-300 shrink-0" aria-hidden="true" />
                    ) : (
                      <KeyRound className="w-4 h-4 text-teal-300 shrink-0" aria-hidden="true" />
                    )}
                    <h2 className="font-display text-lg sm:text-xl font-bold text-white">
                      {!configured
                        ? 'تعيين الرقم السري للبرنامج لأول مرة'
                        : loginMode === 'editor'
                        ? 'دخول الاستقبال بالرقم السري'
                        : stationRole === 'doctor'
                        ? 'دخول جهاز الطبيب'
                        : stationRole === 'lab'
                        ? 'دخول جهاز المعمل'
                        : stationRole === 'accounting'
                        ? 'دخول جهاز الحسابات'
                        : stationRole === 'inventory'
                        ? 'دخول جهاز المخزن'
                        : 'دخول الإدارة بالرقم السري'}
                    </h2>
                  </div>
                  <p className="text-xs text-slate-200 mt-1 leading-relaxed">
                    {!configured
                      ? 'اختر رقماً سرياً لا يقل عن 4 أرقام أو أحرف لحماية لوحة إدارة العيادات وحجوزات المرضى.'
                      : loginMode === 'editor'
                      ? 'اختر اسم موظف الاستقبال وأدخل رقمه السري ليتم تسجيل كل الحجوزات والتعديلات باسمه.'
                      : stationRole === 'doctor' ||
                        stationRole === 'lab' ||
                        stationRole === 'accounting' ||
                        stationRole === 'inventory'
                      ? effectiveStationConfigured?.[stationRole]
                        ? `أدخل الرقم السري الخاص بـ${
                            stationRole === 'doctor'
                              ? 'جهاز الطبيب'
                              : stationRole === 'lab'
                              ? 'جهاز المعمل'
                              : stationRole === 'accounting'
                              ? 'جهاز الحسابات'
                              : 'جهاز المخزن'
                          } لفتح شاشة المحطة مباشرة (أو الرقم السري الرئيسي).`
                        : `لم يتم تعيين رقم سري مستقل لـ${
                            stationRole === 'doctor'
                              ? 'جهاز الطبيب'
                              : stationRole === 'lab'
                              ? 'جهاز المعمل'
                              : stationRole === 'accounting'
                              ? 'جهاز الحسابات'
                              : 'جهاز المخزن'
                          } بعد — يمكنك الدخول بالرقم السري الرئيسي وتعيين رقم مستقل لها من الإعدادات.`
                      : 'أدخل الرقم السري للمتابعة. يتم حفظ الجلسة تلقائياً بعد أول دخول.'}
                  </p>
                </div>
              </div>

              {configured && (
                <div className="space-y-2.5">
                  <div
                    role="tablist"
                    aria-label="نوع الدخول"
                    className="grid grid-cols-2 gap-1 p-1 bg-white/10 border border-white/15 rounded-lg"
                  >
                    <button
                      type="button"
                      role="tab"
                      aria-selected={loginMode === 'admin'}
                      onClick={() => {
                        setLoginMode('admin');
                        setStationRole('admin');
                        setErrorMsg('');
                      }}
                      className={`inline-flex items-center justify-center gap-1.5 py-2 px-3 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                        loginMode === 'admin'
                          ? 'bg-white/25 text-white shadow-xs'
                          : 'text-slate-200 hover:text-white'
                      }`}
                    >
                      <ShieldCheck className="w-3.5 h-3.5 text-teal-300" aria-hidden="true" />
                      <span>دخول الإدارة</span>
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={loginMode === 'editor'}
                      onClick={() => {
                        setLoginMode('editor');
                        setErrorMsg('');
                      }}
                      className={`inline-flex items-center justify-center gap-1.5 py-2 px-3 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                        loginMode === 'editor'
                          ? 'bg-white/25 text-white shadow-xs'
                          : 'text-slate-200 hover:text-white'
                      }`}
                    >
                      <UserCheck className="w-3.5 h-3.5 text-teal-300" aria-hidden="true" />
                      <span>دخول الاستقبال</span>
                    </button>
                  </div>

                  {loginMode !== 'editor' && (
                    <div className="space-y-1">
                      <span className="block text-[11px] font-medium text-slate-200">
                        تحديد شاشة الدخول:
                      </span>
                      <div
                        role="radiogroup"
                        aria-label="تحديد شاشة الدخول"
                        className="grid grid-cols-4 gap-1.5 p-1 bg-white/10 border border-white/15 rounded-lg"
                      >
                        {STATION_OPTIONS.map((opt) => (
                          <button
                            key={opt.id}
                            type="button"
                            role="radio"
                            aria-checked={stationRole === opt.id}
                            onClick={() => {
                              setStationRole((prev) => (prev === opt.id ? 'admin' : opt.id));
                              setErrorMsg('');
                            }}
                            className={`py-2 px-2 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                              stationRole === opt.id
                                ? 'bg-teal-600 text-white shadow-xs'
                                : 'text-slate-200 hover:text-white'
                            }`}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {errorMsg && (
                <div
                  role="alert"
                  className="p-3 rounded-lg bg-rose-950/75 border border-rose-400/50 text-xs text-rose-100 font-medium"
                >
                  {errorMsg}
                </div>
              )}

              <form onSubmit={handleSubmit} noValidate className="space-y-4">
                {configured && loginMode === 'editor' && (
                  <div className="space-y-1.5">
                    <label
                      htmlFor="login-editor-select"
                      className="block text-xs font-semibold text-slate-100"
                    >
                      اسم موظف الاستقبال
                    </label>
                    {loadingEditors ? (
                      <div className="w-full bg-white/10 border border-white/25 rounded-lg px-3.5 py-2.5 text-xs text-slate-200">
                        جاري تحميل قائمة موظفي الاستقبال...
                      </div>
                    ) : editors.length === 0 ? (
                      <div className="w-full bg-amber-950/70 border border-amber-400/40 rounded-lg px-3.5 py-2.5 text-xs text-amber-100 leading-relaxed">
                        لا يوجد موظفو استقبال مسجلون حالياً. ادخل بحساب الإدارة ثم أضفهم من{' '}
                        <strong>الإعدادات ← المحررين والاستقبال</strong>.
                      </div>
                    ) : (
                      <select
                        id="login-editor-select"
                        value={selectedEditorId}
                        onChange={(e) => setSelectedEditorId(e.target.value)}
                        className="w-full bg-white/15 border border-white/30 rounded-lg px-3.5 py-2.5 text-sm font-semibold text-white focus:outline-none focus:border-teal-300 focus:ring-1 focus:ring-teal-300"
                      >
                        {editors.map((ed) => (
                          <option key={ed.id} value={ed.id} className="bg-slate-900 text-white">
                            {ed.name}
                            {ed.title ? ` (${ed.title})` : ''}
                          </option>
                        ))}
                      </select>
                    )}
                  </div>
                )}

                <div className="space-y-1.5">
                  <label
                    htmlFor="app-passcode-input"
                    className="block text-xs font-semibold text-slate-100"
                  >
                    {!configured
                      ? 'اختر الرقم السري الجديد'
                      : loginMode === 'editor'
                      ? 'الرقم السري للاستقبال'
                      : stationRole === 'doctor'
                      ? effectiveStationConfigured?.doctor
                        ? 'الرقم السري لجهاز الطبيب'
                        : 'الرقم السري للدخول'
                      : stationRole === 'lab'
                      ? effectiveStationConfigured?.lab
                        ? 'الرقم السري لجهاز المعمل'
                        : 'الرقم السري للدخول'
                      : stationRole === 'accounting'
                      ? effectiveStationConfigured?.accounting
                        ? 'الرقم السري لجهاز الحسابات'
                        : 'الرقم السري للدخول'
                      : stationRole === 'inventory'
                      ? effectiveStationConfigured?.inventory
                        ? 'الرقم السري لجهاز المخزن'
                        : 'الرقم السري للدخول'
                      : 'الرقم السري للدخول'}
                  </label>
                  <div className="relative">
                    <input
                      id="app-passcode-input"
                      type={showPasscode ? 'text' : 'password'}
                      dir="ltr"
                      autoFocus={loginMode === 'admin'}
                      autoComplete={configured ? 'current-password' : 'new-password'}
                      value={passcode}
                      onChange={(e) => setPasscode(e.target.value)}
                      placeholder="••••••"
                      className="w-full text-center tracking-widest bg-white/15 border border-white/30 rounded-lg pr-4 pl-10 py-3 text-base font-mono text-white placeholder:text-white/60 focus:outline-none focus:border-teal-300 focus:ring-1 focus:ring-teal-300"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPasscode((v) => !v)}
                      aria-label={showPasscode ? 'إخفاء الرقم السري' : 'إظهار الرقم السري'}
                      className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-200 hover:text-white cursor-pointer"
                    >
                      {showPasscode ? (
                        <EyeOff className="w-4 h-4" aria-hidden="true" />
                      ) : (
                        <Eye className="w-4 h-4" aria-hidden="true" />
                      )}
                    </button>
                  </div>
                </div>

                {!configured && (
                  <div className="space-y-1.5">
                    <label
                      htmlFor="app-passcode-confirm"
                      className="block text-xs font-semibold text-slate-100"
                    >
                      تأكيد الرقم السري
                    </label>
                    <input
                      id="app-passcode-confirm"
                      type={showPasscode ? 'text' : 'password'}
                      dir="ltr"
                      autoComplete="new-password"
                      value={confirmPasscode}
                      onChange={(e) => setConfirmPasscode(e.target.value)}
                      placeholder="••••••"
                      className="w-full text-center tracking-widest bg-white/15 border border-white/30 rounded-lg px-4 py-3 text-base font-mono text-white placeholder:text-white/60 focus:outline-none focus:border-teal-300 focus:ring-1 focus:ring-teal-300"
                    />
                  </div>
                )}

                <button
                  type="submit"
                  disabled={submitting || (configured && loginMode === 'editor' && editors.length === 0)}
                  className="w-full py-3.5 px-6 text-sm font-semibold text-white bg-teal-600/90 hover:bg-teal-500 border border-teal-400/30 disabled:bg-white/15 disabled:text-white/50 disabled:border-white/15 disabled:cursor-not-allowed rounded-lg transition-colors cursor-pointer whitespace-nowrap shadow-sm"
                >
                  {submitting
                    ? 'جاري التحقق...'
                    : !configured
                    ? 'حفظ الرقم السري والدخول'
                    : loginMode === 'editor'
                    ? 'دخول كاستقبال'
                    : 'دخول بالرقم السري'}
                </button>
              </form>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
