import type { Clinic } from '../types.ts';

export interface DayOption {
  iso: string;
  dayOfWeek: number;
  weekdayName: string;
  dayName: string;
  shortDate: string;
  fullLabel: string;
}

const ARABIC_DAYS = ['الأحد', 'الإثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];

export const WEEKDAYS_ARABIC: { id: number; label: string }[] = [
  { id: 6, label: 'السبت' },
  { id: 0, label: 'الأحد' },
  { id: 1, label: 'الإثنين' },
  { id: 2, label: 'الثلاثاء' },
  { id: 3, label: 'الأربعاء' },
  { id: 4, label: 'الخميس' },
  { id: 5, label: 'الجمعة' },
];

const ARABIC_MONTHS = [
  'يناير',
  'فبراير',
  'مارس',
  'أبريل',
  'مايو',
  'يونيو',
  'يوليو',
  'أغسطس',
  'سبتمبر',
  'أكتوبر',
  'نوفمبر',
  'ديسمبر',
];

export function getCairoTodayIso(now: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Cairo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(now);
  const year = parts.find((p) => p.type === 'year')?.value ?? String(now.getFullYear());
  const month = parts.find((p) => p.type === 'month')?.value ?? String(now.getMonth() + 1).padStart(2, '0');
  const day = parts.find((p) => p.type === 'day')?.value ?? String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function getUpcomingDays(count = 7): DayOption[] {
  const days: DayOption[] = [];
  const [baseYear, baseMonth, baseDay] = getCairoTodayIso().split('-').map(Number);
  const base = new Date(baseYear, baseMonth - 1, baseDay);

  for (let i = 0; i < count; i++) {
    const d = new Date(base);
    d.setDate(base.getDate() + i);
    const year = d.getFullYear();
    const monthIndex = d.getMonth();
    const dayNum = d.getDate();
    const dayOfWeek = d.getDay();
    const weekdayName = ARABIC_DAYS[dayOfWeek];
    const iso = `${year}-${String(monthIndex + 1).padStart(2, '0')}-${String(dayNum).padStart(2, '0')}`;
    const dayName = i === 0 ? 'اليوم' : i === 1 ? 'غداً' : weekdayName;
    const shortDate = `${dayNum} ${ARABIC_MONTHS[monthIndex]}`;
    days.push({
      iso,
      dayOfWeek,
      weekdayName,
      dayName,
      shortDate,
      fullLabel: `${weekdayName}، ${dayNum} ${ARABIC_MONTHS[monthIndex]} ${year}`,
    });
  }

  return days;
}

export function getIsoDayOfWeek(iso: string): number | null {
  const parts = iso.split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return null;
  const [year, month, day] = parts;
  const d = new Date(year, month - 1, day);
  if (Number.isNaN(d.getTime())) return null;
  return d.getDay();
}

export function isClinicWorkingOnDay(
  clinic: Pick<Clinic, 'workingDays'> | undefined,
  dayOfWeek: number | null
): boolean {
  if (dayOfWeek === null) return false;
  if (!clinic?.workingDays || clinic.workingDays.length === 0) return true;
  return clinic.workingDays.includes(dayOfWeek);
}

export function formatWorkingDaysArabic(workingDays?: number[]): string {
  if (!workingDays || workingDays.length === 0 || workingDays.length >= 7) {
    return 'طوال أيام الأسبوع';
  }
  const ordered = WEEKDAYS_ARABIC.filter((w) => workingDays.includes(w.id)).map((w) => w.label);
  return ordered.length > 0 ? ordered.join('، ') : 'طوال أيام الأسبوع';
}

export function formatIsoDateArabic(iso: string): string {
  const parts = iso.split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return iso;
  const [year, month, day] = parts;
  const d = new Date(year, month - 1, day);
  return `${ARABIC_DAYS[d.getDay()]} ${day} ${ARABIC_MONTHS[month - 1]} ${year}`;
}

export function formatCairoClockParts(date: Date = new Date()): {
  time: string;
  period: string;
} {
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

export function formatCairoDateTimeArabic(iso?: string): {
  dateLabel: string;
  timeLabel: string;
  shortTimeLabel: string;
  fullLabel: string;
} | null {
  if (!iso || typeof iso !== 'string') return null;
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return null;

  const dateLabel = formatIsoDateArabic(getCairoTodayIso(parsed));
  const { time, period } = formatCairoClockParts(parsed);
  const shortTime = time.split(':').slice(0, 2).join(':');

  return {
    dateLabel,
    timeLabel: `${time} ${period}`,
    shortTimeLabel: `${shortTime} ${period}`,
    fullLabel: `${dateLabel} — ${time} ${period}`,
  };
}

export function getCairoMinutesOfDay(date: Date = new Date()): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Africa/Cairo',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(date);
  const rawHour = Number(parts.find((p) => p.type === 'hour')?.value ?? date.getHours());
  const rawMinute = Number(parts.find((p) => p.type === 'minute')?.value ?? date.getMinutes());
  const hour = Number.isFinite(rawHour) ? rawHour % 24 : 0;
  const minute = Number.isFinite(rawMinute) ? Math.max(0, Math.min(59, rawMinute)) : 0;
  return hour * 60 + minute;
}

export function formatMinutesToArabicShortTime(totalMinutes: number): string {
  const normalized = ((Math.floor(totalMinutes) % 1440) + 1440) % 1440;
  const h24 = Math.floor(normalized / 60);
  const min = normalized % 60;
  const period = h24 >= 12 ? 'م' : 'ص';
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${h12}:${String(min).padStart(2, '0')} ${period}`;
}

export function formatCairoShortTime(date: Date = new Date()): string {
  return formatMinutesToArabicShortTime(getCairoMinutesOfDay(date));
}

export function parseArabicTimeMentionToMinutes(raw?: string | null): number | null {
  if (!raw || typeof raw !== 'string') return null;
  const ascii = raw
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
    .trim();
  if (!ascii) return null;

  const match = ascii.match(
    /(?:^|[^\d])(\d{1,2})(?::(\d{2}))?\s*(صباحاً|صباحا|صباح|ص|مساءً|مساء|م|ظهراً|ظهرا|ظهر|عصراً|عصرا|عصر|am|pm)?/i
  );
  if (!match) return null;

  const hasMinutes = Boolean(match[2]);
  const hasPeriod = Boolean(match[3]);
  if (!hasMinutes && !hasPeriod) {
    // Also support phrases like "من 5 إلى 9 م" where the period appears later in the range
    const rangeMatch = ascii.match(
      /من\s*(\d{1,2})(?::(\d{2}))?\s*(?:إلى|الى|حتى|-)\s*\d{1,2}(?::\d{2})?\s*(صباحاً|صباحا|صباح|ص|مساءً|مساء|م|ظهراً|ظهرا|عصراً|عصرا|am|pm)?/i
    );
    if (!rangeMatch) return null;
    const rh = Number(rangeMatch[1]);
    const rm = Number(rangeMatch[2] ?? '0');
    const rp = (rangeMatch[3] ?? '').toLowerCase();
    if (!Number.isFinite(rh) || rh < 0 || rh > 23 || rm < 0 || rm > 59) return null;
    let h24 = rh;
    if (rp.startsWith('ص') || rp === 'am') {
      h24 = rh === 12 ? 0 : rh;
    } else if (rp.startsWith('م') || rp.startsWith('ع') || rp === 'pm') {
      h24 = rh < 12 ? rh + 12 : rh;
    } else if (rp.startsWith('ظ')) {
      h24 = rh < 12 && rh !== 12 ? rh + 12 : rh;
    } else if (rh >= 1 && rh <= 7) {
      h24 = rh + 12;
    }
    return h24 * 60 + rm;
  }

  const hour = Number(match[1]);
  const minute = Number(match[2] ?? '0');
  const period = (match[3] ?? '').toLowerCase();
  if (!Number.isFinite(hour) || hour < 0 || hour > 23 || minute < 0 || minute > 59) {
    return null;
  }

  let h24 = hour;
  if (period.startsWith('ص') || period === 'am') {
    h24 = hour === 12 ? 0 : hour;
  } else if (period.startsWith('م') || period.startsWith('ع') || period === 'pm') {
    h24 = hour < 12 ? hour + 12 : hour;
  } else if (period.startsWith('ظ')) {
    h24 = hour === 12 ? 12 : hour < 12 ? hour + 12 : hour;
  } else if (hour <= 12) {
    if (/مساء|عصر/.test(ascii) && hour >= 1 && hour <= 11) {
      h24 = hour + 12;
    } else if (!/صباح/.test(ascii) && hour >= 1 && hour <= 7) {
      h24 = hour + 12;
    }
  }

  return h24 * 60 + minute;
}

export function resolveClinicFixedStartTime(
  clinic?: Pick<Clinic, 'workingHours' | 'availableSlots'> | null
): { minutes: number; label: string } | null {
  if (!clinic) return null;
  const fromWorkingHours = parseArabicTimeMentionToMinutes(clinic.workingHours);
  if (fromWorkingHours !== null) {
    return {
      minutes: fromWorkingHours,
      label: formatMinutesToArabicShortTime(fromWorkingHours),
    };
  }
  const firstSlot = Array.isArray(clinic.availableSlots) ? clinic.availableSlots[0] : undefined;
  const fromFirstSlot = parseArabicTimeMentionToMinutes(firstSlot);
  if (fromFirstSlot !== null) {
    return {
      minutes: fromFirstSlot,
      label: formatMinutesToArabicShortTime(fromFirstSlot),
    };
  }
  return null;
}

export function resolveAutoBookingTimeSlot(
  clinic?: Pick<Clinic, 'workingHours' | 'availableSlots'> | null,
  bookingDateIso?: string,
  now: Date = new Date()
): string {
  const nowMinutes = getCairoMinutesOfDay(now);
  const nowLabel = formatMinutesToArabicShortTime(nowMinutes);
  const todayIso = getCairoTodayIso(now);
  const fixedStart = resolveClinicFixedStartTime(clinic);

  if (fixedStart) {
    if (!bookingDateIso || bookingDateIso === todayIso) {
      return nowMinutes >= fixedStart.minutes ? nowLabel : fixedStart.label;
    }
    return fixedStart.label;
  }

  return nowLabel;
}

export function resolveNextQueueNumber(
  dailyLimit: number,
  usedQueueNumbers: Iterable<number>,
  fallbackActiveCount = 0
): number {
  const safeLimit = Math.max(1, Math.floor(dailyLimit));
  const usedSet = new Set<number>();
  for (const n of usedQueueNumbers) {
    if (typeof n === 'number' && Number.isFinite(n) && n >= 1) {
      usedSet.add(Math.floor(n));
    }
  }

  let candidate = 1;
  while (candidate <= safeLimit && usedSet.has(candidate)) {
    candidate += 1;
  }

  if (candidate <= safeLimit) {
    return candidate;
  }

  const safeCount = Math.max(0, Math.floor(fallbackActiveCount));
  return Math.min(safeLimit, safeCount + 1);
}

