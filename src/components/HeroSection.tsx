import { ArrowLeft, QrCode } from 'lucide-react';
import { MiniBookingQR } from './MiniBookingQR.tsx';
import { ResilientImage } from './ResilientImage.tsx';

import { DEFAULT_CENTER_LOGO } from '../data/clinics.ts';

interface HeroSectionProps {
  centerName: string;
  logoUrl?: string;
  openClinicsCount: number;
  totalClinicsCount: number;
  totalBookingsCount: number;
  todayBookingsCount?: number;
  onStartBooking: () => void;
  onOpenPublicLink: () => void;
}

export function HeroSection({
  centerName,
  logoUrl,
  openClinicsCount,
  totalClinicsCount,
  totalBookingsCount,
  todayBookingsCount = 0,
  onStartBooking,
  onOpenPublicLink,
}: HeroSectionProps) {
  return (
    <section id="top" className="bg-white border-b border-slate-200">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-6 pb-6 lg:pt-7 lg:pb-7">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 lg:gap-7 items-stretch">
          <div className="lg:col-span-7 flex flex-col justify-between gap-5 py-1">
            <div className="space-y-3">
              <div className="flex items-center gap-2.5">
                <img
                  src={logoUrl || DEFAULT_CENTER_LOGO}
                  onError={(e) => {
                    e.currentTarget.src = DEFAULT_CENTER_LOGO;
                  }}
                  alt={`شعار ${centerName}`}
                  className="w-10 h-10 rounded-lg object-contain bg-white border border-slate-200 p-0.5 shrink-0"
                />
                <p className="text-sm font-semibold text-teal-800">
                  جمعية رعاية المرضى
                </p>
              </div>

              <h1
                className="font-display font-extrabold text-slate-900 leading-[1.2] tracking-tight"
                style={{ fontSize: 'clamp(1.65rem, 2.8vw, 2.4rem)', textWrap: 'balance' }}
              >
                حجز مواعيد العيادات الطبية بدقة وسهولة في ثوانٍ
              </h1>

              <p className="text-base sm:text-lg text-slate-600 leading-relaxed max-w-2xl">
                اختر العيادة المناسبة ونوع الكشف (أول مرة أو إعادة)، وحدد اليوم والساعة المتاحة مع
                تسجيل بيانات المريض (الاسم، السن، ورقم التليفون) وإصدار باركود ورابط الحجز فوراً.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-4 pt-2">
              <button
                type="button"
                onClick={onStartBooking}
                className="inline-flex items-center gap-2.5 px-6 py-3.5 text-sm sm:text-base font-semibold text-white bg-teal-700 hover:bg-teal-800 rounded-lg shadow-xs hover:shadow transition-all duration-150 whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-700 focus-visible:ring-offset-2"
              >
                <span>إضافة حجز جديد</span>
                <ArrowLeft className="w-4 h-4" aria-hidden="true" />
              </button>

              <button
                type="button"
                onClick={onOpenPublicLink}
                className="inline-flex items-center gap-2 px-5 py-3.5 text-sm sm:text-base font-medium text-teal-800 bg-teal-50 hover:bg-teal-100 border border-teal-700/20 rounded-lg transition-colors duration-150 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <QrCode className="w-4 h-4" aria-hidden="true" />
                <span>رابط وباركود الحجز المستقل للمرضى</span>
              </button>
            </div>
          </div>

          <div className="lg:col-span-5">
            <div className="relative h-56 sm:h-72 lg:h-full min-h-[240px] rounded-xl overflow-hidden border border-slate-200 bg-slate-100 shadow-xs">
              <ResilientImage
                src="/src/assets/images/hero_medical_clinic_1795775966561.jpg"
                alt={`الاستقبال والممرات الطبية في ${centerName}`}
                fallbackTitle={centerName}
                className="w-full h-full object-cover"
              />
              <div
                aria-hidden="true"
                className="absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-slate-950/75 via-slate-950/30 to-transparent"
              />
              <div className="absolute inset-x-0 bottom-0 p-4 text-white">
                <p className="text-sm font-semibold">أجنحة كشف مجهزة بأحدث أجهزة التشخيص</p>
              </div>
            </div>
          </div>
        </div>

        <div className="mt-7 pt-6 border-t border-slate-200 grid grid-cols-2 lg:grid-cols-4 gap-5">
          <div className="space-y-1">
            <p className="text-2xl sm:text-3xl font-display font-bold text-slate-900 tabular-nums">
              {String(totalClinicsCount).padStart(2, '0')}
            </p>
            <p className="text-sm text-slate-600">العيادات المسجلة بالنظام</p>
          </div>
          <div className="space-y-1">
            <p className="text-2xl sm:text-3xl font-display font-bold text-slate-900 tabular-nums">
              {String(openClinicsCount).padStart(2, '0')}
            </p>
            <p className="text-sm text-slate-600">عيادات مفتوحة للحجز الآن</p>
          </div>
          <div className="flex items-center">
            <MiniBookingQR variant="card" onClick={onOpenPublicLink} />
          </div>
          <div className="space-y-1">
            <p className="text-2xl sm:text-3xl font-display font-bold text-teal-800 tabular-nums">
              {String(todayBookingsCount).padStart(2, '0')}
            </p>
            <p className="text-sm text-slate-600">
              حجوزات اليوم · <span className="tabular-nums font-medium text-slate-700">{totalBookingsCount}</span> إجمالي
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
