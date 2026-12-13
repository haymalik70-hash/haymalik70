import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Check,
  Copy,
  ExternalLink,
  FlaskConical,
  Laptop,
  Network,
  Package,
  QrCode,
  RefreshCw,
  Stethoscope,
  Wallet,
  Wifi,
  X,
} from 'lucide-react';
import QRCode from 'qrcode';
import type { ConnectedStationInfo, NetworkInfoResponse, StationRole } from '../types.ts';
import { formatCairoDateTimeArabic } from '../utils/dates.ts';
import { getStandaloneAppUrl, normalizeStandaloneOrigin } from '../utils/portalUrl.ts';

interface NetworkStationsModalProps {
  authToken: string | null;
  currentStation: StationRole;
  stationLocked?: boolean;
  connectedStations: ConnectedStationInfo[];
  onSwitchStation: (role: StationRole) => Promise<void>;
  onStationsSynced?: (stations: ConnectedStationInfo[]) => void;
  onClose: () => void;
}

function buildStationUrl(baseUrl: string, role?: Exclude<StationRole, 'admin'>): string {
  const clean = baseUrl.trim().replace(/\/+$/, '');
  if (!clean) {
    return role ? `/?station=${role}` : '/';
  }
  try {
    const parsed = new URL(clean);
    if (role) {
      parsed.searchParams.set('station', role);
    }
    if (!parsed.pathname || parsed.pathname === '/') {
      return `${parsed.origin}/${parsed.search}`;
    }
    return parsed.toString();
  } catch {
    if (!role) return clean;
    return clean.includes('?') ? `${clean}&station=${role}` : `${clean}?station=${role}`;
  }
}

const STATION_CARDS: {
  role: Exclude<StationRole, 'admin'>;
  title: string;
  subtitle: string;
  details: string;
  icon: 'doctor' | 'lab' | 'accounting' | 'inventory';
}[] = [
  {
    role: 'doctor',
    title: 'جهاز الطبيب (غرفة الكشف)',
    subtitle: 'الكشف الطبي ونداء المرضى',
    details: 'عرض دور المرضى المرتب والتاريخ المرضي، إرسال نداء المريض التالي للاستقبال، وإتمام الكشف.',
    icon: 'doctor',
  },
  {
    role: 'lab',
    title: 'جهاز المعمل (التحاليل الطبية)',
    subtitle: 'استقبال طلبات التحاليل والنتائج',
    details: 'متابعة طلبات التحاليل المسجلة، استلام تأكيدات الدفع من الحسابات، وإعداد وتسليم النتائج.',
    icon: 'lab',
  },
  {
    role: 'accounting',
    title: 'جهاز الحسابات (الخزينة)',
    subtitle: 'التحصيل والإيرادات والمصروفات',
    details: 'متابعة إيرادات اليوم والخزنة والمصروفات، تسجيل وتعديل المبالغ المدفوعة، وتصدير كشوف الحسابات.',
    icon: 'accounting',
  },
  {
    role: 'inventory',
    title: 'جهاز المخزن (المستلزمات الطبية)',
    subtitle: 'المخزون وحركة الصرف والتوريد',
    details: 'متابعة أرصدة المستلزمات والأدوية والتعقيم وتنبيهات النواقص وتواريخ الصلاحية لحظياً.',
    icon: 'inventory',
  },
];

