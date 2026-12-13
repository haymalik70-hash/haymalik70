import { useState } from 'react';
import { Eye, EyeOff, KeyRound, Lock, X } from 'lucide-react';

import { DEFAULT_CENTER_LOGO } from '../data/clinics.ts';

interface SettingsPasscodeModalProps {
  centerName: string;
  logoUrl?: string;
  configured: boolean;
  authToken: string | null;
  onUnlocked: (settingsToken: string, managedByEnv: boolean) => void;
  onSessionExpired: () => void;
  onClose: () => void;
}

export function SettingsPasscodeModal({
  centerName,
  logoUrl,
  configured,
  authToken,
  onUnlocked,
  onSessionExpired,
  onClose,
}: SettingsPasscodeModalProps) {
  const [passcode, setPasscode] = useState('');
  const [confirmPasscode, setConfirmPasscode] = useState('');
  const [showPasscode, setShowPasscode] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg('');

    const cleanPass = passcode.trim();
    if (!cleanPass) {
      setErrorMsg('يرجى إدخال كلمة سر الإعدادات.');
      return;
    }

    if (!configured) {
      if (cleanPass.length < 4) {
        setErrorMsg('يرجى اختيار كلمة سر لا تقل عن 4 أرقام أو أحرف.');
        return;
      }
      if (confirmPasscode.trim() !== cleanPass) {
        setErrorMsg('كلمة السر وتأكيدها غير متطابقتين.');
        return;
      }
    }

    setSubmitting(true);
    try {
      const endpoint = configured ? '/api/settings-auth/verify' : '/api/settings-auth/setup';
      const bodyPayload = configured
        ? { passcode: cleanPass }
        : { passcode: cleanPass, confirmPasscode: confirmPasscode.trim() };

      const res = await fetch(endpoint, {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'Content-Type': 'application/json',
          'X-Requested-With': 'XMLHttpRequest',
          ...(authToken ? { Authorization: `Bearer ${authToken}` } : {}),
        },
        body: JSON.stringify(bodyPayload),
      });

      if (res.status === 401 && !configured) {
        onSessionExpired();
        return;
      }

      const data = (await res.json()) as {
        settingsToken?: string;
        managedByEnv?: boolean;
        error?: string;
      };

      if (res.status === 401 && data.error?.includes('أولاً للوصول')) {
        onSessionExpired();
        return;
      }

      if (!res.ok || !data.settingsToken) {
        throw new Error(data.error || 'تعذر التحقق من كلمة سر الإعدادات.');
      }

      onUnlocked(data.settingsToken, Boolean(data.managedByEnv));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'تعذر فتح الإعدادات.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-lock-title"
      className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4"
    >
      <div className="bg-white border border-slate-200 rounded-xl max-w-md w-full p-6 space-y-5 shadow-2xl">
        <div className="flex items-start justify-between gap-3 pb-4 border-b border-slate-200">
          <div className="flex items-center gap-3">
            <img
              src={logoUrl || DEFAULT_CENTER_LOGO}
              onError={(e) => {
                e.currentTarget.src = DEFAULT_CENTER_LOGO;
              }}
              alt={`شعار ${centerName}`}
              className="w-11 h-11 rounded-lg object-contain bg-white border border-slate-200 p-0.5 shrink-0"
            />
            <div>
              <h2 id="settings-lock-title" className="font-display text-lg font-bold text-slate-900">
                {configured ? 'كلمة سر أيقونة الإعدادات' : 'تعيين كلمة سر أيقونة الإعدادات'}
              </h2>
              <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">
                {configured
                  ? 'أدخل كلمة السر الخاصة بالإعدادات للوصول إلى إدارة العيادات والبيانات.'
                  : 'اختر كلمة سر مستقلة لأيقونة الإعدادات (4 أرقام أو أحرف على الأقل) لحمايتها.'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق"
            className="p-1.5 text-slate-400 hover:text-slate-700 rounded-lg cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {errorMsg && (
          <div
            role="alert"
            className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800 font-medium"
          >
            {errorMsg}
          </div>
        )}

        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          <div className="space-y-1.5">
            <label
              htmlFor="settings-passcode-input"
              className="flex items-center gap-1.5 text-xs font-semibold text-slate-700"
            >
              {configured ? (
                <Lock className="w-3.5 h-3.5 text-teal-700" aria-hidden="true" />
              ) : (
                <KeyRound className="w-3.5 h-3.5 text-teal-700" aria-hidden="true" />
              )}
              <span>{configured ? 'كلمة سر الإعدادات' : 'اختر كلمة سر الإعدادات'}</span>
            </label>
            <div className="relative">
              <input
                id="settings-passcode-input"
                type={showPasscode ? 'text' : 'password'}
                dir="ltr"
                autoFocus
                autoComplete={configured ? 'current-password' : 'new-password'}
                value={passcode}
                onChange={(e) => setPasscode(e.target.value)}
                placeholder="••••••"
                className="w-full text-center tracking-widest bg-white border border-slate-300 rounded-lg pr-4 pl-10 py-3 text-base font-mono text-slate-900 focus:outline-none focus:border-teal-700 focus:ring-1 focus:ring-teal-700"
              />
              <button
                type="button"
                onClick={() => setShowPasscode((v) => !v)}
                aria-label={showPasscode ? 'إخفاء كلمة السر' : 'إظهار كلمة السر'}
                className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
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
                htmlFor="settings-passcode-confirm"
                className="block text-xs font-semibold text-slate-700"
              >
                تأكيد كلمة سر الإعدادات
              </label>
              <input
                id="settings-passcode-confirm"
                type={showPasscode ? 'text' : 'password'}
                dir="ltr"
                autoComplete="new-password"
                value={confirmPasscode}
                onChange={(e) => setConfirmPasscode(e.target.value)}
                placeholder="••••••"
                className="w-full text-center tracking-widest bg-white border border-slate-300 rounded-lg px-4 py-3 text-base font-mono text-slate-900 focus:outline-none focus:border-teal-700 focus:ring-1 focus:ring-teal-700"
              />
            </div>
          )}

          <div className="pt-2 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2.5 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
            >
              إلغاء
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-5 py-2.5 text-xs sm:text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 disabled:bg-slate-300 rounded-lg transition-colors cursor-pointer"
            >
              {submitting
                ? 'جاري التحقق...'
                : configured
                ? 'فتح الإعدادات'
                : 'حفظ كلمة السر وفتح الإعدادات'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
