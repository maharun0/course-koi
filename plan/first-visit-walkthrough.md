# Plan: First-visit welcome walkthrough

A 4-page modal shown once to a brand-new visitor, adapted from the NSU Planner
welcome flow (same token system, so the look carries over almost 1:1).
Nothing here is built yet. This is the plan to approve.

## Goal
A new visitor should understand in about 20 seconds what Course Koi does, choose
how they want to start, and land in the app with their first courses already in.
It must feel calm and professional, and it must never nag a returning user.

## Non-goals
- No account or sign-in step. Course Koi has none, so the sign-in row and the
  sign-in card from the source spec are dropped.
- No spotlight or coach-mark tour in this phase (see "Optional phase 2").
- No auto-open on a replay. The user asks for it.

## Why the source spec fits
`app/globals.css` already defines the same tokens: canvas, surface, raised,
rule, ink, accent, ok, `--radius-panel` (20px), `--shadow-float`, `--shadow-glow`,
`--ease-spring` and `bg-accent-gradient`. The `font-display` wordmark is
Orbitron standing in for Asimovian (`app/layout.tsx`). Existing keyframes are
`fade-in`, `fade-in-down` and `fade-in-up`. There is **no**
`prefers-reduced-motion` handling yet, so this work adds it.

## The four pages
Fixed body height `min(520px, 64vh)` so the dialog never resizes. Dialog is 880px
wide, max `100vw - 32px`. Header: "Welcome to Course Koi".

### 1. What this is
Vertically centred, gap 20.
1. **MiniSchedule**: a text-free weekly grid drawn with shapes. Five day
   columns, 4 course blocks in the real block colours and radius. Blocks pop in
   one after another (`cell-enter` stagger). A dashed ghost block sits in a free
   slot, echoing the hover preview.
2. **Wordmark** "Course Koi" in `font-display`, accent, 26px.
3. **Tagline**: "Find NSU sections that fit together and build a clash-free
   weekly schedule."
4. **Feature grid** (2 columns, accent icon plus mini ink-2 text):
   - Search every section offered this semester (Spring 2027)
   - See your week as a timetable, with clashes flagged
   - Lock days you can't attend, and they disable clashing sections
   - Swap a section in one click
   - Seats, faculty and rooms at a glance
   - Saved in your browser. No account.

### 2. How to read the schedule
- **Anatomy of a block**: one real-looking block (`EEE141 · 11`, faculty line,
  room pill) with a 2x2 key under it, one line per part. Mirrors the bold
  code, lighter faculty and room pill hierarchy already in ScheduleView.
- **Course chips**: the three states in a row (normal = included, tick = pinned,
  minus = excluded), each with one line.
- **Seats colour key**: green 20 or more, amber 5-19, red under 5 (`seatAvailabilityColor`).
- **Day lock**: a small lock icon with "Lock a day and sections on that day are disabled."
- Section labels are mini, uppercase, tracking-wide, ink-3. Two columns, one on mobile.

### 3. Choose how you want to browse
Replaces the "department" page. Same radio-card pattern: real radio group, arrow
keys work, 3 cards in one row (stacked on mobile).
- **All sections** (`AllCoursesIcon`), **Starred**, **My courses**.
- Card: raised, rule border, 64px round badge with a 40px icon, name (mini
  medium), one-line description in ink-3.
- Preselected: **All**, the existing default.
- The choice is written to `lastCourseListMode` **on leaving the page**, so
  it becomes the remembered mode.
- The heading line says it can be changed any time from the course list toggle.
- States, as in the source spec: hover lifts 1px with a 50% accent border;
  press scale 0.99; selected has an accent border, glow, a 16% accent badge
  and a 20px check circle with `check-pop`; 2px accent focus ring.

### 4. Pick a starting point
Two equal columns split by a vertical rule (stacked on mobile). Both end in a
full-width primary button pinned with `mt-auto`.
- **Left, "Add the courses you're taking"**: a paste box that accepts messy input
  such as `eee111, eee111L cse499b cse498r his102`, using the existing bulk
  `addCourses` (case-insensitive, with or without commas). Shows a live
  "3 recognised, 1 not found" hint. **Next** is disabled until there is text.
- **Right, "Explore first"**: **MiniSwap**, a 186px panel playing a looping
  gesture: a section row in a list is picked, a ghost block appears dashed in
  the grid, then lands solid. This is the `mini-drag` analogue and reuses its
  keyframe timings (3.4s loop). Below it, three green check lines: no account,
  saved in your browser, change anything later. **Start exploring** closes the dialog.
- Neither button adds sample data. Course Koi has no "first year" to fill, so an
  empty schedule is correct. The empty-state overlay already guides from there.