export function NetworkStationsModal({
  authToken,
  currentStation,
  stationLocked = false,
  connectedStations,
  onSwitchStation,
  onStationsSynced,
  onClose,
}: NetworkStationsModalProps) {
  const [networkInfo, setNetworkInfo] = useState<NetworkInfoResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [baseUrlInput, setBaseUrlInput] = useState(() => getStandaloneAppUrl('/'));
  const [copiedRole, setCopiedRole] = useState<string | null>(null);
  const [qrRole, setQrRole] = useState<'main' | Exclude<StationRole, 'admin'> | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState('');
  const [switchingRole, setSwitchingRole] = useState<StationRole | null>(null);

  const customLoginUrl = useMemo(() => {
    const serverUrl = networkInfo?.customLoginUrl?.trim() ?? '';
    return serverUrl ? normalizeStandaloneOrigin(serverUrl) : getStandaloneAppUrl('/');
  }, [networkInfo?.customLoginUrl]);

  const fetchNetworkInfo = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await fetch('/api/network/info', {
        cache: 'no-store',
        credentials: 'same-origin',
        headers: authToken ? { Authorization: `Bearer ${authToken}` } : {},
      });
      const data = (await res.json()) as NetworkInfoResponse & { error?: string };
      if (!res.ok) {
        throw new Error(data.error || 'تعذر تحميل بيانات الشبكة الداخلية.');
      }
      setNetworkInfo(data);
      onStationsSynced?.(data.connectedStations ?? []);

      // If browser is currently on localhost/127.0.0.1 and a LAN IP exists, prefill LAN URL
      if (typeof window !== 'undefined') {
        const host = window.location.hostname;
        const isLoopback = host === 'localhost' || host === '127.0.0.1';
        if (isLoopback && data.localUrls?.length > 0) {
          setBaseUrlInput(data.localUrls[0].url);
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذر قراءة إعدادات الشبكة.');
    } finally {
      setLoading(false);
    }
  }, [authToken, onStationsSynced]);

  useEffect(() => {
    void fetchNetworkInfo();
  }, [fetchNetworkInfo]);

  const normalizedBaseUrl = useMemo(() => {
    const clean = baseUrlInput.trim().replace(/\/+$/, '');
    if (clean) return clean;
    return typeof window !== 'undefined' ? window.location.origin : '';
  }, [baseUrlInput]);

  useEffect(() => {
    if (!qrRole || !normalizedBaseUrl) {
      setQrDataUrl('');
      return;
    }
    let active = true;
    const url =
      qrRole === 'main' ? customLoginUrl : buildStationUrl(normalizedBaseUrl, qrRole);
    QRCode.toDataURL(url, {
      margin: 1,
      width: 240,
      color: { dark: '#0f172a', light: '#ffffff' },
    })
      .then((dataUrl) => {
        if (active) setQrDataUrl(dataUrl);
      })
      .catch(() => {
        if (active) setQrDataUrl('');
      });
    return () => {
      active = false;
    };
  }, [qrRole, normalizedBaseUrl, customLoginUrl]);

  async function handleCopyUrl(role: string, url: string) {
    try {
      await navigator.clipboard.writeText(url);
      setCopiedRole(role);
      window.setTimeout(() => setCopiedRole((prev) => (prev === role ? null : prev)), 2000);
    } catch {
      // Ignore clipboard failure
    }
  }

  async function handleSwitch(role: StationRole) {
    setSwitchingRole(role);
    try {
      await onSwitchStation(role);
    } finally {
      setSwitchingRole(null);
    }
  }

  const liveStations = connectedStations.length > 0 ? connectedStations : (networkInfo?.connectedStations ?? []);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="network-stations-title"
      className="fixed inset-0 z-[60] bg-slate-950/55 flex items-center justify-center p-4"
    >
      <div className="bg-white border border-slate-200 rounded-xl max-w-4xl w-full max-h-[90vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-200 flex items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="p-2 rounded-lg bg-teal-50 text-teal-700 shrink-0">
              <Network className="w-5 h-5" aria-hidden="true" />
            </div>
            <div>
              <h2 id="network-stations-title" className="font-display text-lg font-bold text-slate-900">
                الشبكة الداخلية للعيادة وربط الأجهزة
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                ربط أجهزة الطبيب والحسابات والمخزن والإدارة على نفس الشبكة المحلية مع مزامنة فورية لحظياً
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق نافذة الشبكة"
            className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="p-6 overflow-y-auto space-y-6">
          {error && (
            <div role="alert" className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800">
              {error}
            </div>
          )}

          {/* Current Device Station Info */}
          <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-xs sm:text-sm">
              <Laptop className="w-4 h-4 text-teal-700 shrink-0" aria-hidden="true" />
              <span className="font-bold text-slate-900">وضع هذا الجهاز الحالي:</span>
              <span className="font-bold text-teal-800">
                {currentStation === 'secretary'
                  ? 'جهاز السكرتيرة'
                  : currentStation === 'doctor'
                  ? 'جهاز الطبيب'
                  : currentStation === 'lab'
                  ? 'جهاز المعمل'
                  : currentStation === 'accounting'
                  ? 'جهاز الحسابات'
                  : currentStation === 'inventory'
                  ? 'جهاز المخزن'
                  : 'الإدارة'}
              </span>
            </div>
            <p className="text-xs font-medium text-slate-600">
              {stationLocked
                ? 'هذا الجهاز مقيد برقم سري مستقل من شاشة الدخول الرئيسية.'
                : 'لفتح شاشات الطبيب أو المعمل أو الحسابات أو المخزن، يتم الدخول مباشرة من شاشة تسجيل الدخول الرئيسية.'}
            </p>
          </div>

          {/* Custom Domain Login Link */}
          <div className="p-4 bg-teal-50/70 border border-teal-200 rounded-xl space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-xs sm:text-sm font-bold text-slate-900">
                  رابط الويب المستقل للبرنامج (خارج AI Studio)
                </h3>
                <p className="text-[11px] text-slate-600 mt-0.5">
                  رابط ويب مستقل يعمل مباشرة على أي متصفح أو هاتف دون الدخول عبر واجهة AI Studio.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setBaseUrlInput(customLoginUrl)}
                className="px-3 py-1.5 text-xs font-semibold text-teal-900 bg-white hover:bg-teal-100 border border-teal-300 rounded-lg cursor-pointer whitespace-nowrap"
              >
                اعتماد الرابط لجميع الأجهزة
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                readOnly
                dir="ltr"
                value={customLoginUrl}
                onFocus={(e) => e.currentTarget.select()}
                aria-label="رابط الويب المستقل للبرنامج"
                className="flex-1 min-w-[230px] bg-white border border-teal-300 rounded-lg px-3 py-2 text-xs sm:text-sm font-mono text-slate-900"
              />
              <button
                type="button"
                onClick={() => void handleCopyUrl('main', customLoginUrl)}
                className="inline-flex items-center gap-1 px-3 py-2 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg cursor-pointer whitespace-nowrap"
              >
                {copiedRole === 'main' ? (
                  <>
                    <Check className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>تم النسخ</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>نسخ الرابط</span>
                  </>
                )}
              </button>
              <a
                href={customLoginUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 px-3 py-2 text-xs font-medium text-slate-800 bg-white hover:bg-slate-100 border border-slate-300 rounded-lg whitespace-nowrap"
              >
                <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                <span>فتح</span>
              </a>
              <button
                type="button"
                onClick={() => setQrRole(qrRole === 'main' ? null : 'main')}
                className="inline-flex items-center gap-1 px-3 py-2 text-xs font-medium text-teal-900 bg-white hover:bg-teal-100 border border-teal-300 rounded-lg cursor-pointer whitespace-nowrap"
              >
                <QrCode className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{qrRole === 'main' ? 'إخفاء QR' : 'باركود'}</span>
              </button>
            </div>

            {qrRole === 'main' && qrDataUrl && (
              <div className="pt-2 flex justify-center">
                <img
                  src={qrDataUrl}
                  alt="رمز QR للربط الرئيسي"
                  className="w-36 h-36 bg-white p-1.5 rounded-lg border border-teal-200 object-contain"
                />
              </div>
            )}
          </div>

          {/* LAN Base Address */}
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label htmlFor="lan-base-url" className="text-xs sm:text-sm font-bold text-slate-900 flex items-center gap-1.5">
                <Wifi className="w-4 h-4 text-teal-700" aria-hidden="true" />
                <span>عنوان السيرفر على الشبكة الداخلية بالعيادة (LAN)</span>
              </label>
              <button
                type="button"
                disabled={loading}
                onClick={() => void fetchNetworkInfo()}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
                <span>تحديث الشبكة</span>
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <input
                id="lan-base-url"
                type="text"
                dir="ltr"
                value={baseUrlInput}
                onChange={(e) => setBaseUrlInput(e.target.value)}
                placeholder="https://clinic.example.com"
                className="flex-1 min-w-[240px] bg-white border border-slate-300 rounded-lg px-3.5 py-2 text-xs sm:text-sm font-mono text-slate-900 focus:outline-none focus:border-teal-700"
              />
              {typeof window !== 'undefined' && (
                <button
                  type="button"
                  onClick={() => setBaseUrlInput(getStandaloneAppUrl('/'))}
                  className="px-3 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer whitespace-nowrap"
                >
                  استخدام رابط الويب المستقل
                </button>
              )}
              <button
                type="button"
                onClick={() => setBaseUrlInput(customLoginUrl)}
                className="px-3 py-2 text-xs font-medium text-teal-800 bg-teal-50 hover:bg-teal-100 rounded-lg cursor-pointer whitespace-nowrap"
              >
                الرابط الرئيسي
              </button>
            </div>

            {networkInfo && networkInfo.localUrls.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="text-slate-500">عناوين الشبكة المكتشفة على هذا الجهاز:</span>
                {networkInfo.localUrls.map((item) => (
                  <button
                    key={item.url}
                    type="button"
                    onClick={() => setBaseUrlInput(`${item.url}/Dashboard/Login`)}
                    className={`px-2.5 py-1 rounded-md font-mono border transition-colors cursor-pointer ${
                      normalizedBaseUrl === `${item.url}/Dashboard/Login` || normalizedBaseUrl === item.url
                        ? 'bg-teal-50 border-teal-600 text-teal-900 font-semibold'
                        : 'bg-white border-slate-300 text-slate-700 hover:border-slate-400'
                    }`}
                  >
                    {item.url} ({item.interfaceName})
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* 3 Station Connection Cards */}
          <div className="space-y-3">
            <h3 className="text-sm font-bold text-slate-900">روابط ربط أجهزة العيادة</h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {STATION_CARDS.map((card) => {
                const stationUrl = buildStationUrl(normalizedBaseUrl, card.role);
                const isCopied = copiedRole === card.role;
                const isQrOpen = qrRole === card.role;
                const Icon =
                  card.icon === 'doctor'
                    ? Stethoscope
                    : card.icon === 'lab'
                    ? FlaskConical
                    : card.icon === 'accounting'
                    ? Wallet
                    : Package;

                return (
                  <div
                    key={card.role}
                    className="border border-slate-200 rounded-xl p-4 flex flex-col justify-between gap-3 bg-white"
                  >
                    <div className="space-y-2">
                      <div className="flex items-start gap-2.5">
                        <div className="p-2 rounded-lg bg-teal-50 text-teal-700 shrink-0">
                          <Icon className="w-4 h-4" aria-hidden="true" />
                        </div>
                        <div>
                          <h4 className="text-sm font-bold text-slate-900">{card.title}</h4>
                          <p className="text-[11px] font-medium text-teal-800">{card.subtitle}</p>
                        </div>
                      </div>
                      <p className="text-xs text-slate-600 leading-relaxed">{card.details}</p>
                    </div>

                    <div className="space-y-2 pt-2 border-t border-slate-100">
                      <input
                        type="text"
                        readOnly
                        dir="ltr"
                        value={stationUrl}
                        onFocus={(e) => e.currentTarget.select()}
                        aria-label={`رابط ${card.title}`}
                        className="w-full bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 text-[11px] font-mono text-slate-700"
                      />

                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => void handleCopyUrl(card.role, stationUrl)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-md cursor-pointer"
                        >
                          {isCopied ? (
                            <>
                              <Check className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>تم النسخ</span>
                            </>
                          ) : (
                            <>
                              <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                              <span>نسخ</span>
                            </>
                          )}
                        </button>

                        <a
                          href={stationUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-800 bg-slate-100 hover:bg-slate-200 rounded-md"
                        >
                          <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>فتح</span>
                        </a>

                        <button
                          type="button"
                          onClick={() => setQrRole(isQrOpen ? null : card.role)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-teal-800 bg-teal-50 hover:bg-teal-100 rounded-md cursor-pointer"
                        >
                          <QrCode className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>{isQrOpen ? 'إخفاء QR' : 'باركود'}</span>
                        </button>
                      </div>

                      {isQrOpen && qrDataUrl && (
                        <div className="pt-2 flex flex-col items-center">
                          <img
                            src={qrDataUrl}
                            alt={`رمز QR لـ ${card.title}`}
                            className="w-36 h-36 bg-white p-1.5 rounded-lg border border-slate-200 object-contain"
                          />
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Live Connected Devices on Network */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">
                الأجهزة المتصلة حالياً على الشبكة ({liveStations.length})
              </h3>
              {networkInfo?.hostname && (
                <span className="text-xs text-slate-500 font-mono" dir="ltr">
                  Host: {networkInfo.hostname}:{networkInfo.port}
                </span>
              )}
            </div>

            {liveStations.length === 0 ? (
              <div className="p-5 bg-slate-50 border border-slate-200 rounded-xl text-center text-xs text-slate-500">
                لا توجد أجهزة أخرى متصلة الآن. افتح أحد روابط المحطات على جهاز آخر على الشبكة ليظهر هنا فوراً.
              </div>
            ) : (
              <div className="border border-slate-200 rounded-xl overflow-hidden">
                <table className="w-full text-right text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                    <tr>
                      <th className="py-2.5 px-3.5 font-semibold">المحطة / الدور</th>
                      <th className="py-2.5 px-3.5 font-semibold">المستخدم</th>
                      <th className="py-2.5 px-3.5 font-semibold">عنوان IP</th>
                      <th className="py-2.5 px-3.5 font-semibold">وقت الاتصال</th>
                      <th className="py-2.5 px-3.5 font-semibold">القناة</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {liveStations.map((st) => {
                      const dt = formatCairoDateTimeArabic(st.connectedAt);
                      return (
                        <tr key={st.connectionId} className="hover:bg-slate-50/70">
                          <td className="py-2.5 px-3.5 font-bold text-teal-800">{st.stationLabel}</td>
                          <td className="py-2.5 px-3.5 text-slate-900 font-medium">{st.actorName}</td>
                          <td className="py-2.5 px-3.5 font-mono text-slate-600 tabular-nums" dir="ltr">
                            {st.ip}
                          </td>
                          <td className="py-2.5 px-3.5 font-mono text-slate-600 tabular-nums" dir="ltr">
                            {dt?.shortTimeLabel ?? '—'}
                          </td>
                          <td className="py-2.5 px-3.5 font-mono text-slate-500 uppercase">
                            {st.transport}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Setup Guide */}
          <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-700 space-y-1.5 leading-relaxed">
            <p className="font-bold text-slate-900">إرشادات التشغيل المستقل عن AI Studio وعلى الشبكة الداخلية:</p>
            <p>1. للعمل الفوري خارج واجهة AI Studio: افتح أو انسخ <strong>رابط الويب المستقل للبرنامج</strong> أعلاه في متصفح Chrome أو Safari وثبّته كتطبيق مستقل على الجهاز.</p>
            <p>2. لتشغيل البرنامج على سيرفر خاص أو استضافة مستقلة تماماً (Node.js 22 أو Docker): نفّذ <span className="font-mono font-semibold" dir="ltr">npm run build && npm start</span> أو استخدم ملف <span className="font-mono font-semibold" dir="ltr">Dockerfile</span> المرفق مع ربط الدومين الخاص بكم عبر <span className="font-mono font-semibold" dir="ltr">PUBLIC_APP_URL</span>.</p>
            <p>3. على الشبكة المحلية بالعيادة: وصّل الأجهزة بنفس الشبكة وتأكد من فتح المنفذ <span className="font-mono font-semibold" dir="ltr">{networkInfo?.port ?? 3000}</span>، ثم استخدم عناوين الشبكة المكتشفة أعلاه لربط أجهزة الطبيب والحسابات والمخزن لحظياً.</p>
          </div>
        </div>

        {/* Footer */}
        <div className="px-6 py-3.5 border-t border-slate-200 bg-slate-50 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-semibold text-white bg-slate-900 hover:bg-slate-800 rounded-lg cursor-pointer"
          >
            إغلاق
          </button>
        </div>
      </div>
    </div>
  );
}
