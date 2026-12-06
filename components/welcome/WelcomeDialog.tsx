'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  FaSearch, FaCalendarCheck, FaLock, FaExchangeAlt, FaChair, FaSave,
  FaStar, FaBook, FaCheck, FaMinus, FaTimes, FaClipboardList, FaCompass, FaHandPointer,
} from 'react-icons/fa';
import { AllCoursesIcon, CourseListMode } from '@/components/course-filter/courseListMode';
import { isFirstVisit, WELCOME_SEEN_KEY } from '@/hooks/useFirstVisit';
import MiniSchedule from './MiniSchedule';
import MiniSwap from './MiniSwap';

const PAGE_COUNT = 4;

interface WelcomeFlowProps {
  /** Bumped by the bell menu's "Show me how to use" to replay the walkthrough. */
  replayKey: number;
  listMode: CourseListMode;
  onListModeChange: (mode: CourseListMode) => void;
  /** False until the course list has loaded, so the paste box can't run early. */
  dataReady: boolean;
  resolveCourseCode: (token: string) => string | null;
  addCourses: (tokens: string[]) => { added: string[]; existing: string[]; missing: string[] };
}

const FEATURES = [
  { icon: FaSearch, text: 'Search every section offered this semester' },
  { icon: FaCalendarCheck, text: 'See your week as a timetable, clashes flagged' },
  { icon: FaLock, text: 'Lock days you can’t attend' },
  { icon: FaExchangeAlt, text: 'Swap a section in one click' },
  { icon: FaChair, text: 'Seats, faculty and rooms at a glance' },
  { icon: FaSave, text: 'Saved in your browser. No account' },
];

const MODES: { mode: CourseListMode; name: string; blurb: string; icon: React.ComponentType<{ size?: number }> }[] = [
  { mode: 'all', name: 'All sections', blurb: 'Every section on offer, searchable', icon: AllCoursesIcon },
  { mode: 'starred', name: 'Starred', blurb: 'Only the sections you star', icon: FaStar },
  { mode: 'mine', name: 'My courses', blurb: 'Only the courses you add', icon: FaBook },
];

const SECTION_LABEL = 'text-micro uppercase tracking-wide font-semibold text-ink-3 mb-2';

/**
 * First-visit walkthrough: four pages in a native <dialog>. On a first visit it
 * is locked (no ✕, Esc and backdrop clicks do nothing) so the only way out is the
 * last page; a replay from the bell menu is dismissible and changes no data.
 *
 * The first-visit check lives here, in a component rendered first in the tree.
 * Effects run children-first, so this reads localStorage before the page's own
 * useLocalStorage hooks write their initial values over it.
 */
