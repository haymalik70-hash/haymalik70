import { useEffect, useState } from 'react';
import { CalendarDays, Clock } from 'lucide-react';
import {
  formatCairoClockParts,
  formatIsoDateArabic,
  getCairoTodayIso,
} from '../utils/dates.ts';

interface LiveClockDateProps {
  variant?: 'light' | 'dark';
  compact?: boolean;
}

export function LiveClockDate({ variant = 'light', compact = false }: LiveClockDateProps) {
  const [now, setNow] = useState<Date>(() => new Date());

  useEffect(() => {
    const timer = window.setInterval(() => {
      setNow(new Date());
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  const currentDateLabel = formatIsoDateArabic(getCairoTodayIso(now));
  const currentTimeParts = formatCairoClockParts(now);

  if (variant === 'dark') {
    return (
      <div className="inline-flex flex-wrap items-center gap-x-2.5 gap-y-1 px-3 py-1.5 rounded-lg bg-white/10 border border-white/20 backdrop-blur-sm text-xs text-slate-100">
        <span className="inline-flex items-center gap-1.5 font-medium whitespace-nowrap">
          <CalendarDays className="w-3.5 h-3.5 text-teal-300 shrink-0" aria-hidden="true" />
          <span>{currentDateLabel}</span>
        </span>
        <span aria-hidden="true" className="text-white/30">
          |
        </span>
        <span className="inline-flex items-center gap-1.5 font-semibold text-white whitespace-nowrap">
          <Clock className="w-3.5 h-3.5 text-teal-300 shrink-0" aria-hidden="true" />
          <span dir="ltr" className="font-mono tabular-nums">
            {currentTimeParts.time}
          </span>
          <span>{currentTimeParts.period}</span>
        </span>
      </div>
    );
  }

  return (
    <div
      className={`inline-flex flex-wrap items-center gap-x-2.5 gap-y-1 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-700 ${
        compact ? 'px-2.5 py-1' : 'px-3 py-1.5'
      }`}
    >
      <span className="inline-flex items-center gap-1.5 font-medium whitespace-nowrap">
        <CalendarDays className="w-3.5 h-3.5 text-teal-700 shrink-0" aria-hidden="true" />
        <span>{currentDateLabel}</span>
      </span>
      <span aria-hidden="true" className="text-slate-300">
        |
      </span>
      <span className="inline-flex items-center gap-1.5 font-semibold text-slate-900 whitespace-nowrap">
        <Clock className="w-3.5 h-3.5 text-teal-700 shrink-0" aria-hidden="true" />
        <span dir="ltr" className="font-mono tabular-nums">
          {currentTimeParts.time}
        </span>
        <span>{currentTimeParts.period}</span>
      </span>
    </div>
  );
}
