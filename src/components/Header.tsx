import { Lock, LockOpen, LogOut, Megaphone, Settings, UserCheck } from 'lucide-react';
import type { AuthActor, StationRole } from '../types.ts';
import { formatCairoDateTimeArabic } from '../utils/dates.ts';
import { MiniBookingQR } from './MiniBookingQR.tsx';

type HeaderActivePage =
  | 'home'
  | 'booking'
  | 'phone-lookup'
  | 'phone-cancel'
  | 'appointments'
  | 'complaints'
  | 'doctor-station'
  | 'accounting-station';

import { DEFAULT_CENTER_LOGO } from '../data/clinics.ts';

interface HeaderProps {
  centerName: string;
  logoUrl?: string;
  currentActor?: AuthActor | null;
  stationRole?: StationRole;
  stationLocked?: boolean;
  activePage?: HeaderActivePage;
  openInquiriesCount?: number;
  bookingPageLocked?: boolean;
  togglingBookingLock?: boolean;
  onToggleBookingLock?: () => void;
  onOpenHome?: () => void;
  onJumpToBooking: () => void;
  onJumpToPhoneLookup: () => void;
  onJumpToPhoneCancel?: () => void;
  onJumpToAppointments?: () => void;
  onJumpToComplaints?: () => void;
  onJumpToDoctorStation?: () => void;
  onJumpToAccountingStation?: () => void;
  onOpenNotices?: () => void;
  onOpenSettings: () => void;
  onOpenPublicLink?: () => void;
  onLockApp?: () => void;
}

function getStationLabel(stationRole?: StationRole): string {
  switch (stationRole) {
    case 'secretary':
      return 'السكرتيرة';
    case 'doctor':
      return 'الطبيب';
    case 'lab':
      return 'المعمل';
    case 'accounting':
      return 'الحسابات';
    case 'inventory':
      return 'المخزن';
    default:
      return '';
  }
}

