export const WELCOME_SEEN_KEY = 'courseKoi_welcomeSeen';

// Keys that only ever hold something once a person has actually used the app.
const USAGE_KEYS = [
  'savedCourses',
  'starredCourses',
  'courseKoi_schedule',
  'courseKoi_lockedDays',
  'courseKoi_excludedCourses',
  'coursePriorities',
  'readNotifications',
];

function hasContent(raw: string | null): boolean {
  if (!raw) return false;
  try {
    const v = JSON.parse(raw);
    if (Array.isArray(v)) return v.length > 0;
    if (v && typeof v === 'object') return Object.keys(v).length > 0;
    return Boolean(v);
  } catch {
    return false;
  }
}

/**
 * True for someone who has never used the app. Empty values count as "nothing":
 * useLocalStorage writes its initial `[]` / `{}` on first mount, so a key merely
 * existing proves nothing.
 */
export function isFirstVisit(): boolean {
  try {
    if (localStorage.getItem(WELCOME_SEEN_KEY)) return false;
    return !USAGE_KEYS.some((k) => hasContent(localStorage.getItem(k)));
  } catch {
    return false; // storage blocked: don't trap the visitor in a locked dialog
  }
}
