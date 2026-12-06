import { CourseRow } from '@/types/course';

export type SortKey = 'course' | 'section' | 'time' | 'faculty';
export type SortDir = 'asc' | 'desc';
export interface SortState {
  key: SortKey;
  dir: SortDir;
}

/** Day-filter chips, in display order. Pairs are how NSU schedules most
 *  sections; singles are mostly labs. Matching is on the exact days string. */
export const DAY_PAIRS: { code: string; label: string }[] = [
  { code: 'ST', label: 'Sun · Tue' },
  { code: 'RA', label: 'Thu · Sat' },
  { code: 'MW', label: 'Mon · Wed' },
];
export const DAY_SINGLES: { code: string; label: string }[] = [
  { code: 'S', label: 'Sun' },
  { code: 'T', label: 'Tue' },
  { code: 'M', label: 'Mon' },
  { code: 'W', label: 'Wed' },
  { code: 'R', label: 'Thu' },
  { code: 'A', label: 'Sat' },
  { code: 'F', label: 'Fri' },
];

const collator = new Intl.Collator('en', { numeric: true, sensitivity: 'base' });

/** Minutes since midnight of the first "08:00 AM" in a time string, or null. */
export function startMinutes(time: string | undefined): number | null {
  const m = time?.match(/(\d{1,2}):(\d{2})\s*(AM|PM)/i);
  if (!m) return null;
  let h = Number(m[1]) % 12;
  if (m[3].toUpperCase() === 'PM') h += 12;
  return h * 60 + Number(m[2]);
}

/** The days string of a row ("MW"), falling back to the prefix of its time. */
export function daysOf(c: CourseRow): string {
  return (c.days || c.time?.match(/^([A-Z]+)\s/)?.[1] || '').toUpperCase();
}

/** Course, then section: the resting order of the list. */
function byCourseThenSection(a: CourseRow, b: CourseRow): number {
  return collator.compare(a.courseCode, b.courseCode) || collator.compare(a.section ?? '', b.section ?? '');
}

// Rows with nothing to sort on go last in both directions.
function withEmptyLast(av: string | number | null, bv: string | number | null): number | null {
  const aEmpty = av === null || av === '';
  const bEmpty = bv === null || bv === '';
  if (aEmpty && bEmpty) return 0;
  if (aEmpty) return 1;
  if (bEmpty) return -1;
  return null;
}

export function sortCourses(rows: CourseRow[], sort: SortState | null): CourseRow[] {
  const out = [...rows];
  if (!sort) return out.sort(byCourseThenSection);
  const sign = sort.dir === 'asc' ? 1 : -1;
  const value = (c: CourseRow): string | number | null => {
    switch (sort.key) {
      case 'course': return c.courseCode;
      case 'section': return c.section ?? '';
      case 'time': return startMinutes(c.time);
      case 'faculty': return (c.facultyCode ?? '').trim();
    }
  };
  return out.sort((a, b) => {
    const av = value(a);
    const bv = value(b);
    const empty = withEmptyLast(av, bv);
    if (empty !== null) {
      if (empty !== 0) return empty;
      return byCourseThenSection(a, b);
    }
    const cmp = typeof av === 'number' && typeof bv === 'number'
      ? av - bv
      : collator.compare(String(av), String(bv));
    return cmp * sign || byCourseThenSection(a, b);
  });
}

/** True if the row's days string equals one of the chosen chips (none chosen = all). */
export function matchesDays(c: CourseRow, chosen: string[]): boolean {
  return chosen.length === 0 || chosen.includes(daysOf(c));
}

/** Course code, section or faculty contains the term (case-insensitive). */
export function matchesSearch(c: CourseRow, term: string): boolean {
  const t = term.toLowerCase().trim();
  if (!t) return true;
  return (
    c.courseCode.toLowerCase().includes(t) ||
    (c.section ?? '').toString().toLowerCase().includes(t) ||
    (c.facultyCode ?? '').toLowerCase().includes(t)
  );
}
