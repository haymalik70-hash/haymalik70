import type { Room } from '../types.ts';

export const DEFAULT_ROOMS: Room[] = Array.from({ length: 41 }, (_, idx) => {
  const num = 100 + idx;
  return {
    id: `room-${num}`,
    roomNumber: String(num),
    price: 0,
    isLocked: false,
    isBooked: false,
    notes: '',
    sortOrder: num,
  };
});