export function Header({
  centerName,
  logoUrl,
  currentActor,
  stationRole = 'admin',
  stationLocked = false,
  activePage = 'home',
  openInquiriesCount = 0,
  bookingPageLocked = false,
  togglingBookingLock = false,
  onToggleBookingLock,
  onOpenHome,
  onJumpToBooking,
  onJumpToPhoneLookup,
  onJumpToPhoneCancel,
  onJumpToAppointments,
  onJumpToComplaints,
  onJumpToDoctorStation,
  onJumpToAccountingStation,
  onOpenNotices,
  onOpenSettings,
  onOpenPublicLink,
  onLockApp,
}: HeaderProps) {
  const stationLabel = getStationLabel(stationRole);
  return (
    <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-sm border-b border-slate-200">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-14 flex items-center justify-between gap-4">
        <button
          type="button"
          onClick={onOpenHome}
          className="inline-flex items-center gap-2.5 font-display text-base sm:text-lg font-extrabold tracking-tight text-slate-900 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-700 rounded"
        >
          <img
            src={logoUrl || DEFAULT_CENTER_LOGO}
            onError={(e) => {
              e.currentTarget.src = DEFAULT_CENTER_LOGO;
            }}
            alt={`شعار ${centerName}`}
            className="w-9 h-9 rounded-lg object-contain bg-white border border-slate-200 p-0.5 shrink-0"
          />
          <span>{centerName}</span>
        </button>

        <nav
          aria-label="التنقل الرئيسي"
          className="hidden lg:flex items-center gap-5 text-sm font-medium text-slate-600"
        >
          {stationRole === 'doctor' ? (
            <>
              <button
                type="button"
                onClick={onJumpToDoctorStation}
                aria-current={activePage === 'doctor-station' ? 'page' : undefined}
                className={`py-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  activePage === 'doctor-station'
                    ? 'text-teal-800 font-bold underline underline-offset-8 decoration-teal-700'
                    : 'hover:text-slate-900 hover:underline underline-offset-8 decoration-teal-700/60'
                }`}
              >
                شاشة الطبيب والانتظار
              </button>
              <button
                type="button"
                onClick={onJumpToAppointments}
                aria-current={activePage === 'appointments' ? 'page' : undefined}
                className={`py-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  activePage === 'appointments'
                    ? 'text-teal-800 font-bold underline underline-offset-8 decoration-teal-700'
                    : 'hover:text-slate-900 hover:underline underline-offset-8 decoration-teal-700/60'
                }`}
              >
                السجل وتقارير المرضى
              </button>
              <button
                type="button"
                onClick={onOpenHome}
                aria-current={activePage === 'home' ? 'page' : undefined}
                className={`py-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  activePage === 'home'
                    ? 'text-teal-800 font-bold underline underline-offset-8 decoration-teal-700'
                    : 'hover:text-slate-900 hover:underline underline-offset-8 decoration-teal-700/60'
                }`}
              >
                الصفحة الرئيسية
              </button>
            </>
          ) : stationRole === 'accounting' ? (
            <>
              <button
                type="button"
                onClick={onJumpToAccountingStation}
                aria-current={activePage === 'accounting-station' ? 'page' : undefined}
                className={`py-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  activePage === 'accounting-station'
                    ? 'text-teal-800 font-bold underline underline-offset-8 decoration-teal-700'
                    : 'hover:text-slate-900 hover:underline underline-offset-8 decoration-teal-700/60'
                }`}
              >
                شاشة الحسابات والتحصيل
              </button>
              <button
                type="button"
                onClick={onJumpToAppointments}
                aria-current={activePage === 'appointments' ? 'page' : undefined}
                className={`py-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  activePage === 'appointments'
                    ? 'text-teal-800 font-bold underline underline-offset-8 decoration-teal-700'
                    : 'hover:text-slate-900 hover:underline underline-offset-8 decoration-teal-700/60'
                }`}
              >
                السجل وتقارير المرضى
              </button>
              <button
                type="button"
                onClick={onOpenHome}
                aria-current={activePage === 'home' ? 'page' : undefined}
                className={`py-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  activePage === 'home'
                    ? 'text-teal-800 font-bold underline underline-offset-8 decoration-teal-700'
                    : 'hover:text-slate-900 hover:underline underline-offset-8 decoration-teal-700/60'
                }`}
              >
                الصفحة الرئيسية
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={onOpenHome}
                aria-current={activePage === 'home' ? 'page' : undefined}
                className={`py-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  activePage === 'home'
                    ? 'text-teal-800 font-bold underline underline-offset-8 decoration-teal-700'
                    : 'hover:text-slate-900 hover:underline underline-offset-8 decoration-teal-700/60'
                }`}
              >
                الصفحة الرئيسية
              </button>
              <button
                type="button"
                onClick={onJumpToBooking}
                aria-current={activePage === 'booking' ? 'page' : undefined}
                className={`py-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  activePage === 'booking'
                    ? 'text-teal-800 font-bold underline underline-offset-8 decoration-teal-700'
                    : 'hover:text-slate-900 hover:underline underline-offset-8 decoration-teal-700/60'
                }`}
              >
                إضافة حجز
              </button>
              <button
                type="button"
                onClick={onJumpToPhoneLookup}
                aria-current={activePage === 'phone-lookup' ? 'page' : undefined}
                className={`py-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  activePage === 'phone-lookup'
                    ? 'text-teal-800 font-bold underline underline-offset-8 decoration-teal-700'
                    : 'hover:text-slate-900 hover:underline underline-offset-8 decoration-teal-700/60'
                }`}
              >
                الاستعلام برقم التليفون
              </button>
              <button
                type="button"
                onClick={onJumpToPhoneCancel}
                aria-current={activePage === 'phone-cancel' ? 'page' : undefined}
                className={`py-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  activePage === 'phone-cancel'
                    ? 'text-rose-700 font-bold underline underline-offset-8 decoration-rose-700'
                    : 'hover:text-slate-900 hover:underline underline-offset-8 decoration-rose-700/60'
                }`}
              >
                إلغاء الكشف برقم التليفون
              </button>
              <button
                type="button"
                onClick={onJumpToAppointments}
                aria-current={activePage === 'appointments' ? 'page' : undefined}
                className={`py-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  activePage === 'appointments'
                    ? 'text-teal-800 font-bold underline underline-offset-8 decoration-teal-700'
                    : 'hover:text-slate-900 hover:underline underline-offset-8 decoration-teal-700/60'
                }`}
              >
                السجل والتقارير
              </button>
              <button
                type="button"
                onClick={onJumpToComplaints}
                aria-current={activePage === 'complaints' ? 'page' : undefined}
                className={`inline-flex items-center gap-1.5 py-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  activePage === 'complaints'
                    ? 'text-teal-800 font-bold underline underline-offset-8 decoration-teal-700'
                    : 'hover:text-slate-900 hover:underline underline-offset-8 decoration-teal-700/60'
                }`}
              >
                <span>متابعة رد الإدارة</span>
                {openInquiriesCount > 0 && (
                  <span className="px-1.5 py-0.5 text-[11px] font-bold bg-rose-600 text-white rounded tabular-nums leading-none">
                    {openInquiriesCount}
                  </span>
                )}
              </button>
            </>
          )}
        </nav>

        <div className="flex items-center gap-2 shrink-0">
          {currentActor && (() => {
            const editorLoginInfo =
              currentActor.role === 'editor'
                ? formatCairoDateTimeArabic(currentActor.loginAt)
                : null;
            return (
              <span
                title={
                  currentActor.role === 'editor'
                    ? `المحرر المسجل حالياً: ${currentActor.name}${
                        currentActor.title ? ` (${currentActor.title})` : ''
                      }${stationLabel ? ` · ${stationLabel}` : ''}${
                        editorLoginInfo ? ` — وقت الدخول: ${editorLoginInfo.fullLabel}` : ''
                      }`
                    : currentActor.stationLocked
                    ? `المحطة الحالية: ${currentActor.name}`
                    : `الحساب الحالي: الإدارة${stationLabel ? ` · ${stationLabel}` : ''}`
                }
                className="hidden xl:inline-flex items-center gap-1 text-xs font-semibold text-teal-800 whitespace-nowrap shrink-0 pl-1"
              >
                <UserCheck className="w-3.5 h-3.5 text-teal-700 shrink-0" aria-hidden="true" />
                <span>
                  {currentActor.role === 'editor'
                    ? `المحرر: ${currentActor.name}`
                    : currentActor.stationLocked
                    ? currentActor.name
                    : `الإدارة${stationLabel ? ` · ${stationLabel}` : ''}`}
                </span>
                {editorLoginInfo && (
                  <span className="text-[11px] font-normal text-slate-500 tabular-nums">
                    ({editorLoginInfo.shortTimeLabel})
                  </span>
                )}
              </span>
            );
          })()}

          {!stationLocked && onToggleBookingLock && (
            <button
              type="button"
              disabled={togglingBookingLock}
              onClick={onToggleBookingLock}
              title={
                bookingPageLocked
                  ? 'صفحة الحجز مقفولة حالياً للصيانة والتحديث — اضغط لفتحها'
                  : 'قفل صفحة الحجز مؤقتاً أثناء تحديث البيانات أو أعمال الصيانة'
              }
              aria-label={bookingPageLocked ? 'فتح صفحة الحجز' : 'قفل صفحة الحجز'}
              className={`inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-700 ${
                bookingPageLocked
                  ? 'bg-rose-700 hover:bg-rose-800 text-white border-rose-700'
                  : 'bg-rose-50 hover:bg-rose-100 text-rose-800 border-rose-200'
              }`}
            >
              {bookingPageLocked ? (
                <>
                  <LockOpen className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>فتح الحجز</span>
                </>
              ) : (
                <>
                  <Lock className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>قفل الحجز</span>
                </>
              )}
            </button>
          )}

          {!stationLocked && onOpenNotices && (
            <button
              type="button"
              onClick={onOpenNotices}
              title="رسائل تنويه صفحة الحجز"
              aria-label="رسائل تنويه"
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-amber-900 bg-amber-50 hover:bg-amber-100 border border-amber-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-700"
            >
              <Megaphone className="w-4 h-4 text-amber-700 shrink-0" aria-hidden="true" />
              <span>رسائل تنويه</span>
            </button>
          )}

          {!stationLocked && onOpenPublicLink && (
            <MiniBookingQR variant="icon" onClick={onOpenPublicLink} />
          )}

          {!stationLocked && (
            <button
              type="button"
              onClick={onOpenSettings}
              title="إعدادات التطبيق وبنود الحجز"
              aria-label="إعدادات التطبيق وبنود الحجز"
              className="p-2.5 text-slate-700 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-700"
            >
              <Settings className="w-4 h-4" aria-hidden="true" />
            </button>
          )}

          {onLockApp && (
            <button
              type="button"
              onClick={onLockApp}
              title="قفل البرنامج وتسجيل الخروج"
              aria-label="قفل البرنامج وتسجيل الخروج"
              className="p-2.5 text-slate-700 hover:text-rose-700 bg-slate-100 hover:bg-rose-50 rounded-lg transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-700"
            >
              <LogOut className="w-4 h-4" aria-hidden="true" />
            </button>
          )}

          {stationRole !== 'doctor' && stationRole !== 'lab' && stationRole !== 'accounting' && (
            <button
              type="button"
              onClick={onJumpToBooking}
              className="px-5 py-2.5 text-sm font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-700 focus-visible:ring-offset-2"
            >
              احجز موعدك الآن
            </button>
          )}
        </div>
      </div>

      {/* Compact Mobile / Tablet Nav */}
      <div className="lg:hidden border-t border-slate-100 bg-slate-50/80">
        <div className="max-w-7xl mx-auto px-4 py-1.5 flex items-center gap-2 overflow-x-auto text-xs font-semibold">
          {stationRole === 'doctor' ? (
            <>
              <button
                type="button"
                onClick={onJumpToDoctorStation}
                className={`px-3 py-1.5 rounded-md whitespace-nowrap shrink-0 cursor-pointer ${
                  activePage === 'doctor-station'
                    ? 'bg-teal-700 text-white'
                    : 'text-slate-700 bg-white border border-slate-200'
                }`}
              >
                شاشة الطبيب
              </button>
              <button
                type="button"
                onClick={onJumpToAppointments}
                className={`px-3 py-1.5 rounded-md whitespace-nowrap shrink-0 cursor-pointer ${
                  activePage === 'appointments'
                    ? 'bg-teal-700 text-white'
                    : 'text-slate-700 bg-white border border-slate-200'
                }`}
              >
                السجل والتقارير
              </button>
              <button
                type="button"
                onClick={onOpenHome}
                className={`px-3 py-1.5 rounded-md whitespace-nowrap shrink-0 cursor-pointer ${
                  activePage === 'home'
                    ? 'bg-teal-700 text-white'
                    : 'text-slate-700 bg-white border border-slate-200'
                }`}
              >
                الرئيسية
              </button>
            </>
          ) : stationRole === 'accounting' ? (
            <>
              <button
                type="button"
                onClick={onJumpToAccountingStation}
                className={`px-3 py-1.5 rounded-md whitespace-nowrap shrink-0 cursor-pointer ${
                  activePage === 'accounting-station'
                    ? 'bg-teal-700 text-white'
                    : 'text-slate-700 bg-white border border-slate-200'
                }`}
              >
                شاشة الحسابات
              </button>
              <button
                type="button"
                onClick={onJumpToAppointments}
                className={`px-3 py-1.5 rounded-md whitespace-nowrap shrink-0 cursor-pointer ${
                  activePage === 'appointments'
                    ? 'bg-teal-700 text-white'
                    : 'text-slate-700 bg-white border border-slate-200'
                }`}
              >
                السجل والتقارير
              </button>
              <button
                type="button"
                onClick={onOpenHome}
                className={`px-3 py-1.5 rounded-md whitespace-nowrap shrink-0 cursor-pointer ${
                  activePage === 'home'
                    ? 'bg-teal-700 text-white'
                    : 'text-slate-700 bg-white border border-slate-200'
                }`}
              >
                الرئيسية
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={onOpenHome}
                className={`px-3 py-1.5 rounded-md whitespace-nowrap shrink-0 cursor-pointer ${
                  activePage === 'home'
                    ? 'bg-teal-700 text-white'
                    : 'text-slate-700 bg-white border border-slate-200'
                }`}
              >
                الصفحة الرئيسية
              </button>
              <button
                type="button"
                onClick={onJumpToBooking}
                className={`px-3 py-1.5 rounded-md whitespace-nowrap shrink-0 cursor-pointer ${
                  activePage === 'booking'
                    ? 'bg-teal-700 text-white'
                    : 'text-slate-700 bg-white border border-slate-200'
                }`}
              >
                إضافة حجز
              </button>
              <button
                type="button"
                onClick={onJumpToPhoneLookup}
                className={`px-3 py-1.5 rounded-md whitespace-nowrap shrink-0 cursor-pointer ${
                  activePage === 'phone-lookup'
                    ? 'bg-teal-700 text-white'
                    : 'text-slate-700 bg-white border border-slate-200'
                }`}
              >
                الاستعلام
              </button>
              <button
                type="button"
                onClick={onJumpToPhoneCancel}
                className={`px-3 py-1.5 rounded-md whitespace-nowrap shrink-0 cursor-pointer ${
                  activePage === 'phone-cancel'
                    ? 'bg-rose-700 text-white'
                    : 'text-slate-700 bg-white border border-slate-200'
                }`}
              >
                إلغاء الكشف
              </button>
              <button
                type="button"
                onClick={onJumpToAppointments}
                className={`px-3 py-1.5 rounded-md whitespace-nowrap shrink-0 cursor-pointer ${
                  activePage === 'appointments'
                    ? 'bg-teal-700 text-white'
                    : 'text-slate-700 bg-white border border-slate-200'
                }`}
              >
                السجل والتقارير
              </button>
              <button
                type="button"
                onClick={onJumpToComplaints}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md whitespace-nowrap shrink-0 cursor-pointer ${
                  activePage === 'complaints'
                    ? 'bg-teal-700 text-white'
                    : 'text-slate-700 bg-white border border-slate-200'
                }`}
              >
                <span>متابعة رد الإدارة</span>
                {openInquiriesCount > 0 && (
                  <span className="px-1.5 py-0.5 text-[10px] font-bold bg-rose-600 text-white rounded tabular-nums leading-none">
                    {openInquiriesCount}
                  </span>
                )}
              </button>
            </>
          )}
          {currentActor && (() => {
            const editorLoginInfo =
              currentActor.role === 'editor'
                ? formatCairoDateTimeArabic(currentActor.loginAt)
                : null;
            return (
              <span
                title={editorLoginInfo ? `وقت الدخول: ${editorLoginInfo.fullLabel}` : undefined}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-teal-800 whitespace-nowrap shrink-0 mr-auto"
              >
                <UserCheck className="w-3 h-3 text-teal-700" aria-hidden="true" />
                <span>
                  {currentActor.role === 'editor'
                    ? `المحرر: ${currentActor.name}`
                    : currentActor.stationLocked
                    ? currentActor.name
                    : `الإدارة${stationLabel ? ` · ${stationLabel}` : ''}`}
                </span>
                {editorLoginInfo && (
                  <span className="text-[10px] font-normal text-slate-500 tabular-nums">
                    · {editorLoginInfo.shortTimeLabel}
                  </span>
                )}
              </span>
            );
          })()}
        </div>
      </div>
    </header>
  );
}
