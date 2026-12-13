import { useMemo, useState } from 'react';
import {
  BedDouble,
  CheckCircle2,
  FileText,
  Lock,
  LockOpen,
  Phone,
  Printer,
  Search,
  User,
} from 'lucide-react';
import type { Room } from '../types.ts';

interface RoomsSectionProps {
  rooms: Room[];
  onOpenRoom: (room: Room) => void;
  onOpenReport: (room: Room) => void;
}

type RoomFilter = 'all' | 'available' | 'booked' | 'locked';

export function RoomsSection({ rooms, onOpenRoom, onOpenReport }: RoomsSectionProps) {
  const [filter, setFilter] = useState<RoomFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');

  const counts = useMemo(() => {
    let available = 0;
    let booked = 0;
    let locked = 0;
    for (const r of rooms) {
      if (r.isLocked) locked += 1;
      if (r.isBooked) booked += 1;
      if (!r.isLocked && !r.isBooked) available += 1;
    }
    return {
      total: rooms.length,
      available,
      booked,
      locked,
    };
  }, [rooms]);

  const filteredRooms = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return rooms.filter((room) => {
      if (filter === 'available' && (room.isLocked || room.isBooked)) return false;
      if (filter === 'booked' && !room.isBooked) return false;
      if (filter === 'locked' && !room.isLocked) return false;
      if (!q) return true;
      return (
        room.roomNumber.toLowerCase().includes(q) ||
        (room.notes ?? '').toLowerCase().includes(q) ||
        (room.patientName ?? '').toLowerCase().includes(q) ||
        (room.patientPhone ?? '').toLowerCase().includes(q) ||
        (room.diagnosis ?? '').toLowerCase().includes(q) ||
        (room.nationalId ?? '').toLowerCase().includes(q) ||
        (room.address ?? '').toLowerCase().includes(q)
      );
    });
  }, [rooms, filter, searchQuery]);

  return (
    <section id="rooms" className="py-6 lg:py-8">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-5">
        <div className="bg-[#E9F3F0] border border-[#D0E4DD] rounded-2xl p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-xs font-bold text-[#155E53]">
              <BedDouble className="w-4 h-4" aria-hidden="true" />
              <span>إدارة ومتابعة الغرف</span>
            </div>
            <h2 className="font-display text-xl sm:text-2xl font-extrabold text-[#12433C]">
              غرف المركز ({counts.total})
            </h2>
            <p className="text-xs sm:text-sm text-[#4A6B63]">
              اضغط على أي غرفة لفتحها وتسجيل بيانات المريض، أو اضغط على «تقرير وطباعة» لعرض وطباعة تقرير الغرفة.
            </p>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 shrink-0">
            <div className="bg-white border border-[#D0E4DD] rounded-xl px-3.5 py-2.5">
              <p className="text-lg font-display font-extrabold text-[#12433C] tabular-nums">
                {counts.total}
              </p>
              <p className="text-[11px] text-[#4A6B63]">إجمالي الغرف</p>
            </div>
            <div className="bg-white border border-[#C6DDD5] rounded-xl px-3.5 py-2.5">
              <p className="text-lg font-display font-extrabold text-[#155E53] tabular-nums">
                {counts.available}
              </p>
              <p className="text-[11px] text-[#155E53]">مفتوحة ومتاحة</p>
            </div>
            <div className="bg-white border border-amber-200 rounded-xl px-3.5 py-2.5">
              <p className="text-lg font-display font-extrabold text-amber-800 tabular-nums">
                {counts.booked}
              </p>
              <p className="text-[11px] text-amber-700">غرف محجوزة</p>
            </div>
            <div className="bg-white border border-rose-200 rounded-xl px-3.5 py-2.5">
              <p className="text-lg font-display font-extrabold text-rose-700 tabular-nums">
                {counts.locked}
              </p>
              <p className="text-[11px] text-rose-700">غرف مقفولة</p>
            </div>
          </div>
        </div>

        {/* Filter & Search Bar */}
        <div className="bg-white border border-[#D9E5E1] rounded-2xl p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="inline-flex flex-wrap gap-1 p-1 bg-[#F4F7F6] rounded-xl">
            {(
              [
                { id: 'all', label: `الكل (${counts.total})` },
                { id: 'available', label: `متاحة (${counts.available})` },
                { id: 'booked', label: `محجوزة (${counts.booked})` },
                { id: 'locked', label: `مقفولة (${counts.locked})` },
              ] as { id: RoomFilter; label: string }[]
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilter(tab.id)}
                className={`px-3 py-1.5 text-xs font-bold rounded-lg transition-colors cursor-pointer tabular-nums ${
                  filter === tab.id
                    ? 'bg-[#155E53] text-white shadow-2xs'
                    : 'text-[#4A6B63] hover:text-[#12433C]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="relative sm:w-80">
            <Search
              className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="ابحث برقم الغرفة، المريض، الهاتف أو البطاقة..."
              className="w-full bg-slate-50 border border-slate-300 rounded-lg pr-9 pl-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-teal-700"
            />
          </div>
        </div>

        {/* Rooms Grid */}
        {filteredRooms.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-1.5">
            <p className="text-sm font-bold text-slate-800">لا توجد غرف مطابقة للبحث أو التصفية</p>
            <p className="text-xs text-slate-500">جرّب تغيير حالة التصفية أو مسح نص البحث.</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3.5">
            {filteredRooms.map((room) => {
              const cardBorder = room.isLocked
                ? 'border-rose-200 bg-rose-50/35 hover:border-rose-300'
                : room.isBooked
                ? 'border-amber-200 bg-amber-50/35 hover:border-amber-400'
                : 'border-slate-200 bg-white hover:border-teal-600/60';

              const hasPatient = Boolean(room.patientName && room.patientName.trim().length > 0);
              const primaryActionLabel = room.isLocked
                ? 'عرض التفاصيل'
                : hasPatient
                ? 'تعديل البيانات'
                : 'فتح الغرفة';

              return (
                <article
                  key={room.id}
                  className={`rounded-xl border p-4 flex flex-col justify-between gap-3 transition-all hover:shadow-sm ${cardBorder}`}
                >
                  <button
                    type="button"
                    onClick={() => onOpenRoom(room)}
                    className="w-full text-right flex flex-col gap-3 cursor-pointer focus:outline-none"
                  >
                    <div className="w-full flex items-start justify-between gap-2">
                      <div>
                        <p className="text-[11px] font-medium text-slate-500">غرفة رقم</p>
                        <h3 className="font-display text-xl font-extrabold text-slate-900 tabular-nums">
                          {room.roomNumber}
                        </h3>
                      </div>

                      {room.isBooked && (
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-1 rounded-md border text-[10px] font-bold leading-tight ${
                            room.paymentStatus === 'paid' ||
                            (room.price > 0 && (room.paidAmount ?? 0) >= room.price) ||
                            ((room.paidAmount ?? 0) > 0 && room.price === 0)
                              ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                              : (room.paidAmount ?? 0) > 0
                              ? 'bg-amber-50 text-amber-800 border-amber-200'
                              : 'bg-rose-50 text-rose-700 border-rose-200'
                          }`}
                        >
                          {room.paymentStatus === 'paid' ||
                          (room.price > 0 && (room.paidAmount ?? 0) >= room.price) ||
                          ((room.paidAmount ?? 0) > 0 && room.price === 0)
                            ? 'تم تأكيد الدفع من خلال الحسابات'
                            : (room.paidAmount ?? 0) > 0
                            ? 'تم تأكيد دفعة من الحسابات'
                            : 'بانتظار تأكيد الدفع من الحسابات'}
                        </span>
                      )}
                    </div>

                    <div className="w-full space-y-1.5 pt-2 border-t border-slate-200/80 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-slate-500">حالة القفل</span>
                        <span
                          className={`inline-flex items-center gap-1 font-semibold ${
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

                      <div className="flex items-center justify-between gap-2">
                        <span className="text-slate-500">حالة الحجز</span>
                        <span
                          className={`inline-flex items-center gap-1 font-semibold ${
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

                    {hasPatient && (
                      <div className="w-full pt-2 border-t border-amber-200/80 space-y-1 text-[11px]">
                        <div className="flex items-center gap-1.5 text-slate-900 font-bold">
                          <User className="w-3.5 h-3.5 text-amber-700 shrink-0" aria-hidden="true" />
                          <span className="truncate">{room.patientName}</span>
                          {typeof room.patientAge === 'number' && room.patientAge > 0 && (
                            <span className="text-slate-500 font-medium shrink-0 tabular-nums">
                              ({room.patientAge} سنة)
                            </span>
                          )}
                        </div>
                        {room.patientPhone && (
                          <div className="flex items-center gap-1.5 text-slate-700">
                            <Phone className="w-3 h-3 text-slate-400 shrink-0" aria-hidden="true" />
                            <span dir="ltr" className="font-mono tabular-nums">
                              {room.patientPhone}
                            </span>
                          </div>
                        )}
                        {room.diagnosis && (
                          <p className="text-slate-600 truncate">التشخيص: {room.diagnosis}</p>
                        )}
                      </div>
                    )}

                    {room.notes && room.notes.trim().length > 0 && (
                      <div className="w-full pt-2 border-t border-slate-200/70 flex items-start gap-1.5 text-[11px] text-slate-700 leading-relaxed">
                        <FileText className="w-3.5 h-3.5 text-slate-400 shrink-0 mt-0.5" aria-hidden="true" />
                        <p className="break-words line-clamp-2">{room.notes}</p>
                      </div>
                    )}
                  </button>

                  <div className="w-full pt-2 border-t border-slate-200/70 flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => onOpenRoom(room)}
                      className={`text-[11px] font-semibold cursor-pointer hover:underline ${
                        room.isLocked
                          ? 'text-rose-700'
                          : hasPatient
                          ? 'text-amber-800'
                          : 'text-teal-700'
                      }`}
                    >
                      {primaryActionLabel}
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenReport(room)}
                      className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold text-slate-700 bg-slate-100 hover:bg-teal-50 hover:text-teal-800 rounded-md transition-colors cursor-pointer"
                    >
                      <Printer className="w-3 h-3" aria-hidden="true" />
                      <span>تقرير وطباعة</span>
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