export default function WelcomeFlow({
  replayKey, listMode, onListModeChange, dataReady, resolveCourseCode, addCourses,
}: WelcomeFlowProps) {
  const [open, setOpen] = useState(false);
  const [locked, setLocked] = useState(false);
  const [page, setPage] = useState(0);
  const [modeChoice, setModeChoice] = useState<CourseListMode>(listMode);
  const [pasted, setPasted] = useState('');
  const dialogRef = useRef<HTMLDialogElement>(null);
  const nextRef = useRef<HTMLButtonElement>(null);
  const decided = useRef(false);

  // Decide once, after mount, so a returning visitor never sees a flash.
  useEffect(() => {
    if (decided.current) return;
    decided.current = true;
    const forced = new URLSearchParams(window.location.search).get('welcome') === '1';
    if (forced) {
      setLocked(false);
      setOpen(true);
    } else if (isFirstVisit()) {
      // Remembered the moment it is shown, so a reload mid-way never repeats it.
      // It can still be replayed from the bell menu.
      try { localStorage.setItem(WELCOME_SEEN_KEY, '1'); } catch { /* storage blocked */ }
      setLocked(true);
      setOpen(true);
    }
  }, []);

  // Replay requests from the bell menu.
  const lastReplay = useRef(replayKey);
  useEffect(() => {
    if (replayKey === lastReplay.current) return;
    lastReplay.current = replayKey;
    setPage(0);
    setLocked(false);
    setPasted('');
    setModeChoice(listMode);
    setOpen(true);
  }, [replayKey, listMode]);

  useEffect(() => {
    if (!open) return;
    const d = dialogRef.current;
    if (d && !d.open) {
      d.showModal();
      nextRef.current?.focus();
    }
  }, [open]);

  const applyMode = () => {
    if (modeChoice !== listMode) onListModeChange(modeChoice);
  };

  const finish = () => {
    applyMode();
    setOpen(false);
  };

  const goTo = (n: number) => {
    const next = Math.max(0, Math.min(PAGE_COUNT - 1, n));
    if (page === 2 && next !== 2) applyMode();
    setPage(next);
  };

  // Live read of the paste box: what would be added, and what wouldn't be found.
  const parsed = useMemo(() => {
    const tokens = pasted.split(/[\s,;]+/).filter(Boolean);
    const found = new Set<string>();
    const missing: string[] = [];
    for (const t of tokens) {
      const code = resolveCourseCode(t);
      if (code) found.add(code); else missing.push(t);
    }
    return { tokens, found: [...found], missing };
  }, [pasted, resolveCourseCode]);

  if (!open) return null;

  const addPasted = () => {
    if (parsed.found.length === 0) return;
    addCourses(parsed.tokens);
    finish();
  };

  return (
    <dialog
      ref={dialogRef}
      className="welcome-dialog"
      aria-labelledby="welcome-title"
      onCancel={(e) => { e.preventDefault(); if (!locked) setOpen(false); }}
      onClick={(e) => { if (e.target === e.currentTarget && !locked) setOpen(false); }}
    >
      <header className="flex items-center justify-between px-5 py-4 border-b border-rule shrink-0">
        <h2 id="welcome-title" className="text-lead font-semibold text-ink">Welcome to Course Koi</h2>
        {!locked && (
          <button
            type="button"
            onClick={() => setOpen(false)}
            aria-label="Close"
            className="w-7 h-7 flex items-center justify-center rounded-chip text-ink-3 hover:text-ink hover:bg-rule-soft cursor-pointer transition-colors duration-150"
          >
            <FaTimes size={13} />
          </button>
        )}
      </header>

      <div className="p-4 overflow-y-auto no-scrollbar" style={{ height: 'min(520px, 64vh)' }}>
        <div key={page} className="animate-page-in min-h-full flex flex-col">
          {page === 0 && <PageIntro />}
          {page === 1 && <PageReading />}
          {page === 2 && <PageMode choice={modeChoice} onChoose={setModeChoice} />}
          {page === 3 && (
            <PageStart
              pasted={pasted}
              setPasted={setPasted}
              parsed={parsed}
              dataReady={dataReady}
              onAdd={addPasted}
              onExplore={finish}
            />
          )}
        </div>
      </div>

      <footer className="flex items-center justify-between gap-3 px-5 border-t border-rule shrink-0 h-[54px]">
        <div className="flex items-center gap-3 min-w-0">
          <div className="flex items-center gap-1.5">
            {Array.from({ length: PAGE_COUNT }, (_, i) => (
              <button
                key={i}
                type="button"
                onClick={() => goTo(i)}
                aria-label={`Go to page ${i + 1}`}
                aria-current={i === page ? 'step' : undefined}
                className={`h-1.5 rounded-pill cursor-pointer transition-[width,background-color] duration-300 ease-spring ${i === page ? 'w-5 bg-accent' : 'w-1.5 bg-rule hover:bg-ink-3'}`}
              />
            ))}
          </div>
          <span className="font-mono text-mini text-ink-3 whitespace-nowrap">
            <span className="hidden sm:inline">Page {page + 1} of {PAGE_COUNT}</span>
            <span className="sm:hidden">{page + 1} / {PAGE_COUNT}</span>
          </span>
        </div>
        <div className="flex items-center gap-2">
          {page > 0 && (
            <button type="button" className="wbtn wbtn-secondary" onClick={() => goTo(page - 1)}>Back</button>
          )}
          <button
            ref={nextRef}
            type="button"
            className="wbtn wbtn-primary"
            disabled={page === PAGE_COUNT - 1}
            onClick={() => goTo(page + 1)}
          >
            Next
          </button>
        </div>
      </footer>
    </dialog>
  );
}

