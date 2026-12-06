// Seat availability signal: genuinely useful for registration, not decorative.
// Shared between ScheduleView's course cards and the List tab's mobile
// course cards so both show the same color-coded meaning.
export function seatAvailabilityColor(seat: number | undefined): string {
  if (seat === undefined) return 'text-ink-3';
  if (seat >= 20) return 'text-ok';
  if (seat >= 5) return 'text-warn';
  return 'text-bad';
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

// Calendar day number (days since epoch) of "now" in Dhaka — the sync stamps
// are written in Dhaka time, so "today" has to be judged in the same zone.
function dhakaToday(now: Date): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Dhaka',
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
  }).formatToParts(now);
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value);
  return Math.floor(Date.UTC(get('year'), get('month') - 1, get('day')) / 86400000);
}

/**
 * Compact form of the sync timestamp for the navbar status chip, keeping the
 * exact minute: "14 September 2026, 11:46 AM" -> "14 Sep, 11:46 AM".
 * Only the year is dropped (the full string stays in the tooltip). A sync from
 * today or yesterday is prefixed: "Today, 06 Dec, 06:16 PM". Falls back to the
 * original string if the format ever changes, so a sync-script change can't
 * break the navbar.
 */
export function shortUpdatedLabel(
  lastUpdated: string | null | undefined,
  now: Date = new Date(),
): string {
  if (!lastUpdated) return '—';
  const [datePart, timePart] = lastUpdated.trim().split(/,\s*/);
  if (!datePart || !timePart) return lastUpdated;
  const [day, month, year] = datePart.split(/\s+/);
  if (!day || !month || !/^\d{1,2}$/.test(day)) return lastUpdated;
  const short = `${day} ${month.slice(0, 3)}, ${timePart}`;

  const monthIndex = MONTHS.indexOf(month.slice(0, 3).toLowerCase());
  if (monthIndex === -1 || !/^\d{4}$/.test(year ?? '')) return short;
  const stampDay = Math.floor(Date.UTC(Number(year), monthIndex, Number(day)) / 86400000);
  const diff = dhakaToday(now) - stampDay;
  if (diff === 0) return `Today, ${short}`;
  if (diff === 1) return `Yesterday, ${short}`;
  return short;
}