## Footer (all pages)
Fixed 38px, top rule. Left: page dots (6x6 pills, current one stretches to 20px
in accent over 300ms, clickable) then "Page n of 4" in mono mini ink-3. Right: Back
(secondary, hidden on page 1) and Next (primary gradient, compact `4px 14px`).
On page 4 Next stays visible but disabled at 45% so nothing shifts.

## Motion (all `--ease-spring`)
| What | Animation | Timing |
|---|---|---|
| Dialog open | fade + rise 6px | 220ms |
| Page change | `page-in`, keyed on page so it replays on Back too | 260ms |
| Lists | `cell-enter`, +18ms per item | 220ms |
| MiniSchedule blocks | `cell-enter` stagger, then ghost block pulse | 240ms + 60ms each |
| Mode selected | `check-pop` scale 0.4 to 1 | 220ms |
| Dots | width 6 to 20px | 300ms |
| MiniSwap | `mini-drag` and `mini-cell-glow` loop | 3.4s |
| Buttons | hover lift 1px + glow, press 0.98 | 180ms / 80ms |

Reduced motion: a global `@media (prefers-reduced-motion: reduce)` block
collapses animations and transitions to 0.01ms. MiniSwap renders its final
frame statically (block resting, accent border).

## Behaviour rules
- **First visit only.** Show when none of these keys exist: `courseKoi_welcomeSeen`,
  `savedCourses`, `starredCourses`, `courseKoi_schedule`. An existing user with data
  never sees it. Set `courseKoi_welcomeSeen` when the dialog is finished.
- **No flash.** Decide in a `useEffect` reading localStorage directly, after
  mount, and render nothing until decided. `useLocalStorage` loads in an effect,
  so don't rely on its initial values for this.
- **Locked on first visit.** No close button. Esc (`onCancel` preventDefault) and
  backdrop clicks do nothing. The only exit is page 4. A **replay** is dismissible.
- **Replay entry.** A "Show me how to use" item in the bell menu footer, plus
  `?welcome=1` for testing. A replay changes nothing: it doesn't re-add courses,
  and Next on page 3 still applies the chosen list mode.
- **State in the app.** `page` lives in `app/page.tsx` state, not inside the
  dialog, so a re-mount can't reset it.
- **One interruption at a time.** The welcome dialog opens first. The bell's unread
  badge and the NSU Planner nudge stay passive until it is closed.
- **Device.** Phones still get the list tab by default (existing logic); the
  welcome copy is device-neutral. At under 640px the footer text shortens to
  "n / 4", and the pages that were two columns stack.

## Files
| File | Change |
|---|---|
| `components/welcome/WelcomeDialog.tsx` | new: shell, footer, 4 pages, paste box |
| `components/welcome/MiniSchedule.tsx`, `MiniSwap.tsx` | new: shape-only illustrations |
| `app/globals.css` | add `page-in`, `cell-enter`, `bar-fill`, `check-pop`, `mini-drag`, `mini-cell-glow`, reduced-motion block, `.welcome-*` helpers |
| `app/page.tsx` | first-visit decision, `welcomeOpen` / `welcomePage` state, pass `addCourses` and `changeListMode`, mount dialog |
| `components/NotificationBell.tsx` | "Show me how to use" replay action (needs an `onReplayWelcome` prop) |
| `utils/` or `hooks/` | small `useFirstVisit` helper for the localStorage check |

Native `<dialog>` with `showModal()` is used, per the source spec. The
existing modals are `fixed inset-0` divs, but `<dialog>` gives focus trap and Esc
handling for free, and the HTML top layer avoids z-index fights with the
`z-[101]` overlays in ScheduleView.

## Verification
1. `npx tsc --noEmit` and lint on `components/welcome`, `app`.
2. On **http://127.0.0.1:3000** (not localhost:3000, which holds the user's real
   data): `localStorage.clear()`, reload, walk all 4 pages. Check no flash on
   reload with data present, locked Esc and backdrop, dots navigation, Back replay
   of `page-in`, paste box hint, list mode persisting after finish.
3. Widths 390 / 800 / 1400, light and dark, and reduced motion emulated.
4. Replay from the bell: dismissible, no data changed.
5. `localStorage.clear()` afterwards, and leave the dev server on :3000 running.

## Decisions for you
1. **Follow-up after the welcome.** The source flow ends with a one-time corner
   card. I'd skip it here, because NSU Planner is already promoted in the navbar,
   the bell and the schedule footer. Say if you want a corner "tip" card anyway.
2. **Optional phase 2.** A short spotlight tour (Add course, lock a day, swap a
   section) that starts when the dialog closes. I'd hold it until you've seen how
   the welcome feels.
3. **Wordmark font.** Orbitron stays as the Asimovian stand-in unless you've
   added the real font.