/* ── Page 1 ─────────────────────────────────────────────────────────────── */

function PageIntro() {
  return (
    <div className="flex flex-col items-center justify-center gap-5 flex-1">
      <MiniSchedule />
      <span className="font-display text-[26px] leading-none tracking-tight whitespace-nowrap flex items-baseline gap-[0.3em]">
        <span className="text-ink">Course</span>
        <span className="text-accent">Koi?</span>
      </span>
      <p className="text-body text-ink-2 text-center max-w-md">
        Find NSU sections that fit together and build a clash-free weekly schedule.
      </p>
      <ul className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-2.5 w-full max-w-lg">
        {FEATURES.map(({ icon: Icon, text }, i) => (
          <li key={text} className="cell-enter flex items-center gap-2.5" style={{ ['--i' as string]: String(i + 8) }}>
            <Icon size={13} className="text-accent shrink-0" />
            <span className="text-mini text-ink-2">{text}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/* ── Page 2 ─────────────────────────────────────────────────────────────── */

const KEY: [string, string][] = [
  ['Course and section', 'the bold top line'],
  ['Faculty initials', 'just below it'],
  ['Room', 'the pill at the bottom'],
  ['Colour', 'one per course, and its lab matches'],
];

const SEATS = [
  { label: '20 or more seats', color: 'bg-ok', text: 'text-ok', width: '92%' },
  { label: '5 to 19 seats', color: 'bg-warn', text: 'text-warn', width: '52%' },
  { label: 'Under 5 seats', color: 'bg-bad', text: 'text-bad', width: '16%' },
];

function Marker({ n, side, className = '' }: { n: number; side: 'left' | 'right'; className?: string }) {
  return (
    <span
      className={`cell-enter absolute ${side === 'right' ? '-right-[34px] top-1/2 -translate-y-1/2' : '-left-[28px]'} ${className} w-5 h-5 rounded-pill bg-accent text-accent-ink text-micro font-bold flex items-center justify-center ring-2 ring-raised`}
      style={{ ['--i' as string]: String(n + 4) }}
    >
      {n}
    </span>
  );
}

function PageReading() {
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-x-8 gap-y-6">
      <section className="flex flex-col gap-5">
        <div>
          <h3 className={SECTION_LABEL}>Anatomy of a block</h3>
          <div className="relative ml-7 mr-10 mt-2 mb-1 max-w-[240px]">
            <div className="cell-enter rounded-chip bg-cat-4 text-white px-4 py-4 shadow-hover flex flex-col gap-3">
              <p className="relative text-lead font-semibold leading-tight">
                EEE141 · 11
                <Marker n={1} side="right" />
              </p>
              <p className="relative text-body opacity-90">
                AbO
                <Marker n={2} side="right" />
              </p>
              <div className="relative">
                <span className="rounded-pill bg-white/20 px-2.5 py-0.5 text-mini font-mono">NAC 502</span>
                <Marker n={3} side="right" />
              </div>
            </div>
            <Marker n={4} side="left" className="top-1/2 -translate-y-1/2" />
          </div>
          <ol className="mt-3 flex flex-col gap-1.5">
            {KEY.map(([term, desc], i) => (
              <li key={term} className="cell-enter flex items-baseline gap-2.5" style={{ ['--i' as string]: String(i + 2) }}>
                <span className="w-4 h-4 shrink-0 translate-y-0.5 rounded-pill bg-accent/15 text-accent text-micro font-bold flex items-center justify-center">{i + 1}</span>
                <span className="text-mini text-ink-2"><strong className="font-semibold text-ink">{term}</strong> · {desc}</span>
              </li>
            ))}
          </ol>
        </div>

        <div className="cell-enter flex items-start gap-3 rounded-control border border-accent/30 bg-accent/10 px-3 py-2.5" style={{ ['--i' as string]: '10' }}>
          <FaHandPointer size={14} className="text-accent mt-0.5 shrink-0" />
          <p className="text-mini text-ink-2">
            <strong className="font-semibold text-ink">Tip:</strong> click a section to add it, or drag it from the list onto the schedule and drop it anywhere. It lands in its own slot.
          </p>
        </div>
      </section>

      <div className="flex flex-col gap-6">
        <section>
          <h3 className={SECTION_LABEL}>Course chips: tap to cycle</h3>
          <ul className="flex flex-col gap-2">
            <li className="cell-enter flex items-center gap-3" style={{ ['--i' as string]: '2' }}>
              <span className="w-24 text-center rounded-chip border border-rule bg-surface px-2.5 py-1 text-mini font-mono text-ink">CSE115</span>
              <span className="text-mini text-ink-2">Normal: included by default</span>
            </li>
            <li className="cell-enter flex items-center gap-3" style={{ ['--i' as string]: '3' }}>
              <span className="w-24 flex items-center justify-center gap-1.5 rounded-chip border border-accent bg-accent/10 px-2.5 py-1 text-mini font-mono text-accent">
                <FaCheck size={9} /> MAT120
              </span>
              <span className="text-mini text-ink-2">Tick: show only ticked courses</span>
            </li>
            <li className="cell-enter flex items-center gap-3" style={{ ['--i' as string]: '4' }}>
              <span className="w-24 flex items-center justify-center gap-1.5 rounded-chip border border-bad/50 bg-bad/10 px-2.5 py-1 text-mini font-mono text-bad line-through">
                <FaMinus size={9} className="no-underline" /> PHY107
              </span>
              <span className="text-mini text-ink-2">Minus: hide it from the list</span>
            </li>
          </ul>
        </section>

        <section>
          <h3 className={SECTION_LABEL}>Seats left</h3>
          <ul className="flex flex-col gap-2">
            {SEATS.map((s, i) => (
              <li key={s.label} className="flex items-center gap-3">
                <span className="w-24 h-1.5 rounded-pill bg-rule-soft overflow-hidden shrink-0">
                  <span className={`bar-fill block h-full rounded-pill ${s.color}`} style={{ width: s.width, ['--i' as string]: String(i) }} />
                </span>
                <span className={`text-mini font-medium ${s.text}`}>{s.label}</span>
              </li>
            ))}
          </ul>
        </section>

        <section>
          <h3 className={SECTION_LABEL}>Day lock</h3>
          <div className="cell-enter flex items-start gap-3" style={{ ['--i' as string]: '8' }}>
            <span className="w-7 h-7 shrink-0 rounded-chip border border-rule bg-surface flex items-center justify-center text-ink-2">
              <FaLock size={12} />
            </span>
            <p className="text-mini text-ink-2">
              Lock a day and every section on it is disabled. Unlock to bring them back.
            </p>
          </div>
        </section>
      </div>
    </div>
  );
}

/* ── Page 3 ─────────────────────────────────────────────────────────────── */

function PageMode({ choice, onChoose }: { choice: CourseListMode; onChoose: (m: CourseListMode) => void }) {
  return (
    <div className="flex flex-col justify-center flex-1">
      <div className="text-center mb-4">
        <p className="text-body font-semibold text-ink flex items-center justify-center gap-2">
          <FaCompass size={14} className="text-accent" /> How do you want to browse?
        </p>
        <p className="text-mini text-ink-3 mt-1">
          This is the list your courses start from. You can switch any time with the toggle above the course list.
        </p>
      </div>
      <fieldset className="grid grid-cols-1 sm:grid-cols-3 gap-2 w-full max-w-[820px] mx-auto">
        <legend className="sr-only">Default course list</legend>
        {MODES.map(({ mode, name, blurb, icon: Icon }, i) => {
          const selected = choice === mode;
          return (
            <label key={mode} className="cell-enter block cursor-pointer" style={{ ['--i' as string]: String(i) }}>
              <input
                type="radio"
                name="welcome-mode"
                value={mode}
                checked={selected}
                onChange={() => onChoose(mode)}
                className="peer sr-only"
              />
              <span
                className={`relative flex flex-col items-center text-center gap-2 px-3 py-4 rounded-control border bg-raised shadow-rest transition-[transform,box-shadow,border-color] duration-150 ease-spring hover:-translate-y-px hover:shadow-hover active:scale-[0.99] peer-focus-visible:ring-2 peer-focus-visible:ring-accent ${selected ? 'border-accent shadow-glow' : 'border-rule hover:border-accent/50'}`}
              >
                <span className={`relative w-16 h-16 rounded-pill flex items-center justify-center text-ink-2 transition-colors duration-150 ${selected ? 'bg-accent/15 text-accent' : 'bg-rule-soft'}`}>
                  <Icon size={30} />
                  {selected && (
                    <span key={choice} className="check-pop absolute -bottom-0.5 -right-0.5 w-5 h-5 rounded-pill bg-accent text-accent-ink flex items-center justify-center ring-2 ring-raised">
                      <FaCheck size={10} />
                    </span>
                  )}
                </span>
                <span className="text-body font-medium text-ink">{name}</span>
                <span className="text-micro text-ink-3">{blurb}</span>
              </span>
            </label>
          );
        })}
      </fieldset>
    </div>
  );
}

/* ── Page 4 ─────────────────────────────────────────────────────────────── */

interface PageStartProps {
  pasted: string;
  setPasted: (v: string) => void;
  parsed: { tokens: string[]; found: string[]; missing: string[] };
  dataReady: boolean;
  onAdd: () => void;
  onExplore: () => void;
}

function PageStart({ pasted, setPasted, parsed, dataReady, onAdd, onExplore }: PageStartProps) {
  const hasText = pasted.trim().length > 0;
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 flex-1">
      <section className="flex flex-col gap-3 pb-5 md:pb-0 md:pr-6 border-b md:border-b-0 md:border-r border-rule">
        <div className="flex items-center gap-2 text-ink">
          <FaClipboardList size={14} className="text-accent shrink-0" />
          <h3 className="text-body font-semibold">Add the courses you’re taking</h3>
        </div>
        <p className="text-mini text-ink-3">
          Paste them in any order, any case, with or without commas. We’ll match each one.
        </p>
        <textarea
          value={pasted}
          onChange={(e) => setPasted(e.target.value)}
          rows={5}
          spellCheck={false}
          placeholder="eee111, eee111L cse499b his102"
          aria-label="Courses to add"
          className="w-full flex-1 min-h-24 resize-none rounded-control border border-rule bg-surface px-3 py-2 text-body font-mono text-ink placeholder:text-ink-3 focus:border-accent focus-visible:outline-none! transition-colors duration-150"
        />
        <p className="text-mini min-h-4 text-ink-3" aria-live="polite">
          {!dataReady
            ? 'Loading the course list…'
            : !hasText
              ? ''
              : parsed.found.length > 0
                ? <>
                    <span className="text-ok font-medium">{parsed.found.length} recognised</span>
                    {parsed.missing.length > 0 && <span className="text-bad"> · couldn’t find {parsed.missing.join(', ')}</span>}
                  </>
                : <span className="text-bad">Couldn’t find {parsed.missing.join(', ')}</span>}
        </p>
        <button
          type="button"
          className="wbtn wbtn-primary w-full mt-auto"
          disabled={!dataReady || parsed.found.length === 0}
          onClick={onAdd}
        >
          Add courses
        </button>
      </section>

      <section className="flex flex-col gap-3 pt-5 md:pt-0 md:pl-6">
        <div className="flex items-center gap-2 text-ink">
          <FaCompass size={14} className="text-accent shrink-0" />
          <h3 className="text-body font-semibold">Explore first</h3>
        </div>
        <p className="text-mini text-ink-3">
          Browse the sections and click one to drop it into your week. Add courses whenever you like.
        </p>
        <MiniSwap />
        <ul className="flex flex-col gap-1.5">
          {['No account needed', 'Everything is saved in your browser', 'Change anything later'].map((t, i) => (
            <li key={t} className="cell-enter flex items-center gap-2 text-mini text-ink-2" style={{ ['--i' as string]: String(i + 4) }}>
              <FaCheck size={10} className="text-ok shrink-0" /> {t}
            </li>
          ))}
        </ul>
        <button type="button" className="wbtn wbtn-primary w-full mt-auto" onClick={onExplore}>
          Start exploring
        </button>
      </section>
    </div>
  );
}
