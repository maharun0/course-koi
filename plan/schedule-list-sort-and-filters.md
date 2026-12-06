# Plan: Sort strip, faculty search and day filter in the Schedule course list

Scope: the **Courses** sub-tab of the Schedule sidebar
([components/course-filter/ScheduleView.tsx](../components/course-filter/ScheduleView.tsx)).
Nothing here is built yet.

## What was asked
1. A sharp-cornered rectangle right after the course-list bar, holding four
   headers in one horizontal line: **Course · Section · Time · Faculty**.
   Default order is Course, then Section. Clicking a header sorts by it.
2. Search courses by **faculty** as well.
3. A **day filter** with chips `ST RA MW S T M W R A F`, laid out so it doesn't look clunky.

## Current state (what this builds on)
- Sidebar order today: Courses/Custom tabs, then the search input with the
  list-mode button ([ScheduleView.tsx:1206](../components/course-filter/ScheduleView.tsx#L1206)),
  then the course chips row with "Add course" (1234), then the optional add
  input (1307), then the scrolling list (1368).
- `displayedCourses` (1079) picks the base list by mode, drops excluded
  courses, filters by search (course code or section only) and then
  `.slice(0, 50)`. Search never looks at faculty.
- `allCourses` comes from `sortedData` in `app/page.tsx`, so it already carries
  the **List tab's** sort and filters. The new sort must stay local to this
  list and must not change the List tab.
- Data: `courses.csv` has `Days` values `ST` (924 rows), `MW` (918), `RA` (804),
  singles `W M R S T A F` (99-182 each), 34 rows with `STR` / `STWR`, and 231
  rows with no days. The faculty column holds **codes only** (`AWKM`, `FI`,
  ...; 901 distinct). There are no full names anywhere in the repo.

## Decisions and assumptions (correct me)
1. **Where the strip goes.** Directly above the scrolling list, under the chips
   row and the add input, so it reads as the list's header row. I read "the bun
   of course list" as the bar of course chips; if you meant something else, it
   is a one-line move.
2. **"Faculty name" means faculty code.** The data has no full names, so
   search matches the code (`awkm`, `fi`). Real names would need a code-to-name
   table that I don't have; say so if you can supply one and I'll add it.
3. **Day chips match the exact days string, multi-select, OR.** `ST` shows
   sections that meet Sun and Tue, `S` shows sections whose days are exactly
   `S` (typically labs). That keeps pairs and singles distinct, as your chip
   list does. `STR` / `STWR` rows (34) and no-day rows appear only when no day
   chip is on.
4. **Sorting is a three-click cycle per header:** ascending, descending, back to
   the default (Course then Section). One active sort at a time. Ties always
   fall back to course code, then numeric section.
5. **Sort and filter apply before the 50-row cap**, so "sort by Time" means the
   50 earliest, not the 50 first rows re-ordered.

## Part 1: Sort strip
**Look:** one full-width bar, `rounded-none`, 1px `border-rule`, `bg-rule-soft`,
~28px tall. Four equal cells separated by 1px `border-rule` dividers, with
`text-micro uppercase tracking-wide font-semibold`. The only sharp-cornered
element in an otherwise rounded sidebar, as requested.

| State | Header look |
|---|---|
| Default | all `text-ink-3`, no arrow; the strip's tooltip says "Sorted by course, then section" |
| Active | `text-accent`, `bg-accent/10`, small up/down arrow after the label |
| Hover | `text-ink`, `bg-rule` |

Each header is a `<button>` with `aria-sort` on the cell. Width fits the
sidebar (`w-96`): four cells of about 80px, labels `Course`, `Sect.`, `Time`,
`Faculty`.

**State:** `sort: { key: 'course' | 'section' | 'time' | 'faculty'; dir: 'asc' | 'desc' } | null`
in `ScheduleView`. Session only; not persisted, because the default order is the
useful resting state.

**Comparators**
- course: `courseCode` with `localeCompare` (numeric)
- section: numeric (`2` before `10`)
- time: start time of day (minutes) from the first slot of
  `parseCourseTime`, then days string; rows with an unparseable time go last
- faculty: code, case-insensitive; empty/TBA last

## Part 2: Faculty search
Extend the filter in `displayedCourses` to also match `facultyCode`. The
placeholder becomes "Search course, section or faculty...". Also match the
combined form so `cse115 fi` works? No: keep it to a single substring across the
three fields, which is predictable. Add `facultyCode` to the dependency list
unchanged (it is on the row).

## Part 3: Day filter (layout)
A third control in the search row, **not** a permanent chip block, so the cramped
sidebar doesn't grow taller:

```
[ Search course, section or faculty...  x ] [ All ] [ Days ]
```

- **Days button:** same chassis as the list-mode button (`h-9`, `rounded-control`,
  `border-rule`), calendar icon plus a count badge when active, accent border and
  text when any day is on. Text "Days" at `lg`, icon only below.
- **Popover** (opens under the button, reuses the toolbar menu's outside-click and
  Escape handling at ScheduleView.tsx:543; 288px wide, `shadow-float`, panel radius):

```
 Days                          Clear
 ┌──────┐ ┌──────┐ ┌──────┐
 │  ST  │ │  MW  │ │  RA  │      <- pairs: large, 3 columns
 └──────┘ └──────┘ └──────┘
 ┌──┐┌──┐┌──┐┌──┐┌──┐┌──┐┌──┐
 │ S││ M││ T││ W││ R││ A││ F│    <- singles: small, 7 columns
 └──┘└──┘└──┘└──┘└──┘└──┘└──┘
 Sun Mon Tue Wed Thu Sat Fri     <- ink-3 micro captions
```

  Pairs are grouped apart from singles because that is how NSU schedules them.
  Chips are toggles in the same `rounded-chip` language: off = `bg-rule-soft`,
  on = `bg-accent text-accent-ink`. Order follows your list: ST, RA, MW, then
  S, T, M, W, R, A, F, with captions so a letter is never ambiguous (R and A
  are the odd ones).
- **Active feedback outside the popover:** the badge count plus the strip below
  the search showing "Days: ST, MW  x" is not added; the badge is enough.
- Empty result under filters: "No sections match these filters" with a
  "Clear filters" link.
- Filter state is session-only (`useState<string[]>`), like the search term.

## Behaviour with existing features
- Works in all three list modes (Starred / All / My courses) and with the
  excluded-course minus state.
- Drag and drop, hover preview, locked-day blocking and the swap menu keep
  working: they operate on whatever rows are displayed.
- Switching tab or mode keeps sort and day filter; they are not tied to the mode.

## Files
| File | Change |
|---|---|
| `components/course-filter/ScheduleView.tsx` | sort state and strip, day filter state and popover, faculty in search, `displayedCourses` ordering and filtering |
| `utils/courseSort.ts` (new) | comparators and the day-match helper, kept out of the 2000-line component and unit-testable |
| `app/globals.css` | none expected |

## Verification
1. `tsc` and eslint on `ScheduleView.tsx` and `utils`.
2. On 127.0.0.1:3000 (storage cleared afterwards): default order is Course then
   Section; each header cycles asc, desc, default; sort by Time puts 08:00 rows
   first; the cap applies after sorting.
3. Search `awkm` returns only that faculty's sections; `fi` matches the code,
   and clearing restores the list.
4. Day chips: `ST` returns only ST rows, `ST`+`MW` returns both, `S` alone
   returns single-day S rows, clearing restores everything.
5. Check the sidebar at `lg` and at 390px: search row doesn't wrap, popover
   stays on screen, strip labels don't truncate.
6. Dev server on :3000 stays running.

## Open questions
1. Is the strip below the chips row what you meant by "after the bar of course list"?
2. Faculty by code is fine, or do you have a code-to-name list?
3. Are exact-match day chips right (`S` means only-Sunday sections)? The alternative
   is "meets on this day", where `S` would also include ST sections.
