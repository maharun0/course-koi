'use client';

import { useMemo, useState, useEffect, useRef, memo } from 'react';
import { CourseRow } from '@/types/course';
import { parseCourseTime } from '@/utils/timeUtils';
import { seatAvailabilityColor } from '@/utils/courseDisplay';
import { FaCopy, FaDownload, FaCheck, FaTimes, FaClipboard, FaFileImport, FaFileExport, FaCloudUploadAlt, FaFileCode, FaStar, FaChalkboardTeacher, FaChair, FaMapMarkerAlt, FaPlus, FaSearch, FaArrowRight, FaChevronDown, FaRegCalendarPlus, FaLock, FaLockOpen, FaMinus, FaCalendarAlt, FaArrowUp, FaArrowDown, FaSort } from 'react-icons/fa';
import { createPortal } from 'react-dom';
import { toPng, toBlob } from 'html-to-image';
import { CourseListMode, CourseListModeButton } from './courseListMode';
import { useLocalStorage } from '@/hooks/useLocalStorage';
import { SortKey, SortState, DAY_PAIRS as FILTER_PAIRS, DAY_SINGLES, sortCourses, matchesDays, matchesSearch } from '@/utils/courseSort';

interface ScheduleViewProps {
    courses: CourseRow[]; // This represents starred courses
    allCourses: CourseRow[]; // New prop for all courses
    allRows: CourseRow[]; // every offered section, unfiltered (for the section swapper)
    savedCourses: CourseRow[]; // "My Courses" added via the sidebar
    starredCourses: CourseRow[];
    toggleStar: (course: CourseRow) => void;
    listMode: CourseListMode; // shared, remembered course-list mode (All by default)
    onListModeChange: (mode: CourseListMode) => void;
    courseOptions: string[]; // every offered course code, for the add-course picker
    addCourse: (code?: string) => void;
    addCourses: (tokens: string[]) => { added: string[]; existing: string[]; missing: string[] };
    removeCourse: (courseCode: string) => void;
}

// Define the standard time slots requested
const TIME_SLOTS = [
    { label: "08:00 AM", start: 8 * 60, end: 9 * 60 + 30 },
    { label: "09:40 AM", start: 9 * 60 + 40, end: 11 * 60 + 10 },
    { label: "11:20 AM", start: 11 * 60 + 20, end: 12 * 60 + 50 },
    { label: "01:00 PM", start: 13 * 60, end: 14 * 60 + 30 },
    { label: "02:40 PM", start: 14 * 60 + 40, end: 16 * 60 + 10 },
    { label: "04:20 PM", start: 16 * 60 + 20, end: 17 * 60 + 50 },
    { label: "06:00 PM", start: 18 * 60, end: 19 * 60 + 30 },
];

const DAYS = ['Sat', 'Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri'];
// JS Date#getDay() index (0=Sun...6=Sat) -> our DAYS labels, for defaulting
// the mobile single-day view to today.
const DAY_OF_WEEK_TO_LABEL = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

// Lab sections are the theory code plus a trailing L (CSE115 -> CSE115L).
const isLabCode = (code: string) => /^[A-Za-z]{2,4}\d{3}L$/.test(code);

// NSU day codes: S=Sun, M=Mon, T=Tue, W=Wed, R=Thu, F=Fri, A=Sat. Sections
// almost always meet on one of these pairs, so free days read best grouped this way.
const DAY_LETTER: Record<string, string> = { Sat: 'A', Sun: 'S', Mon: 'M', Tue: 'T', Wed: 'W', Thu: 'R', Fri: 'F' };
const DAY_PAIRS: { code: string; days: [string, string] }[] = [
    { code: 'ST', days: ['Sun', 'Tue'] },
    { code: 'MW', days: ['Mon', 'Wed'] },
    { code: 'RA', days: ['Thu', 'Sat'] },
];

const START_OF_DAY = 8 * 60; // 08:00 AM
const END_OF_DAY = 19 * 60 + 30; // 07:30 PM (End of last slot)
const TOTAL_MINS = END_OF_DAY - START_OF_DAY;

// Category palette (DESIGN.md §1) — 4 vivid, distinguishable hues, cycled
// across the courses on a schedule. Neutral cat-6 is reserved for generic
// "Custom" blocks below.
const CATEGORY_COLORS = ['bg-cat-1', 'bg-cat-2', 'bg-cat-3', 'bg-cat-4'];

function ScheduleView({ courses, allCourses, allRows, savedCourses, starredCourses, toggleStar, listMode, onListModeChange, courseOptions, addCourse, addCourses, removeCourse }: ScheduleViewProps) {
    const [selectedCourses, setSelectedCourses] = useState<CourseRow[]>([]);
    const [sidebarTab, setSidebarTab] = useState<'courses' | 'custom'>('courses');
    const [searchTerm, setSearchTerm] = useState('');
    const [courseListMode, setCourseListMode] = useState<CourseListMode>(listMode);
    // Follow the shared mode: it is restored from the last visit on load, and
    // also changes when the List tab's own button is used.
    useEffect(() => {
        setCourseListMode(listMode);
        if (listMode !== 'mine') setSelectedMyCourses([]);
    }, [listMode]);
    const [hoveredCourse, setHoveredCourse] = useState<CourseRow | null>(null);
    // Drag a section from the list onto the schedule: it lands in its own slots.
    const [dragCourse, setDragCourse] = useState<CourseRow | null>(null);
    const [dropOver, setDropOver] = useState(false);
    // Course-list sort (null = default: course, then section) and day filter.
    // Local to this list; the List tab keeps its own sorting.
    const [listSort, setListSort] = useState<SortState | null>(null);
    const [dayFilter, setDayFilter] = useState<string[]>([]);
    const [daysOpen, setDaysOpen] = useState(false);
    const daysRef = useRef<HTMLDivElement>(null);
    // Header click: ascending, then descending, then back to the default order.
    const cycleSort = (key: SortKey) => {
        setListSort(prev => !prev || prev.key !== key ? { key, dir: 'asc' } : prev.dir === 'asc' ? { key, dir: 'desc' } : null);
    };
    const toggleDayFilter = (code: string) => setDayFilter(prev => prev.includes(code) ? prev.filter(d => d !== code) : [...prev, code]);
    // Ticked chips: when any are ticked, "My courses" lists only those.
    const [selectedMyCourses, setSelectedMyCourses] = useState<string[]>([]);
    // Inline "add course" picker shown under the saved-course chips.
    const [addOpen, setAddOpen] = useState(false);
    const [addTerm, setAddTerm] = useState('');
    // Section swapper: opened by clicking a class block in the grid.
    const [swapMenu, setSwapMenu] = useState<{ course: CourseRow; rect: { top: number; bottom: number; left: number } } | null>(null);
    const [addNote, setAddNote] = useState<{ text: string; ok: boolean } | null>(null);
    // Mobile-only: which single day is shown in the schedule grid. Desktop
    // (md and up) always shows all 7 days regardless of this value.
    const [selectedDay, setSelectedDay] = useState<string>(() => DAY_OF_WEEK_TO_LABEL[new Date().getDay()]);

    // Custom Event State
    const [customTag, setCustomTag] = useState('');
    const [customDays, setCustomDays] = useState<string[]>([]);
    const [customStartTime, setCustomStartTime] = useState('08:00');
    const [customEndTime, setCustomEndTime] = useState('10:00');

    const [notification, setNotification] = useState<{ message: string; type: 'error' | 'success' } | null>(null);
    const scheduleRef = useRef<HTMLDivElement>(null);
    const [isLoaded, setIsLoaded] = useState(false);
    const [showImportModal, setShowImportModal] = useState(false);
    const [exportExpanded, setExportExpanded] = useState(false);
    const [copyExpanded, setCopyExpanded] = useState(false);
    const toolbarRef = useRef<HTMLDivElement>(null);
    // Days the student has ruled out: no class section on a locked day can be taken.
    // Courses hidden from the section list (the red "−" on a course chip). Only
    // affects what is listed: sections already on the schedule stay put.
    const [excludedCourses, setExcludedCourses] = useLocalStorage<string[]>('courseKoi_excludedCourses', []);
    const [lockedDays, setLockedDays] = useLocalStorage<string[]>('courseKoi_lockedDays', []);
    const [importText, setImportText] = useState('');
    const fileInputRef = useRef<HTMLInputElement>(null);

    // Edit Mode State
    const [editingId, setEditingId] = useState<string | null>(null);

    // --- DRAG & DROP STATE ---
    interface DragState {
        isDragging: boolean;
        mode: 'move' | 'resize' | 'resize-top' | null;
        courseId: string | null;
        originalCourse: CourseRow | null;
        startY: number;
        startTop: number;   // %
        startHeight: number; // %
        currentTop: number; // %
        currentHeight: number; // %
        originalDay: string;
        currentDay: string;
        startMins: number;
        endMins: number;
    }

    const [dragState, setDragState] = useState<DragState>({
        isDragging: false,
        mode: null,
        courseId: null,
        originalCourse: null,
        startY: 0,
        startTop: 0,
        startHeight: 0,
        currentTop: 0,
        currentHeight: 0,
        originalDay: '',
        currentDay: '',
        startMins: 0,
        endMins: 0,
    });

    // --- HOVER GAP DETECTION ---
    const [hoverState, setHoverState] = useState<{ day: string; mins: number } | null>(null);

    // Helpers
    const minutesToTimeStr = (totalMins: number): string => {
        // Clamp
        totalMins = Math.max(START_OF_DAY, Math.min(END_OF_DAY, totalMins));

        const h = Math.floor(totalMins / 60);
        const m = Math.round(totalMins % 60);
        const ampm = h >= 12 ? 'PM' : 'AM';
        const h12 = h % 12 || 12;
        return `${h12.toString().padStart(2, '0')}:${m.toString().padStart(2, '0')} ${ampm}`;
    };

    const finishDrag = () => {
        if (!dragState.originalCourse || !dragState.courseId) {
            setDragState(prev => ({ ...prev, isDragging: false }));
            return;
        }

        const startMins = START_OF_DAY + (dragState.currentTop / 100) * TOTAL_MINS;
        const endMins = startMins + (dragState.currentHeight / 100) * TOTAL_MINS;

        let s = Math.round(startMins / 5) * 5;
        let e = Math.round(endMins / 5) * 5;

        if (s < START_OF_DAY) { const diff = e - s; s = START_OF_DAY; e = s + diff; }
        if (e > END_OF_DAY) { const diff = e - s; e = END_OF_DAY; s = e - diff; }
        if (s < START_OF_DAY) s = START_OF_DAY;

        const timeStr = `${minutesToTimeStr(s)} - ${minutesToTimeStr(e)}`;

        const dayLetterMap: Record<string, string> = { 'Mon': 'M', 'Tue': 'T', 'Wed': 'W', 'Thu': 'R', 'Fri': 'F', 'Sat': 'A', 'Sun': 'S' };
        const newDayLetter = dayLetterMap[dragState.currentDay] || 'M';

        const original = dragState.originalCourse;
        const origDayBlock = dayLetterMap[dragState.originalDay];

        const remainingDays = original.days.replace(origDayBlock, '');

        let newCourses = [...selectedCourses];

        if (remainingDays.length === 0) {
            newCourses = newCourses.filter(c => c.id !== original.id);
        } else {
            const idx = newCourses.findIndex(c => c.id === original.id);
            if (idx !== -1) {
                newCourses[idx] = { ...original, days: remainingDays };
            }
        }

        const newId = remainingDays.length > 0 ? `custom-${original.courseCode}-${Date.now()}` : original.id;

        const newEntry: CourseRow = {
            ...original,
            id: newId,
            days: newDayLetter,
            time: `${newDayLetter} ${timeStr}`,
            color: original.color
        };

        newCourses.push(newEntry);
        setSelectedCourses(newCourses);

        setDragState(prev => ({ ...prev, isDragging: false, courseId: null }));
    };

    // Global Mouse Handlers for Drag
    useEffect(() => {
        if (!dragState.isDragging) return;

        const handleMouseMove = (e: MouseEvent) => {
            if (!scheduleRef.current) return;
            const dy = e.clientY - dragState.startY;
            // Approximate content height based on Viewport/Start
            // Better: use relative % change if we knew px height.
            // Let's assume height is fixed or calculate from ref?
            // The ref is the container.
            // The day columns are 100% height.
            const gridRect = scheduleRef.current.getBoundingClientRect();
            const contentHeight = gridRect.height - 32; // Header

            const dPct = (dy / contentHeight) * 100;
            const dMins = (dPct / 100) * TOTAL_MINS;

            setDragState(prev => {
                let newStart = prev.startMins;
                let newEnd = prev.endMins;

                if (prev.mode === 'move') {
                    const snap = 5;
                    const rawNewStart = prev.startMins + dMins;
                    const snappedStart = Math.round(rawNewStart / snap) * snap;
                    const diff = snappedStart - prev.startMins;
                    newStart = prev.startMins + diff;
                    newEnd = prev.endMins + diff;
                } else if (prev.mode === 'resize') {
                    const snap = 5;
                    const rawNewEnd = prev.endMins + dMins;
                    newEnd = Math.round(rawNewEnd / snap) * snap;
                    if (newEnd - newStart < 15) newEnd = newStart + 15;
                } else if (prev.mode === 'resize-top') {
                    const snap = 5;
                    const rawNewStart = prev.startMins + dMins;
                    newStart = Math.round(rawNewStart / snap) * snap;
                    if (newEnd - newStart < 15) newStart = newEnd - 15;
                }

                const newTop = ((newStart - START_OF_DAY) / TOTAL_MINS) * 100;
                const newHeight = ((newEnd - newStart) / TOTAL_MINS) * 100;

                return {
                    ...prev,
                    currentTop: newTop,
                    currentHeight: newHeight,
                };
            });
        };

        const handleMouseUp = () => {
            finishDrag();
        };

        window.addEventListener('mousemove', handleMouseMove);
        window.addEventListener('mouseup', handleMouseUp);

        return () => {
            window.removeEventListener('mousemove', handleMouseMove);
            window.removeEventListener('mouseup', handleMouseUp);
        };
        // Added startY, logic is safe. finishDrag is stable if we don't wrap it or if we ignore it.
        // Actually, finishDrag depends on selectedCourses, so wrapping in useCallback is better but complex.
        // Let's suppress the warning for the complex closure for now OR just include finishDrag and wrap finishDrag.
        // Making finishDrag a dependency means we need to wrap finishDrag in useCallback.
        // AND finishDrag depends on dragState. So it changes often? No, finishDrag reads value from state?
        // dragging state update is fine.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [dragState.isDragging, dragState.startY]);

    const handleDragStart = (e: React.MouseEvent, course: CourseRow, day: string, slot: { start: number, end: number }, top: string, height: string, type: 'move' | 'resize' | 'resize-top') => {
        e.stopPropagation();
        e.preventDefault();

        const t = parseFloat(top);
        const h = parseFloat(height);

        setDragState({
            isDragging: true,
            mode: type,
            courseId: course.id,
            originalCourse: course,
            startY: e.clientY,
            startTop: t,
            startHeight: h,
            currentTop: t,
            currentHeight: h,
            originalDay: day,
            currentDay: day,
            startMins: slot.start,
            endMins: slot.end,
        });
    };

    // Grid Hover Handlers
    const handleGridMouseMove = (e: React.MouseEvent, day: string) => {
        if (dragState.isDragging) return;

        const rect = e.currentTarget.getBoundingClientRect();
        const y = e.clientY - rect.top;
        const h = rect.height;
        const pct = (y / h);
        const mins = START_OF_DAY + pct * TOTAL_MINS;

        setHoverState({ day, mins });
    };

    const handleGridMouseLeave = () => {
        setHoverState(null);
    };

    // Load from LocalStorage
    useEffect(() => {
        const saved = localStorage.getItem('courseKoi_schedule');
        if (saved) {
            try {
                setSelectedCourses(JSON.parse(saved));
            } catch (e) {
                console.error("Failed to load schedule", e);
            }
        }
        setIsLoaded(true);
    }, []);

    // Save to LocalStorage
    useEffect(() => {
        if (isLoaded) {
            localStorage.setItem('courseKoi_schedule', JSON.stringify(selectedCourses));
        }
    }, [selectedCourses, isLoaded]);

    // Color Migration & Cleanup Effect
    // Ensures all courses have a color assigned, and cleans data structure if needed
    useEffect(() => {
        if (!isLoaded) return;

        let hasChanges = false;

        const updated = selectedCourses.map((c, idx) => {
            if (!c.color) {
                hasChanges = true;
                let newColor = CATEGORY_COLORS[idx % CATEGORY_COLORS.length];
                if (c.courseCode.toLowerCase() === 'work') newColor = 'bg-warn text-accent-ink';
                else if (c.section === 'Custom' && c.courseCode.toLowerCase() !== 'work') newColor = 'bg-cat-6';
                return { ...c, color: newColor };
            }
            return c;
        });

        if (hasChanges) {
            setSelectedCourses(updated);
        }
    }, [selectedCourses, isLoaded]);

    // Auto-dismiss notification
    useEffect(() => {
        if (notification) {
            const timer = setTimeout(() => setNotification(null), 3000);
            return () => clearTimeout(timer);
        }
    }, [notification]);

    const endDrag = () => {
        setDragCourse(null);
        setDropOver(false);
        setHoveredCourse(null);
    };

    const handleCourseSelect = (course: CourseRow): boolean => {
        // 1. Toggle Off if already selected (Removal)
        if (selectedCourses.some(c => c.id === course.id)) {
            setSelectedCourses(prev => prev.filter(c => c.id !== course.id));
            return false; // Removed, so not "added"
        }

        const isCustom = course.section === 'Custom';

        // 2. Prepare Swap (Only for non-custom courses)
        // For custom events, we never swap, we allow multiples (unless they clash)
        const sameCourseIndex = isCustom ? -1 : selectedCourses.findIndex(c => c.courseCode === course.courseCode);

        // 3. Conflict Detection
        // For Custom: Check against ALL courses including other "Work" blocks.
        // For Regular: Ignore same courseCode because we are about to swap it anyway.
        const coursesToCheck = selectedCourses.filter(c =>
            isCustom ? c.id !== course.id : c.courseCode !== course.courseCode
        );

        const newSchedule = parseCourseTime(course.time, course.id, course.courseCode, course.section || '');

        if (!newSchedule) {
            setNotification({ message: "Invalid time format.", type: "error" });
            return false;
        }

        // Locked days only block class sections — custom events (work, etc.) are the student's own.
        if (!isCustom) {
            const blockedDay = newSchedule.slots.find(slot => lockedDays.includes(slot.day))?.day;
            if (blockedDay) {
                setNotification({ message: `${blockedDay} is locked. Unlock it to take this section.`, type: 'error' });
                return false;
            }
        }

        let hasConflict = false;
        let conflictReason = "";

        for (const existing of coursesToCheck) {
            const existingSchedule = parseCourseTime(existing.time, existing.id, existing.courseCode, existing.section || '');
            if (!existingSchedule) continue;

            for (const newSlot of newSchedule.slots) {
                for (const existingSlot of existingSchedule.slots) {
                    if (newSlot.day === existingSlot.day) {
                        // Check overlap
                        if (Math.max(newSlot.start, existingSlot.start) < Math.min(newSlot.end, existingSlot.end)) {
                            hasConflict = true;
                            // For custom events with same name, make message clear
                            const name = existing.id === course.id ? "itself" : existing.courseCode;
                            conflictReason = `Clashes with ${name} (${existing.section === 'Custom' ? 'Custom' : 'Section ' + existing.section})`;
                            break;
                        }
                    }
                }
                if (hasConflict) break;
            }
            if (hasConflict) break;
        }

        if (hasConflict) {
            setNotification({ message: conflictReason, type: 'error' });
            return false;
        }

        // 4. Update State
        if (sameCourseIndex !== -1) {
            const newSelection = [...selectedCourses];
            // Preserve existing color if updating
            const existingColor = newSelection[sameCourseIndex].color;
            newSelection[sameCourseIndex] = { ...course, color: existingColor || course.color };
            setSelectedCourses(newSelection);
        } else {
            // Assign a permanent color
            let newColor = CATEGORY_COLORS[selectedCourses.length % CATEGORY_COLORS.length];

            // Overrides
            if (course.courseCode.toLowerCase() === 'work') {
                newColor = 'bg-warn text-accent-ink';
            } else if (course.section === 'Custom' && course.courseCode.toLowerCase() !== 'work') {
                newColor = 'bg-cat-6';
            }

            setSelectedCourses([...selectedCourses, { ...course, color: newColor }]);
        }
        return true;
    };

    // Locked days this class section meets on (empty if none / not a class).
    const lockedDaysHit = (course: CourseRow): string[] => {
        if (lockedDays.length === 0 || course.section === 'Custom') return [];
        const sched = parseCourseTime(course.time, course.id, course.courseCode, course.section || '');
        if (!sched) return [];
        return Array.from(new Set(sched.slots.map(slot => slot.day).filter(d => lockedDays.includes(d))));
    };

    const toggleDayLock = (day: string) => {
        if (lockedDays.includes(day)) {
            setLockedDays(prev => prev.filter(d => d !== day));
            return;
        }
        // A day with a class already on it can't be locked.
        const occupying = selectedCourses.find(c => {
            if (c.section === 'Custom') return false;
            const sched = parseCourseTime(c.time, c.id, c.courseCode, c.section || '');
            return sched?.slots.some(slot => slot.day === day);
        });
        if (occupying) {
            setNotification({ message: `Can't lock ${day}: ${occupying.courseCode} is already on this day. Remove it first.`, type: 'error' });
            return;
        }
        setLockedDays(prev => [...prev, day]);
    };

    // Safety net for paths that replace the schedule wholesale (import, saved
    // data): a day that has a class on it can never stay locked.
    useEffect(() => {
        if (!isLoaded || lockedDays.length === 0) return;
        const occupied = new Set<string>();
        selectedCourses.forEach(c => {
            if (c.section === 'Custom') return;
            parseCourseTime(c.time, c.id, c.courseCode, c.section || '')?.slots.forEach(slot => occupied.add(slot.day));
        });
        if (lockedDays.some(d => occupied.has(d))) {
            setLockedDays(prev => prev.filter(d => !occupied.has(d)));
        }
    }, [selectedCourses, isLoaded, lockedDays, setLockedDays]);

    // Why a section can't replace the current one (null = it can). Mirrors the
    // checks in handleCourseSelect, without side effects, so the swapper can grey
    // options out up front.
    const swapBlockReason = (candidate: CourseRow): string | null => {
        const sched = parseCourseTime(candidate.time, candidate.id, candidate.courseCode, candidate.section || '');
        if (!sched) return 'Invalid time';
        const locked = sched.slots.find(slot => lockedDays.includes(slot.day))?.day;
        if (locked) return `${locked} is locked`;
        for (const existing of selectedCourses) {
            if (existing.courseCode === candidate.courseCode) continue;
            const other = parseCourseTime(existing.time, existing.id, existing.courseCode, existing.section || '');
            if (!other) continue;
            const clash = sched.slots.some(a => other.slots.some(b => a.day === b.day && Math.max(a.start, b.start) < Math.min(a.end, b.end)));
            if (clash) return `Clashes with ${existing.courseCode}`;
        }
        return null;
    };

    // Close the swapper on outside click / Escape / resize / scroll
    useEffect(() => {
        if (!swapMenu) return;
        const close = () => { setSwapMenu(null); setHoveredCourse(null); };
        const onDown = (e: MouseEvent) => {
            if (!(e.target as HTMLElement).closest('[data-swap-menu]')) close();
        };
        const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); };
        document.addEventListener('mousedown', onDown);
        document.addEventListener('keydown', onKey);
        window.addEventListener('resize', close);
        return () => {
            document.removeEventListener('mousedown', onDown);
            document.removeEventListener('keydown', onKey);
            window.removeEventListener('resize', close);
        };
    }, [swapMenu]);

    // Close the day-filter popover on outside click / Escape
    useEffect(() => {
        if (!daysOpen) return;
        const onDown = (e: MouseEvent) => {
            if (daysRef.current && !daysRef.current.contains(e.target as Node)) setDaysOpen(false);
        };
        const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setDaysOpen(false); };
        document.addEventListener('mousedown', onDown);
        document.addEventListener('keydown', onKey);
        return () => {
            document.removeEventListener('mousedown', onDown);
            document.removeEventListener('keydown', onKey);
        };
    }, [daysOpen]);

    // Close the toolbar menus on outside click / Escape
    useEffect(() => {
        if (!exportExpanded && !copyExpanded) return;
        const close = () => { setExportExpanded(false); setCopyExpanded(false); };
        const onDown = (e: MouseEvent) => {
            if (toolbarRef.current && !toolbarRef.current.contains(e.target as Node)) close();
        };
        const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); };
        document.addEventListener('mousedown', onDown);
        document.addEventListener('keydown', onKey);
        return () => {
            document.removeEventListener('mousedown', onDown);
            document.removeEventListener('keydown', onKey);
        };
    }, [exportExpanded, copyExpanded]);

    // At-a-glance facts about the schedule being built (classes only — custom
    // events like "Work" don't count towards class days).
    const summary = useMemo(() => {
        const classes = selectedCourses.filter(c => c.section !== 'Custom');
        if (classes.length === 0) return null;
        const days = new Set<string>();
        classes.forEach(c => {
            const sched = parseCourseTime(c.time, c.id, c.courseCode, c.section || '');
            sched?.slots.forEach(slot => days.add(slot.day));
        });
        return {
            count: classes.length,
            classDays: days.size,
            freeDays: (() => {
                // A pair is "free" only when both of its days are; leftovers
                // (e.g. just Tue, or Fri) are listed by their single letter (T, F).
                const free = DAYS.filter(d => !days.has(d));
                const groups: string[] = [];
                const used = new Set<string>();
                DAY_PAIRS.forEach(({ code, days: [a, b] }) => {
                    if (free.includes(a) && free.includes(b)) {
                        groups.push(code);
                        used.add(a);
                        used.add(b);
                    }
                });
                free.filter(d => !used.has(d)).forEach(d => groups.push(DAY_LETTER[d] ?? d));
                return groups;
            })(),
        };
    }, [selectedCourses]);

    // --- POSITIONING LOGIC ---
    // Constants moved to module scope

    const getPosition = (start: number, end: number) => {
        const top = ((start - START_OF_DAY) / TOTAL_MINS) * 100;
        const height = ((end - start) / TOTAL_MINS) * 100;
        return { top: `${top}%`, height: `${height}%` };
    };

    // --- PREVIEW LOGIC ---
    const previewCourse = useMemo(() => {
        if (sidebarTab !== 'custom' || customDays.length === 0) return null;

        // Format Time to 12h for parser (Shared logic)
        const formatTime = (time: string) => {
            const [h, m] = time.split(':').map(Number);
            const ampm = h >= 12 ? 'PM' : 'AM';
            const h12 = h % 12 || 12;
            return `${h12.toString().padStart(2, '0')}:${m.toString().padStart(2, '0')} ${ampm}`;
        };

        const dayMap: Record<string, string> = { 'Mon': 'M', 'Tue': 'T', 'Wed': 'W', 'Thu': 'R', 'Fri': 'F', 'Sat': 'A', 'Sun': 'S' };
        const dayString = customDays.map(d => dayMap[d]).join('');
        const timeString = `${dayString} ${formatTime(customStartTime)} - ${formatTime(customEndTime)}`;

        return {
            id: 'preview-custom',
            courseCode: customTag || 'Preview',
            section: 'Custom',
            facultyCode: '',
            time: timeString,
            room: '',
            seat: 0,
            credit: 0,
            days: dayString,
        } as CourseRow;
    }, [sidebarTab, customDays, customStartTime, customEndTime, customTag]);

    const daySchedules = useMemo(() => {
        // Define Extended Item Type
        type ScheduleItem = {
            course: CourseRow;
            color: string;
            isPreview?: boolean;
            isGap?: boolean;
            label?: string;
            style: { top: string; height: string; zIndex?: number }
        };
        const temp: Record<string, ScheduleItem[]> = {};
        DAYS.forEach(d => (temp[d] = []));

        // Combine selected courses with preview (if exists)
        const coursesToRender = [...selectedCourses];
        if (previewCourse) {
            coursesToRender.push(previewCourse);
        }
        if (hoveredCourse && !selectedCourses.some(c => c.id === hoveredCourse.id)) {
            coursesToRender.push({ ...hoveredCourse, id: 'preview-hover' });
        }

        coursesToRender.forEach((course, idx) => {
            const isPreview = course.id === 'preview-custom' || course.id === 'preview-hover';
            const schedule = parseCourseTime(course.time, course.id, course.courseCode, course.section || '');
            if (!schedule) return;

            // Determine Color
            // Use stored color if available, else fallback (though now we always store)
            let color = course.color;

            if (!color) {
                // Fallback for logic
                color = CATEGORY_COLORS[idx % CATEGORY_COLORS.length];
                if (course.courseCode.toLowerCase() === 'work') {
                    color = 'bg-warn text-accent-ink';
                } else if (course.section === 'Custom') {
                    color = 'bg-cat-6';
                }
            }

            // A lab shares its theory course's colour so the pair reads as one unit
            if (!isPreview && isLabCode(course.courseCode)) {
                const theory = selectedCourses.find(c => c.courseCode === course.courseCode.slice(0, -1));
                if (theory?.color) color = theory.color;
            }

            // Preview override
            if (isPreview) color = 'bg-ink-3';

            schedule.slots.forEach(slot => {
                const { top, height } = getPosition(slot.start, slot.end);
                if (temp[slot.day]) {
                    temp[slot.day].push({
                        course,
                        color,
                        isPreview,
                        style: { top, height }
                    });
                }
            });
        });

        // GAP DETECTION RENDER
        if (hoverState && !dragState.isDragging) {
            const { day, mins } = hoverState;
            const items = temp[day];
            if (items && items.length > 0) {
                // Sort items by start time (top %)
                const sorted = [...items].sort((a, b) => parseFloat(a.style.top) - parseFloat(b.style.top));

                // Find the gap surrounding 'mins'
                for (let i = 0; i < sorted.length - 1; i++) {
                    const current = sorted[i];
                    const next = sorted[i + 1];

                    // Get end of current
                    const curTop = parseFloat(current.style.top);
                    const curH = parseFloat(current.style.height);
                    const curEndMins = START_OF_DAY + (curTop + curH) / 100 * TOTAL_MINS;

                    // Get start of next
                    const nextStartMins = START_OF_DAY + (parseFloat(next.style.top) / 100 * TOTAL_MINS);

                    // Check if mouse is between them
                    if (mins >= curEndMins && mins <= nextStartMins) {
                        // We are in a gap!
                        const diff = nextStartMins - curEndMins;
                        if (diff > 10) { // Min gap size to show
                            const gapH = (diff / TOTAL_MINS) * 100;
                            const gapTop = ((curEndMins - START_OF_DAY) / TOTAL_MINS) * 100;

                            const h = Math.floor(diff / 60);
                            const m = Math.round(diff % 60);
                            const label = `${h > 0 ? h + 'h ' : ''}${m > 0 ? m + 'm' : ''}`;

                            temp[day].push({
                                course: { id: 'gap', courseCode: 'Gap', time: '', days: '', section: '', color: '' } as CourseRow,
                                color: 'border-2 border-dashed border-ink-3/50 bg-ink-3/10 text-ink-3',
                                isPreview: true, // reuse preview style flag logic partly
                                isGap: true,
                                label,
                                style: {
                                    top: `${gapTop}%`,
                                    height: `${gapH}%`,
                                    zIndex: 5
                                }
                            } as ScheduleItem);
                        }
                        break; // Found the gap
                    }
                }
            }
        }

        return temp;
    }, [selectedCourses, previewCourse, hoveredCourse, hoverState, dragState.isDragging]);




    // --- STATS LOGIC ---
    const tagStats = useMemo(() => {
        const stats: Record<string, number> = {};

        // 1. Existing Courses
        selectedCourses.forEach(c => {
            if (c.section !== 'Custom') return;
            const sched = parseCourseTime(c.time, c.id, c.courseCode, c.section);
            if (!sched) return;

            // Calculate duration in minutes (per occurrence * number of occurrences is handled by slots)
            let mins = 0;
            sched.slots.forEach(slot => {
                mins += (slot.end - slot.start);
            });

            const tag = c.courseCode; // We store Name/Tag in courseCode
            stats[tag] = (stats[tag] || 0) + mins;
        });

        // 2. Unsaved Preview
        let unsavedMins = 0;
        let unsavedTag = '';
        if (sidebarTab === 'custom' && customTag && customDays.length > 0) {
            // Parse start/end
            const [sh, sm] = customStartTime.split(':').map(Number);
            const [eh, em] = customEndTime.split(':').map(Number);
            const startMins = sh * 60 + sm;
            const endMins = eh * 60 + em;

            if (endMins > startMins) {
                unsavedMins = (endMins - startMins) * customDays.length;
                unsavedTag = customTag;
            }
        }

        return { stats, unsavedMins, unsavedTag };
    }, [selectedCourses, customTag, customDays, customStartTime, customEndTime, sidebarTab]);

    // --- ACTIONS ---

    const copyRoutineText = () => {
        // Group by type
        const classes = selectedCourses.filter(c => c.section !== 'Custom');
        const customEvents = selectedCourses.filter(c => c.section === 'Custom');

        // Group custom events by tag
        const customByTag: Record<string, CourseRow[]> = {};
        customEvents.forEach(c => {
            const tag = c.courseCode; // We stored tag in courseCode
            if (!customByTag[tag]) customByTag[tag] = [];
            customByTag[tag].push(c);
        });

        let text = "My Schedule\n\n";

        if (classes.length > 0) {
            text += "[Classes]\n";
            classes.forEach(c => {
                text += `${c.courseCode} - Sec ${c.section} (${c.time})\n`;
            });
            text += "\n";
        }

        Object.entries(customByTag).forEach(([tag, events]) => {
            text += `[${tag}]\n`;
            events.forEach(e => {
                text += `${e.time}\n`;
            });
            text += "\n";
        });

        // NO DATA BLOCK HERE

        navigator.clipboard.writeText(text);
        setNotification({ message: "Schedule text copied!", type: "success" });
    };

    const copyExportData = () => {
        // Uniform Export: Copy exactly what goes into the file
        const data = JSON.stringify(selectedCourses, null, 2);
        navigator.clipboard.writeText(data);
        setNotification({ message: "Schedule JSON copied!", type: "success" });
        setExportExpanded(false);
    };

    const downloadExportFile = () => {
        const data = JSON.stringify(selectedCourses, null, 2);
        const blob = new Blob([data], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = 'course-koi-schedule.json';
        link.click();
        URL.revokeObjectURL(url);
        setNotification({ message: "Schedule exported as JSON!", type: "success" });
        setExportExpanded(false);
    };

    const copyImageToClipboard = async () => {
        if (!scheduleRef.current) return;
        try {
            const blob = await toBlob(scheduleRef.current, { cacheBust: true });
            if (!blob) throw new Error('Blob generation failed');
            await navigator.clipboard.write([
                new ClipboardItem({ 'image/png': blob })
            ]);
            setNotification({ message: "Image copied to clipboard!", type: "success" });
        } catch (e) {
            console.error(e);
            setNotification({ message: "Failed to copy image.", type: "error" });
        }
    };

    const handleImportText = () => {
        try {
            // Try to find the data block first
            const match = importText.match(/\|\|DATA:(.*)\|\|/);
            let jsonString = "";

            if (match && match[1]) {
                jsonString = atob(match[1]);
            } else {
                // Try parsing raw if user pasted raw JSON
                jsonString = importText;
            }

            const parsed = JSON.parse(jsonString);
            if (Array.isArray(parsed)) {
                setSelectedCourses(parsed);
                setNotification({ message: "Schedule imported successfully!", type: "success" });
                setShowImportModal(false);
                setImportText('');
            } else {
                throw new Error("Invalid Array");
            }
        } catch {
            setNotification({ message: "Invalid format. Cannot parse schedule data.", type: "error" });
        }
    };

    const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (!file) return;

        const reader = new FileReader();
        reader.onload = (event) => {
            try {
                const result = event.target?.result as string;
                const parsed = JSON.parse(result);
                if (Array.isArray(parsed)) {
                    setSelectedCourses(parsed);
                    setNotification({ message: "File imported successfully!", type: "success" });
                    setShowImportModal(false);
                } else {
                    setNotification({ message: "Invalid file format.", type: "error" });
                }
            } catch {
                setNotification({ message: "Failed to read file.", type: "error" });
            }
        };
        reader.readAsText(file);
    };

    const downloadImage = async () => {
        if (!scheduleRef.current) return;
        try {
            const dataUrl = await toPng(scheduleRef.current, { cacheBust: true });
            const link = document.createElement('a');
            link.download = 'my-schedule.png';
            link.href = dataUrl;
            link.click();
            setNotification({ message: "Schedule downloaded!", type: "success" });
        } catch (e) {
            console.error(e);
            setNotification({ message: "Failed to download image.", type: "error" });
        }
    };

    const handleAddCustomEvent = () => {
        if (!customTag) {
            setNotification({ message: "Please enter a tag name", type: "error" });
            return;
        }
        if (customDays.length === 0) {
            setNotification({ message: "Select at least one day", type: "error" });
            return;
        }

        // Format Time to 12h for parser
        const formatTime = (time: string) => {
            const [h, m] = time.split(':').map(Number);
            const ampm = h >= 12 ? 'PM' : 'AM';
            const h12 = h % 12 || 12;
            return `${h12.toString().padStart(2, '0')}:${m.toString().padStart(2, '0')} ${ampm}`;
        };

        const dayMap: Record<string, string> = { 'Mon': 'M', 'Tue': 'T', 'Wed': 'W', 'Thu': 'R', 'Fri': 'F', 'Sat': 'A', 'Sun': 'S' };
        const dayString = customDays.map(d => dayMap[d]).join('');
        const timeString = `${dayString} ${formatTime(customStartTime)} - ${formatTime(customEndTime)}`;

        // If editing, use existing ID, else create new
        const idToUse = editingId || `custom-${customTag}-${Date.now()}`;

        const newEvent: CourseRow = {
            id: idToUse,
            courseCode: customTag,
            section: 'Custom', // Keep section 'Custom' for internal logic identification
            days: dayString,
            time: timeString,
            color: customTag.toLowerCase() === 'work' ? 'bg-warn text-accent-ink' : 'bg-cat-6'
        };

        if (editingId) {
            // Update logic: Replace the object with specific ID
            // If we use handleCourseSelect it toggles. We want to force Replace.
            // Manually update:
            setSelectedCourses(prev => prev.map(c => c.id === editingId ? newEvent : c));
            setNotification({ message: "Event updated!", type: "success" });
            setEditingId(null);
            setCustomTag('');
            setCustomDays([]);
        } else {
            // Add new logic
            const success = handleCourseSelect(newEvent);
            if (success) {
                setCustomTag('');
                setCustomDays([]);
                setNotification({ message: "Custom event added!", type: "success" });
            }
        }
    };

    const handleEditEvent = (course: CourseRow) => {
        setEditingId(course.id);
        setCustomTag(course.courseCode);

        // Parse Days
        // Course days string is like 'MWF'
        // Map back to 'Mon', 'Wed' etc.
        const charToDay: Record<string, string> = { 'M': 'Mon', 'T': 'Tue', 'W': 'Wed', 'R': 'Thu', 'F': 'Fri', 'A': 'Sat', 'S': 'Sun' };
        const days: string[] = [];
        for (const char of course.days) {
            if (charToDay[char]) days.push(charToDay[char]);
        }
        setCustomDays(days);

        // Parse Time
        // Format: "MWF 08:00 AM - 09:00 AM" or just "08:00 AM - 09:00 AM" part
        // We need to extract hours/mins and convert to 24h for input
        // Regex look for digits
        const timePart = course.time.replace(/^[A-Z]+\s/, ''); // Remove day prefix if present
        const [startStr, endStr] = timePart.split('-').map(s => s.trim());

        const to24 = (time12: string) => {
            const [time, modifier] = time12.split(' ');
            const parts = time.split(':').map(Number);
            let hours = parts[0];
            const minutes = parts[1];
            if (modifier === 'PM' && hours < 12) hours += 12;
            if (modifier === 'AM' && hours === 12) hours = 0;
            return `${hours.toString().padStart(2, '0')}:${minutes.toString().padStart(2, '0')}`;
        };

        if (startStr && endStr) {
            setCustomStartTime(to24(startStr));
            setCustomEndTime(to24(endStr));
        }

        setSidebarTab('custom');
    };

    const cancelEdit = () => {
        setEditingId(null);
        setCustomTag('');
        setCustomDays([]);
        setCustomStartTime('08:00');
        setCustomEndTime('10:00');
    };

    const toggleDay = (day: string) => {
        setCustomDays(prev => prev.includes(day) ? prev.filter(d => d !== day) : [...prev, day]);
    };

    // --- SEARCH & FILTER OPTIMIZATION ---
    const savedCourseCodes = useMemo(
        () => new Set(savedCourses.map(c => c.courseCode)),
        [savedCourses]
    );

    // Messy bulk entry: "eee111, eee111L cse499b  his102" in any case, separated
    // by commas and/or spaces. Complete tokens are added straight away; whatever
    // can't be matched stays in the field so it can be fixed. The token still
    // being typed (no trailing separator) is left alone unless `includeLast`.
    const processAddText = (text: string, includeLast: boolean) => {
        const tokens = text.split(/[\s,;]+/).filter(Boolean);
        const endsWithSeparator = /[\s,;]$/.test(text);
        const pending = !includeLast && !endsWithSeparator ? tokens.pop() : undefined;
        if (tokens.length === 0) {
            setAddTerm(text);
            return;
        }
        const { added, existing, missing } = addCourses(tokens);
        const parts: string[] = [];
        if (added.length) parts.push(`Added ${added.join(', ')}`);
        if (existing.length) parts.push(`Already added: ${existing.join(', ')}`);
        if (missing.length) parts.push(`Couldn't find: ${missing.join(', ')}`);
        setAddNote({ text: parts.join('. '), ok: missing.length === 0 });
        setAddTerm([...missing, ...(pending ? [pending] : [])].join(' '));
    };

    const addResults = useMemo(() => {
        const term = (addTerm.split(/[\s,;]+/).filter(Boolean).pop() ?? '').toLowerCase();
        if (!term || /[\s,;]$/.test(addTerm)) return [];
        return courseOptions
            .filter(code => !savedCourseCodes.has(code) && code.toLowerCase().includes(term))
            .slice(0, 30);
    }, [addTerm, courseOptions, savedCourseCodes]);

    const displayedCourses = useMemo(() => {
        const unfiltered = courseListMode === 'starred'
            ? courses
            : courseListMode === 'mine'
                ? allCourses.filter(c => savedCourseCodes.has(c.courseCode) && (selectedMyCourses.length === 0 || selectedMyCourses.includes(c.courseCode)))
                : allCourses;
        const baseList = excludedCourses.length > 0
            ? unfiltered.filter(c => !excludedCourses.includes(c.courseCode))
            : unfiltered;

        // Filter and sort first, cap last, so "sort by time" means the earliest
        // fifty, not the first fifty rows re-ordered.
        return sortCourses(
            baseList.filter(c => matchesDays(c, dayFilter) && matchesSearch(c, searchTerm)),
            listSort,
        ).slice(0, 50);
    }, [allCourses, courses, savedCourseCodes, courseListMode, selectedMyCourses, searchTerm, excludedCourses, dayFilter, listSort]);

    return (
        <div className="flex flex-col lg:flex-row gap-4 w-full h-full">
            {/* Toast Notification */}
            {notification && (
                <div className={`fixed top-4 right-4 z-[100] px-4 py-3 rounded-control shadow-float text-accent-ink animate-fade-in-down flex items-center gap-3 pr-8 ${notification.type === 'error' ? 'bg-bad' : 'bg-ok'}`}>
                    {notification.type === 'success' && <FaCheck />}
                    <span className="font-medium text-body">{notification.message}</span>
                    <button
                        onClick={() => setNotification(null)}
                        className="absolute top-2 right-2 p-1 hover:bg-accent-ink/20 rounded-pill transition-colors duration-150 ease-spring"
                    >
                        <FaTimes size={12} />
                    </button>
                </div>
            )}

            {/* Import Modal */}
            {showImportModal && (
                <div
                    className="fixed inset-0 z-[101] flex items-center justify-center bg-scrim/60 backdrop-blur-md p-4 animate-fade-in"
                    onClick={() => setShowImportModal(false)}
                >
                    <div
                        className="bg-surface border border-rule rounded-panel p-6 w-full max-w-md shadow-float relative overflow-hidden"
                        onClick={(e) => e.stopPropagation()}
                    >
                        {/* Glow effect */}
                        <div className="absolute top-0 left-0 w-full h-1 bg-accent-gradient"></div>

                        <div className="flex justify-between items-center mb-6">
                            <h3 className="text-head font-bold text-ink flex items-center gap-2">
                                <FaFileImport className="text-accent" /> Import Schedule
                            </h3>
                            <button onClick={() => setShowImportModal(false)} className="text-ink-3 hover:text-ink transition-colors duration-150 ease-spring"><FaTimes /></button>
                        </div>

                        <div className="space-y-4">
                            {/* File Upload Option */}
                            <div
                                onClick={() => fileInputRef.current?.click()}
                                className="border-2 border-dashed border-rule hover:border-accent/50 hover:bg-rule-soft rounded-panel p-6 flex flex-col items-center justify-center cursor-pointer transition-colors duration-150 ease-spring group"
                            >
                                <div className="p-3 bg-rule-soft rounded-pill mb-3 group-hover:bg-accent/20 transition-colors duration-150 ease-spring">
                                    <FaCloudUploadAlt className="text-2xl text-ink-3 group-hover:text-accent" />
                                </div>
                                <p className="text-body font-medium text-ink-2">Click to upload JSON file</p>
                                <p className="text-mini text-ink-3">or drag and drop</p>
                                <input
                                    type="file"
                                    ref={fileInputRef}
                                    className="hidden"
                                    accept=".json"
                                    onChange={handleFileUpload}
                                />
                            </div>

                            <div className="relative">
                                <div className="absolute inset-0 flex items-center">
                                    <div className="w-full border-t border-rule"></div>
                                </div>
                                <div className="relative flex justify-center text-mini">
                                    <span className="px-2 bg-surface text-ink-3">or paste code</span>
                                </div>
                            </div>

                            <textarea
                                value={importText}
                                onChange={(e) => setImportText(e.target.value)}
                                placeholder="Paste the export code starting with ||DATA:..."
                                className="w-full h-24 bg-raised border border-rule rounded-panel p-3 text-mini font-mono text-ink-2 focus:outline-none focus:border-accent resize-none placeholder-ink-3 transition-colors duration-150 ease-spring"
                            />

                            <button
                                onClick={handleImportText}
                                disabled={!importText}
                                className="w-full py-2.5 bg-accent-gradient hover:shadow-hover disabled:opacity-45 disabled:cursor-not-allowed text-accent-ink rounded-pill font-bold text-body transition-shadow duration-150 ease-spring flex items-center justify-center gap-2 shadow-rest"
                            >
                                <FaCheck /> Import Data
                            </button>
                        </div>
                    </div>
                </div>
            )}



            {/* Left: Sidebar (Swapped Position -> Right) */}
            <div data-cat-avoid className="w-full lg:w-[clamp(300px,32vw,384px)] glass rounded-panel p-3 flex flex-col shrink-0 lg:h-full h-auto max-h-[500px] lg:max-h-full transition-all order-2">
                {/* Tabs */}
                <div className="flex gap-1 p-1 bg-raised rounded-control mb-3">
                    <button
                        onClick={() => setSidebarTab('courses')}
                        className={`flex-1 py-1.5 text-mini font-bold rounded-chip transition-colors duration-150 ease-spring ${sidebarTab === 'courses' ? 'bg-accent text-accent-ink shadow-rest' : 'text-ink-3 hover:text-ink'}`}
                    >
                        Courses
                    </button>
                    <button
                        onClick={() => setSidebarTab('custom')}
                        className={`flex-1 py-1.5 text-mini font-bold rounded-chip transition-colors duration-150 ease-spring ${sidebarTab === 'custom' ? 'bg-accent text-accent-ink shadow-rest' : 'text-ink-3 hover:text-ink'}`}
                    >
                        Custom
                    </button>
                </div>

                {sidebarTab === 'courses' ? (
                    <>
                        <div className="mb-3 flex gap-2">
                            <div className="relative flex-1">
                                <input
                                    type="text"
                                    placeholder="Course, section or faculty"
                                    value={searchTerm}
                                    onChange={(e) => setSearchTerm(e.target.value)}
                                    className="w-full bg-raised border border-rule rounded-control px-3 py-2 text-body text-ink focus:outline-none focus:border-accent placeholder-ink-3 pr-8 transition-colors duration-150 ease-spring"
                                />
                                {searchTerm && (
                                    <button
                                        onClick={() => setSearchTerm('')}
                                        className="absolute right-2 top-1/2 -translate-y-1/2 text-ink-3 hover:text-ink transition-colors duration-150 ease-spring"
                                    >
                                        <FaTimes size={12} />
                                    </button>
                                )}
                            </div>
                            <CourseListModeButton
                                mode={courseListMode}
                                onChange={(nextMode) => {
                                    setCourseListMode(nextMode);
                                    onListModeChange(nextMode);
                                    if (nextMode !== 'mine') setSelectedMyCourses([]);
                                }}
                            />
                            <div ref={daysRef} className="relative shrink-0">
                                <button
                                    type="button"
                                    onClick={() => setDaysOpen(o => !o)}
                                    aria-expanded={daysOpen}
                                    title={dayFilter.length ? `Showing ${dayFilter.join(', ')} sections only` : 'Filter by class days'}
                                    aria-label="Filter by class days"
                                    className={`h-9 px-2.5 gap-1.5 flex items-center rounded-control border text-mini font-semibold whitespace-nowrap transition-colors duration-150 ease-spring cursor-pointer ${dayFilter.length
                                        ? 'border-accent text-accent bg-accent/10'
                                        : 'border-rule text-ink-2 hover:text-ink hover:bg-rule-soft bg-rule-soft'}`}
                                >
                                    <span className="h-5 flex items-center"><FaCalendarAlt size={14} /></span>
                                    {dayFilter.length > 0 && (
                                        <span className="min-w-4 h-4 px-1 rounded-pill bg-accent text-accent-ink text-micro font-bold flex items-center justify-center tabular-nums">{dayFilter.length}</span>
                                    )}
                                </button>
                                {daysOpen && (
                                    <div className="absolute right-0 top-full mt-2 w-[296px] z-40 rounded-panel border border-rule bg-raised shadow-float p-3.5 animate-fade-in origin-top-right">
                                        <div className="flex items-center justify-between">
                                            <span className="text-body font-semibold text-ink">Class days</span>
                                            <button
                                                onClick={() => setDayFilter([])}
                                                disabled={dayFilter.length === 0}
                                                className="text-mini text-accent hover:underline disabled:opacity-40 disabled:no-underline disabled:cursor-default cursor-pointer"
                                            >
                                                Clear
                                            </button>
                                        </div>
                                        <p className="text-mini text-ink-3 mt-0.5 mb-3">Sections that meet on exactly these days. Pick several to see them together.</p>
                                        {([
                                            { title: 'Usual pairs', items: FILTER_PAIRS, cols: 'grid-cols-3', height: 'h-[52px]', codeCls: 'text-lead' },
                                            { title: 'Single days', items: DAY_SINGLES, cols: 'grid-cols-7', height: 'h-[46px]', codeCls: 'text-body' },
                                        ]).map(({ title, items, cols, height, codeCls }, gi) => (
                                            <div key={title} className={gi > 0 ? 'mt-3.5' : ''}>
                                                <div className="flex items-center gap-2 mb-2">
                                                    <span className="text-micro uppercase tracking-wide font-semibold text-ink-3 whitespace-nowrap">{title}</span>
                                                    <span className="flex-1 h-px bg-rule" />
                                                </div>
                                                <div className={`grid ${cols} gap-1.5`}>
                                                    {items.map(({ code, label }) => {
                                                        const on = dayFilter.includes(code);
                                                        return (
                                                            <button
                                                                key={code}
                                                                onClick={() => toggleDayFilter(code)}
                                                                aria-pressed={on}
                                                                aria-label={`${code}: ${label}`}
                                                                className={`${height} flex flex-col items-center justify-center gap-0.5 rounded-chip border transition-colors duration-150 ease-spring cursor-pointer ${on ? 'bg-accent border-accent text-accent-ink shadow-rest' : 'bg-rule-soft border-transparent text-ink-2 hover:bg-rule hover:text-ink'}`}
                                                            >
                                                                <span className={`${codeCls} font-semibold leading-none tracking-wide`}>{code}</span>
                                                                <span className={`text-micro leading-none ${on ? 'text-accent-ink/80' : 'text-ink-3'}`}>{label}</span>
                                                            </button>
                                                        );
                                                    })}
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </div>
                        </div>

                        <div className="mb-3 flex flex-wrap items-center gap-1.5">
                            {savedCourses.map(c => {
                                // Three states per chip, cycled by clicking it:
                                //   normal  -> listed with everything else
                                //   tick    -> list only ticked courses
                                //   minus   -> never listed
                                const isExcluded = excludedCourses.includes(c.courseCode);
                                const isTicked = !isExcluded && courseListMode === 'mine' && selectedMyCourses.includes(c.courseCode);
                                const next = isExcluded ? 'normal' : isTicked ? 'minus' : 'tick';
                                const cycle = () => {
                                    if (next === 'tick') {
                                        setSelectedMyCourses(prev => [...prev, c.courseCode]);
                                        setCourseListMode('mine');
                                        onListModeChange('mine');
                                    } else if (next === 'minus') {
                                        setSelectedMyCourses(prev => prev.filter(code => code !== c.courseCode));
                                        setExcludedCourses(prev => [...prev, c.courseCode]);
                                    } else {
                                        setExcludedCourses(prev => prev.filter(code => code !== c.courseCode));
                                    }
                                };
                                return (
                                    <span
                                        key={c.courseCode}
                                        className={`flex items-center text-micro font-medium rounded-pill border transition-colors duration-150 ease-spring ${isExcluded
                                            ? 'bg-bad/10 border-bad/40 text-bad'
                                            : isTicked
                                                ? 'bg-accent/15 border-accent/40 text-accent'
                                                : 'bg-rule-soft border-transparent text-ink-3 hover:bg-rule hover:text-ink'
                                            }`}
                                    >
                                        <button
                                            onClick={cycle}
                                            title={isExcluded
                                                ? `${c.courseCode} is left out of the list. Click to include it again`
                                                : isTicked
                                                    ? `Showing only ticked courses. Click to leave ${c.courseCode} out of the list`
                                                    : `${c.courseCode} is included. Click to show only this (✓), click again to leave it out (−)`}
                                            aria-label={`${c.courseCode}: ${isExcluded ? 'left out' : isTicked ? 'ticked' : 'included'}`}
                                            className="flex items-center gap-1 pl-2 pr-1 py-1 rounded-l-pill cursor-pointer"
                                        >
                                            {isTicked && <FaCheck size={8} />}
                                            {isExcluded && <FaMinus size={8} />}
                                            <span className={isExcluded ? 'line-through' : ''}>{c.courseCode}</span>
                                        </button>
                                        <button
                                            onClick={() => {
                                                setSelectedMyCourses(prev => prev.filter(code => code !== c.courseCode));
                                                setExcludedCourses(prev => prev.filter(code => code !== c.courseCode));
                                                removeCourse(c.courseCode);
                                            }}
                                            title={`Remove ${c.courseCode}`}
                                            aria-label={`Remove ${c.courseCode}`}
                                            className="pl-0.5 pr-1.5 py-1 rounded-r-pill opacity-60 hover:opacity-100 hover:text-bad transition-opacity duration-150 ease-spring"
                                        >
                                            <FaTimes size={8} />
                                        </button>
                                    </span>
                                );
                            })}
                            <button
                                onClick={() => { setAddOpen(o => !o); setAddTerm(''); setAddNote(null); }}
                                aria-expanded={addOpen}
                                className={`flex items-center gap-1.5 text-mini font-bold px-3 py-1 rounded-pill border transition-colors duration-150 ease-spring ${addOpen
                                    ? 'bg-accent/20 border-accent text-accent'
                                    : 'bg-accent text-accent-ink border-accent shadow-glow hover:brightness-110'
                                    } ${!addOpen && savedCourses.length === 0 ? 'animate-pulse' : ''}`}
                            >
                                {addOpen ? <FaTimes size={9} /> : <FaPlus size={9} />}
                                {addOpen ? 'Done' : 'Add course'}
                            </button>
                        </div>

                        {addOpen && (
                            <div className="mb-3">
                                <div className="relative">
                                    <FaSearch className="absolute left-3 top-1/2 -translate-y-1/2 text-ink-3 pointer-events-none" size={12} />
                                    <input
                                        autoFocus
                                        type="text"
                                        placeholder="Add courses, e.g. CSE115, eee111 his102"
                                        value={addTerm}
                                        onChange={(e) => {
                                            const text = e.target.value;
                                            setAddNote(null);
                                            // A separator means the previous token is finished: add it now.
                                            if (/[\s,;]/.test(text)) processAddText(text, false);
                                            else setAddTerm(text);
                                        }}
                                        onPaste={(e) => {
                                            const pasted = e.clipboardData.getData('text');
                                            if (!pasted.trim()) return;
                                            e.preventDefault();
                                            processAddText(addTerm + pasted, true);
                                        }}
                                        onKeyDown={(e) => {
                                            if (e.key === 'Escape') setAddOpen(false);
                                            else if (e.key === 'Enter' && addTerm.trim()) processAddText(addTerm, true);
                                        }}
                                        className="w-full bg-raised border border-rule rounded-control pl-9 pr-8 py-2 text-body text-ink focus:outline-none focus-visible:outline-none! focus:border-accent placeholder-ink-3 transition-colors duration-150 ease-spring"
                                    />
                                    {addTerm && (
                                        <button
                                            onClick={() => setAddTerm('')}
                                            aria-label="Clear"
                                            className="absolute right-2 top-1/2 -translate-y-1/2 text-ink-3 hover:text-ink transition-colors duration-150 ease-spring"
                                        >
                                            <FaTimes size={12} />
                                        </button>
                                    )}
                                </div>
                                {addNote && (
                                    <p className={`mt-2 text-mini ${addNote.ok ? 'text-ok' : 'text-bad'}`}>{addNote.text}</p>
                                )}
                                {addTerm.trim() && (
                                    <div className="mt-2 max-h-32 overflow-y-auto custom-scrollbar flex flex-wrap gap-1.5">
                                        {addResults.length === 0 && !addNote && !/[\s,;]$/.test(addTerm) && (
                                            <span className="text-mini text-ink-3">No matching course</span>
                                        )}
                                        {addResults.map(code => (
                                            <button
                                                key={code}
                                                onClick={() => addCourse(code)}
                                                className="flex items-center gap-1 text-micro font-medium px-2 py-1 rounded-pill bg-rule-soft border border-transparent text-ink-2 hover:bg-accent/15 hover:border-accent/40 hover:text-accent transition-colors duration-150 ease-spring"
                                            >
                                                <FaPlus size={8} />
                                                {code}
                                            </button>
                                        ))}
                                    </div>
                                )}
                            </div>
                        )}

                        {/* Sort strip: sharp-cornered header row for the list below. */}
                        <div
                            role="group"
                            aria-label="Sort sections"
                            title={listSort ? undefined : 'Sorted by course, then section. Click a header to sort.'}
                            className="mb-2 grid grid-cols-4 rounded-none border border-rule bg-rule-soft divide-x divide-rule shrink-0"
                        >
                            {([['course', 'Course'], ['section', 'Section'], ['time', 'Time'], ['faculty', 'Faculty']] as [SortKey, string][]).map(([key, label]) => {
                                const active = listSort?.key === key;
                                return (
                                    <button
                                        key={key}
                                        onClick={() => cycleSort(key)}
                                        aria-label={active ? `${label}, sorted ${listSort!.dir === 'asc' ? 'ascending' : 'descending'}` : `Sort by ${label}`}
                                        className={`h-7 flex items-center justify-center gap-1 text-micro font-semibold uppercase tracking-wide transition-colors duration-150 ease-spring cursor-pointer focus-visible:rounded-none! ${active ? 'bg-accent/10 text-accent' : 'text-ink-3 hover:bg-rule hover:text-ink'}`}
                                    >
                                        {label}
                                        {active
                                            ? (listSort!.dir === 'asc' ? <FaArrowUp size={8} /> : <FaArrowDown size={8} />)
                                            : <FaSort size={9} className="opacity-30" aria-hidden />}
                                    </button>
                                );
                            })}
                        </div>

                        <div className="flex-1 overflow-y-auto custom-scrollbar space-y-2 pr-1">
                            {displayedCourses.length === 0 && (
                                <div className="py-8 text-center text-mini text-ink-3">
                                    No sections match.
                                    {(dayFilter.length > 0 || searchTerm) && (
                                        <button
                                            onClick={() => { setDayFilter([]); setSearchTerm(''); }}
                                            className="block mx-auto mt-1 text-accent hover:underline cursor-pointer"
                                        >
                                            Clear filters
                                        </button>
                                    )}
                                </div>
                            )}
                            {/* Render Filtered All Courses */}
                            {displayedCourses.map(course => {
                                const isSelected = selectedCourses.some(c => c.id === course.id);
                                const isStarred = starredCourses.some(c => c.id === course.id);
                                const hitLockedDays = isSelected ? [] : lockedDaysHit(course);
                                const isBlocked = hitLockedDays.length > 0;
                                return (
                                    <button
                                        key={course.id}
                                        onClick={() => handleCourseSelect(course)}
                                        draggable={!isBlocked}
                                        onDragStart={(e) => {
                                            e.dataTransfer.effectAllowed = 'copy';
                                            e.dataTransfer.setData('text/plain', course.id);
                                            setDragCourse(course);
                                            setHoveredCourse(course); // dashed preview shows where it will land
                                        }}
                                        onDragEnd={endDrag}
                                        title={isBlocked ? `You have locked ${hitLockedDays.join(' and ')}, so you can't pick this section. Unlock the day${hitLockedDays.length > 1 ? 's' : ''} to pick it.` : undefined}
                                        onMouseEnter={() => !isBlocked && setHoveredCourse(course)}
                                        onMouseLeave={() => setHoveredCourse(prev => prev?.id === course.id ? null : prev)}
                                        className={`w-full text-left px-3 py-2 rounded-control border transition-colors duration-150 ease-spring group relative ${isSelected
                                            ? 'bg-accent/15 border-accent/40'
                                            : 'bg-rule-soft border-transparent hover:bg-rule'
                                            } ${isBlocked ? 'opacity-40 cursor-not-allowed' : 'cursor-grab active:cursor-grabbing'} ${dragCourse?.id === course.id ? 'opacity-50' : ''}`}
                                    >
                                        <div className="flex justify-between items-baseline gap-2">
                                            <span className={`font-semibold tracking-tight text-body truncate ${isSelected ? 'text-accent' : 'text-ink-2'}`}>
                                                {course.courseCode}
                                            </span>
                                            <div className="flex items-center gap-1.5 shrink-0">
                                                <div
                                                    onClick={(e) => {
                                                        e.stopPropagation();
                                                        toggleStar(course);
                                                    }}
                                                    title={isStarred ? 'Unstar section' : 'Star section'}
                                                    className={`p-0.5 rounded-pill transition-colors duration-150 ease-spring cursor-pointer ${isStarred ? 'text-gold' : 'text-ink-3 hover:text-gold'}`}
                                                >
                                                    <FaStar size={15} />
                                                </div>
                                                <span className={`w-5 h-5 flex items-center justify-center rounded-pill text-micro font-medium tabular font-mono ${isSelected ? 'bg-accent/20 text-accent' : 'bg-rule text-ink-3'}`}>
                                                    {course.section}
                                                </span>
                                            </div>
                                        </div>
                                        <div className="text-mini text-ink-3 truncate mt-0.5">
                                            {course.time}
                                        </div>
                                        <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] gap-2 items-center mt-1.5 text-mini text-ink-3">
                                            <span className="flex items-center gap-1 truncate font-semibold text-accent" title="Faculty">
                                                <FaChalkboardTeacher className="shrink-0" size={10} />
                                                {course.facultyCode || 'TBA'}
                                            </span>
                                            <span className="flex items-center gap-1 truncate" title="Room">
                                                <FaMapMarkerAlt className="shrink-0 opacity-60" size={10} />
                                                {course.room || 'TBA'}
                                            </span>
                                            <span className={`flex items-center gap-1 shrink-0 font-medium tabular font-mono ${seatAvailabilityColor(course.seat)}`} title="Seats available">
                                                <FaChair className="opacity-70" size={10} />
                                                {course.seat ?? '—'}
                                            </span>
                                        </div>
                                    </button>
                                );
                            })}
                        </div>
                    </>
                ) : (
                    <div className="flex flex-col gap-4 h-full overflow-y-auto custom-scrollbar">
                        <div className="space-y-2">
                            <label className="text-mini font-bold text-ink-3">Tag name</label>
                            <input
                                value={customTag}
                                onChange={(e) => setCustomTag(e.target.value)}
                                placeholder="e.g. Work, Gym"
                                className="w-full bg-raised border border-rule rounded-control px-3 py-2 text-body text-ink focus:outline-none focus:border-accent transition-colors duration-150 ease-spring"
                            />
                            <div className="flex flex-wrap gap-2 mt-2">
                                {['Work', 'Gym', 'Study', 'Class', 'Bootcamp', 'Contest'].map(tag => (
                                    <button
                                        key={tag}
                                        onClick={() => setCustomTag(tag)}
                                        className="text-micro px-2 py-1 rounded-pill border border-rule bg-rule-soft hover:bg-rule text-ink-2 transition-colors duration-150 ease-spring"
                                    >
                                        {tag}+
                                    </button>
                                ))}
                            </div>
                            {customTag.toLowerCase() === 'work' && (
                                <p className="text-micro text-warn flex items-center gap-1 mt-1">
                                    <span className="w-2 h-2 rounded-pill bg-warn inline-block"></span>
                                    Will appear amber
                                </p>
                            )}
                        </div>

                        <div className="space-y-2">
                            <label className="text-mini font-bold text-ink-3">Days</label>
                            <div className="grid grid-cols-4 gap-2">
                                {DAYS.map(day => (
                                    <button
                                        key={day}
                                        onClick={() => toggleDay(day)}
                                        className={`py-1.5 px-2 rounded-pill text-mini font-bold transition-colors duration-150 ease-spring border border-transparent ${customDays.includes(day)
                                            ? 'bg-accent-gradient text-accent-ink shadow-rest'
                                            : 'bg-rule-soft text-ink-3 hover:bg-rule hover:border-rule'
                                            }`}
                                    >
                                        {day}
                                    </button>
                                ))}
                            </div>
                        </div>

                        <div className="space-y-2">
                            <label className="text-mini font-bold text-ink-3">Time</label>
                            <div className="flex items-center gap-2">
                                <input
                                    type="time"
                                    value={customStartTime}
                                    onClick={(e) => e.currentTarget.showPicker()}
                                    onChange={(e) => setCustomStartTime(e.target.value)}
                                    className="bg-raised border border-rule rounded-control px-2 py-2 text-body text-ink focus:outline-none cursor-pointer flex-1 text-center hover:bg-rule-soft transition-colors duration-150 ease-spring"
                                />
                                <span className="text-ink-3 text-mini font-medium">to</span>
                                <input
                                    type="time"
                                    value={customEndTime}
                                    onClick={(e) => e.currentTarget.showPicker()}
                                    onChange={(e) => setCustomEndTime(e.target.value)}
                                    className="bg-raised border border-rule rounded-control px-2 py-2 text-body text-ink focus:outline-none cursor-pointer flex-1 text-center hover:bg-rule-soft transition-colors duration-150 ease-spring"
                                />
                            </div>
                        </div>

                        {/* Tag Stats */}
                        <div className="space-y-1 pt-2 border-t border-rule">
                            {Object.entries(tagStats.stats).map(([tag, mins]) => {
                                // Check if we have unsaved time for this tag
                                const isEditTag = tagStats.unsavedTag === tag && tagStats.unsavedMins > 0;

                                const formatDuration = (m: number) => {
                                    const hours = Math.floor(m / 60);
                                    const minutes = m % 60;
                                    return `${hours > 0 ? hours + 'h ' : ''}${minutes > 0 ? minutes + 'm' : ''}`;
                                };

                                return (
                                    <div key={tag} className="flex justify-between items-center text-mini text-ink-3">
                                        <span>{tag}</span>
                                        <div className="flex gap-1">
                                            <span>{formatDuration(mins)}</span>
                                            {isEditTag && (
                                                <span className="opacity-70 text-accent">
                                                    (+{formatDuration(tagStats.unsavedMins)})
                                                </span>
                                            )}
                                        </div>
                                    </div>
                                );
                            })}
                            {/* If current tag is NEW (not in stats yet) show it purely as unsaved */}
                            {tagStats.unsavedTag && !tagStats.stats[tagStats.unsavedTag] && tagStats.unsavedMins > 0 && (
                                <div className="flex justify-between items-center text-mini text-ink-3">
                                    <span>{tagStats.unsavedTag}</span>
                                    <span className="opacity-70 text-accent">
                                        (+{(() => {
                                            const m = tagStats.unsavedMins;
                                            const hours = Math.floor(m / 60);
                                            const minutes = m % 60;
                                            return `${hours > 0 ? hours + 'h ' : ''}${minutes > 0 ? minutes + 'm' : ''}`;
                                        })()})
                                    </span>
                                </div>
                            )}
                        </div>

                        <div className="flex gap-2 mt-auto">
                            {editingId && (
                                <button
                                    onClick={cancelEdit}
                                    className="flex-1 py-2 bg-surface border border-rule hover:bg-rule-soft text-ink rounded-pill font-bold text-body transition-colors duration-150 ease-spring"
                                >
                                    Cancel
                                </button>
                            )}
                            <button
                                onClick={handleAddCustomEvent}
                                className="flex-1 py-2 bg-accent-gradient hover:shadow-hover text-accent-ink rounded-pill font-bold text-body shadow-rest transition-shadow duration-150 ease-spring flex items-center justify-center gap-2"
                            >
                                {editingId ? 'Update Event' : 'Add Event+'}
                            </button>
                        </div>
                    </div>
                )}
            </div>

            {/* Right: Schedule Grid */}
            <div
                className="relative flex-1 glass rounded-panel p-3 overflow-hidden flex flex-col order-1"
                onDragOver={(e) => {
                    if (!dragCourse) return;
                    e.preventDefault();
                    e.dataTransfer.dropEffect = 'copy';
                    if (!dropOver) setDropOver(true);
                }}
                onDragLeave={(e) => {
                    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDropOver(false);
                }}
                onDrop={(e) => {
                    if (!dragCourse) return;
                    e.preventDefault();
                    const course = dragCourse;
                    endDrag();
                    if (selectedCourses.some(c => c.id === course.id)) {
                        setNotification({ message: `${course.courseCode} · ${course.section} is already in your schedule.`, type: 'error' });
                    } else {
                        handleCourseSelect(course);
                    }
                }}
            >
                {dragCourse && (
                    <div
                        className={`pointer-events-none absolute inset-1 z-30 rounded-panel border-2 border-dashed flex items-start justify-center pt-3 transition-colors duration-150 ease-spring animate-fade-in ${dropOver ? 'border-accent bg-accent/10' : 'border-accent/40'}`}
                    >
                        <span className="px-3 py-1.5 rounded-pill bg-accent text-accent-ink text-mini font-semibold shadow-float">
                            Drop anywhere to add {dragCourse.courseCode} · {dragCourse.section}
                        </span>
                    </div>
                )}
                <div className="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-2 mb-4 shrink-0">
                    <h2 className="text-lead sm:text-head font-bold text-ink whitespace-nowrap">Weekly Schedule</h2>
                    <div ref={toolbarRef} className="flex gap-2">
                        {/* Import / Export — one menu for moving a schedule in or out */}
                        <div className="shrink-0 relative z-50">
                            <button
                                onClick={() => { setExportExpanded(!exportExpanded); setCopyExpanded(false); }}
                                aria-expanded={exportExpanded}
                                className={`flex items-center gap-2 px-3 py-2.5 sm:py-1.5 rounded-pill text-body transition-colors duration-150 ease-spring ${exportExpanded ? 'bg-accent text-accent-ink' : 'bg-rule-soft hover:bg-rule text-ink'}`}
                                title="Import or export your schedule"
                            >
                                <FaFileExport /> <span className="hidden sm:inline">Import / Export</span>
                                <FaChevronDown size={9} className="hidden sm:block opacity-60" />
                            </button>
                            {exportExpanded && (
                                <div className="absolute top-full left-0 sm:left-auto sm:right-0 mt-2 w-52 bg-surface border border-rule rounded-panel shadow-float p-1.5 flex flex-col gap-1 animate-fade-in origin-top-right overflow-hidden">
                                    <button
                                        onClick={() => { setShowImportModal(true); setExportExpanded(false); }}
                                        className="w-full text-left px-3 py-2 hover:bg-rule-soft rounded-control text-body text-ink-2 hover:text-ink transition-colors duration-150 ease-spring flex items-center gap-3"
                                    >
                                        <FaFileImport className="text-accent" /> Import schedule
                                    </button>
                                    <button
                                        onClick={copyExportData}
                                        className="w-full text-left px-3 py-2 hover:bg-rule-soft rounded-control text-body text-ink-2 hover:text-ink transition-colors duration-150 ease-spring flex items-center gap-3"
                                    >
                                        <FaClipboard className="text-accent" /> Copy JSON
                                    </button>
                                    <button
                                        onClick={downloadExportFile}
                                        className="w-full text-left px-3 py-2 hover:bg-rule-soft rounded-control text-body text-ink-2 hover:text-ink transition-colors duration-150 ease-spring flex items-center gap-3"
                                    >
                                        <FaFileCode className="text-accent-2" /> Download JSON
                                    </button>
                                </div>
                            )}
                        </div>

                        {/* Copy — as text or as an image */}
                        <div className="shrink-0 relative z-50">
                            <button
                                onClick={() => { setCopyExpanded(!copyExpanded); setExportExpanded(false); }}
                                aria-expanded={copyExpanded}
                                className={`flex items-center gap-2 px-3 py-2.5 sm:py-1.5 rounded-pill text-body transition-colors duration-150 ease-spring ${copyExpanded ? 'bg-accent text-accent-ink' : 'bg-rule-soft hover:bg-rule text-ink'}`}
                                title="Copy your schedule"
                            >
                                <FaCopy /> <span className="hidden sm:inline">Copy</span>
                                <FaChevronDown size={9} className="hidden sm:block opacity-60" />
                            </button>
                            {copyExpanded && (
                                <div className="absolute top-full left-0 sm:left-auto sm:right-0 mt-2 w-48 bg-surface border border-rule rounded-panel shadow-float p-1.5 flex flex-col gap-1 animate-fade-in origin-top-right overflow-hidden">
                                    <button
                                        onClick={() => { copyRoutineText(); setCopyExpanded(false); }}
                                        className="w-full text-left px-3 py-2 hover:bg-rule-soft rounded-control text-body text-ink-2 hover:text-ink transition-colors duration-150 ease-spring flex items-center gap-3"
                                    >
                                        <FaCopy className="text-accent" /> As text
                                    </button>
                                    <button
                                        onClick={() => { copyImageToClipboard(); setCopyExpanded(false); }}
                                        className="w-full text-left px-3 py-2 hover:bg-rule-soft rounded-control text-body text-ink-2 hover:text-ink transition-colors duration-150 ease-spring flex items-center gap-3"
                                    >
                                        <FaClipboard className="text-accent-2" /> As image
                                    </button>
                                </div>
                            )}
                        </div>

                        <button onClick={downloadImage} className="shrink-0 flex items-center gap-2 px-3 py-2.5 sm:py-1.5 bg-accent-gradient hover:shadow-hover rounded-pill text-body text-accent-ink shadow-rest transition-shadow duration-150 ease-spring" title="Download PNG">
                            <FaDownload /> <span className="hidden sm:inline">PNG</span>
                        </button>
                    </div>
                </div>

                {/* Summary strip */}
                {summary && (
                    <div className="mb-3 flex flex-wrap gap-1.5 shrink-0 text-mini text-ink-2">
                        <span className="px-2.5 py-1 rounded-pill bg-rule-soft"><strong className="text-ink">{summary.count}</strong> {summary.count === 1 ? 'course' : 'courses'}</span>
                        <span className="px-2.5 py-1 rounded-pill bg-rule-soft"><strong className="text-ink">{summary.classDays}</strong> class {summary.classDays === 1 ? 'day' : 'days'}</span>
                        {summary.freeDays.length > 0 && (
                            <span className="px-2.5 py-1 rounded-pill bg-rule-soft">Free: <strong className="text-ink">{summary.freeDays.join(' · ')}</strong></span>
                        )}
                    </div>
                )}

                {/* Mobile-only day switcher — desktop always shows all 7 days */}
                <div className="md:hidden flex gap-1.5 mb-3 overflow-x-auto pb-1 shrink-0">
                    {DAYS.map(day => (
                        <button
                            key={day}
                            onClick={() => setSelectedDay(day)}
                            className={`shrink-0 px-3 py-1.5 rounded-pill text-mini font-bold transition-colors duration-150 ease-spring ${selectedDay === day ? 'bg-accent-gradient text-accent-ink shadow-rest' : 'bg-rule-soft text-ink-3 hover:bg-rule hover:text-ink'}`}
                        >
                            {day}
                        </button>
                    ))}
                </div>

                {/* The Grid Container - Capture Target */}
                <div data-cat-perch className="relative flex-1 min-h-0 flex flex-col">
                <div ref={scheduleRef} className="p-2 bg-surface w-full flex-1 min-h-0 flex flex-col">
                    <div className="flex-1 grid grid-cols-[60px_1fr] md:grid-cols-[80px_repeat(7,minmax(0,1fr))] h-full relative">

                        {/* 1. Time Column */}
                        <div className="relative h-full border-r border-rule">
                            {/* Header */}
                            <div className="h-8 border-b border-rule flex items-center justify-center text-micro font-bold text-ink-3 uppercase tracking-wider absolute w-full top-0 z-10">Time</div>

                            {/* Time Labels */}
                            <div className="absolute top-8 bottom-0 w-full">
                                {TIME_SLOTS.map((slot, i) => {
                                    const { top } = getPosition(slot.start, 0); // Height doesn't matter for label pos
                                    return (
                                        <div
                                            key={i}
                                            className={`absolute w-full text-right pr-2 text-micro text-ink-3 font-mono flex items-center justify-end ${i === 0 ? 'translate-y-1' : '-translate-y-1/2'}`}
                                            style={{ top }}
                                        >
                                            <span className="bg-surface/80 px-1 rounded-chip">{slot.label}</span>
                                        </div>
                                    );
                                })}
                            </div>
                        </div>

                        {/* 2. Day Columns */}
                        {DAYS.map(day => (
                            <div key={day} className={`relative h-full border-r border-rule last:border-r-0 ${day === selectedDay ? 'block' : 'hidden md:block'}`}>
                                {/* Header */}
                                <div className={`h-8 border-b border-rule flex items-center justify-center gap-1.5 text-body font-bold absolute w-full top-0 z-10 ${lockedDays.includes(day) ? 'text-ink-3' : 'text-ink'}`}>
                                    {day}
                                    <button
                                        onClick={() => toggleDayLock(day)}
                                        aria-pressed={lockedDays.includes(day)}
                                        aria-label={lockedDays.includes(day) ? `Unlock ${day}` : `Lock ${day}`}
                                        title={lockedDays.includes(day) ? `${day} is locked, so no course on ${day} can be taken. Click to unlock it.` : `Lock ${day}: you won't be able to take any course that meets on ${day}.`}
                                        className={`p-1 rounded-chip transition-colors duration-150 ease-spring cursor-pointer ${lockedDays.includes(day) ? 'text-bad' : 'text-ink-3 opacity-40 hover:opacity-100 hover:text-ink'}`}
                                    >
                                        {lockedDays.includes(day) ? <FaLock size={11} /> : <FaLockOpen size={11} />}
                                    </button>
                                </div>

                                {/* Content Area */}
                                <div
                                    className="absolute top-8 bottom-0 w-full"
                                    onMouseMove={(e) => handleGridMouseMove(e, day)}
                                    onMouseLeave={handleGridMouseLeave}
                                >
                                    {lockedDays.includes(day) && (
                                        <div className="absolute inset-0 bg-bad/5 pointer-events-none" />
                                    )}

                                    {/* Background Grid Lines */}
                                    {TIME_SLOTS.map((slot, i) => {
                                        const { top } = getPosition(slot.start, 0);
                                        return (
                                            <div
                                                key={`line-${i}`}
                                                className="absolute w-full border-t border-rule pointer-events-none"
                                                style={{ top }}
                                            />
                                        );
                                    })}

                                    {/* Courses */}
                                    {daySchedules[day]?.map((item, i) => (
                                        <div
                                            key={i}
                                            title={!item.isGap && !item.isPreview && item.course.section !== 'Custom'
                                                ? `${item.course.courseCode} · Sec ${item.course.section} · ${item.course.facultyCode || 'TBA'} · ${item.course.room || 'TBA'} · ${item.course.seat ?? '—'} seats — click to change section`
                                                : undefined}
                                            onClick={(e) => {
                                                if (item.isGap || item.isPreview || item.course.section === 'Custom') return;
                                                const r = e.currentTarget.getBoundingClientRect();
                                                setSwapMenu({ course: item.course, rect: { top: r.top, bottom: r.bottom, left: r.left } });
                                            }}
                                            className={`course-block absolute inset-x-0 mx-0.5 rounded-control shadow-rest p-1 text-mini text-accent-ink border border-accent-ink/20 flex flex-col justify-center items-center transition-transform duration-150 ease-spring ${!item.isGap && !item.isPreview && item.course.section !== 'Custom' ? 'cursor-pointer' : 'cursor-default'} group overflow-hidden ${item.color} ${item.isPreview
                                                ? 'opacity-50 border-dashed border-ink-3/50 pointer-events-none'
                                                : item.isGap ? 'z-0' : 'hover:scale-[1.02] hover:z-20'
                                                }`}
                                            onMouseDown={(e) => {
                                                if (item.course.section === 'Custom' && !item.isGap && !item.isPreview) {
                                                    // Approx start/end for handler
                                                    const t = parseFloat(item.style.top);
                                                    const h = parseFloat(item.style.height);
                                                    const start = START_OF_DAY + (t / 100) * TOTAL_MINS;
                                                    const end = start + (h / 100) * TOTAL_MINS;
                                                    handleDragStart(e, item.course, day, { start, end }, item.style.top, item.style.height, 'move');
                                                }
                                            }}
                                            style={{
                                                top: item.style.top,
                                                height: item.style.height,
                                                minHeight: '20px' // Ensure visibility for short blocks
                                            }}
                                        >
                                            {item.isGap ? (
                                                <div className="flex flex-col items-center justify-center text-micro font-mono tracking-wider opacity-70 leading-tight">
                                                    <span className="font-bold uppercase text-[9px] mb-0.5">Gap</span>
                                                    <span>{item.label}</span>
                                                </div>
                                            ) : (
                                                <>
                                                    {!item.isPreview && (
                                                        <div
                                                            className="absolute top-0.5 right-0.5 p-0.5 opacity-0 group-hover:opacity-100 transition-opacity duration-150 ease-spring flex gap-1 z-30"
                                                        >
                                                            {/* Edit Button */}
                                                            {item.course.section === 'Custom' && (
                                                                <div
                                                                    className="p-0.5 cursor-pointer text-accent-ink/70 hover:text-accent-ink bg-ink/20 rounded-pill"
                                                                    onClick={(e) => {
                                                                        e.stopPropagation();
                                                                        handleEditEvent(item.course);
                                                                    }}
                                                                    title="Edit Event"
                                                                >
                                                                    {/* Simple Pen Icon manually since we might replace icons */}
                                                                    <svg stroke="currentColor" fill="currentColor" strokeWidth="0" viewBox="0 0 512 512" height="8" width="8" xmlns="http://www.w3.org/2000/svg"><path d="M497.9 142.1l-46.1 46.1c-4.7 4.7-12.3 4.7-17 0l-111-111c-4.7-4.7-4.7-12.3 0-17l46.1-46.1c18.7-18.7 49.1-18.7 67.9 0l60.1 60.1c18.8 18.7 18.8 49.1 0 67.9zM284.2 99.8L21.6 362.4.4 483.9c-2.9 16.4 11.4 30.6 27.8 27.8l121.5-21.3 262.6-262.6c4.7-4.7 4.7-12.3 0-17l-111-111c-4.8-4.7-12.4-4.7-17.1 0zM124.1 339.9c-5.5-5.5-5.5-14.3 0-19.8l154-154c5.5-5.5 14.3-5.5 19.8 0s5.5 14.3 0 19.8l-154 154c-5.5 5.5-14.3 5.5-19.8 0zM88 424h48v36.3l-64.5 11.3-31.1-31.1L51.7 376H88v48z"></path></svg>
                                                                </div>
                                                            )}
                                                            {/* Delete Button */}
                                                            <div
                                                                className="p-0.5 cursor-pointer text-accent-ink/70 hover:text-accent-ink bg-ink/20 rounded-pill"
                                                                onClick={(e) => {
                                                                    e.stopPropagation();
                                                                    handleCourseSelect(item.course);
                                                                }}
                                                                title="Remove from schedule"
                                                            >
                                                                <FaTimes size={8} />
                                                            </div>
                                                        </div>
                                                    )}
                                                    <div className={`cb-title leading-tight text-center truncate w-full ${item.course.section === 'Custom' ? 'font-bold' : 'text-lead font-extrabold tracking-tight'}`}>
                                                        {item.course.courseCode}
                                                        {item.course.section !== 'Custom' && <span className="cb-sec font-bold opacity-80"> · {item.course.section}</span>}
                                                        {item.course.section !== 'Custom' && isLabCode(item.course.courseCode) && (
                                                            <span className="ml-1 align-middle px-1 py-px rounded-chip bg-black/25 text-[8px] font-bold tracking-wide">LAB</span>
                                                        )}
                                                    </div>
                                                    {item.course.section === 'Custom' ? (
                                                        <div className="flex flex-col items-center w-full">
                                                            <div className="text-micro opacity-80 text-center truncate w-full mt-0.5">
                                                                {(() => {
                                                                    const diff = (parseFloat(item.style.height)) * TOTAL_MINS / 100;
                                                                    const h = Math.floor(diff / 60);
                                                                    const m = Math.round(diff % 60);
                                                                    return `${h > 0 ? h + ' hr ' : ''}${m > 0 ? m + ' min' : ''}`;
                                                                })()}
                                                            </div>
                                                            <div className="text-mini font-semibold opacity-90 text-center truncate w-full mt-2.5">
                                                                {(() => {
                                                                    const top = parseFloat(item.style.top);
                                                                    const height = parseFloat(item.style.height);
                                                                    const s = START_OF_DAY + (top / 100) * TOTAL_MINS;
                                                                    const e = s + (height / 100) * TOTAL_MINS;
                                                                    return `${minutesToTimeStr(s)} - ${minutesToTimeStr(e)}`;
                                                                })()}
                                                            </div>
                                                        </div>
                                                    ) : (
                                                        <>
                                                            <div className="cb-fac text-body font-medium leading-tight text-center truncate w-full opacity-85">{item.course.facultyCode}</div>
                                                            {item.course.room && (
                                                                <div className="cb-room mt-1.5 inline-flex items-center gap-1 max-w-full px-1.5 py-0.5 rounded-pill bg-black/20 text-micro font-medium">
                                                                    <FaMapMarkerAlt size={8} className="shrink-0" />
                                                                    <span className="truncate">{item.course.room}</span>
                                                                </div>
                                                            )}
                                                        </>
                                                    )}
                                                </>
                                            )}
                                        </div>
                                    ))}
                                </div>
                            </div>
                        ))}
                    </div>

                    {/* Footer Logo for Screenshot */}
                    <div className="text-right mt-2 text-ink-3 text-micro font-mono font-semibold opacity-90 shrink-0">
                        Generated by course-koi.maharun.dev
                    </div>
                </div>

                {/* Empty state — outside the capture target so it never lands in exports */}
                {selectedCourses.length === 0 && !previewCourse && (
                    <div className="absolute inset-0 top-8 flex items-center justify-center pointer-events-none">
                        <div className="flex flex-col items-center gap-2 text-center px-4">
                            <span className="w-11 h-11 rounded-pill bg-accent/10 text-accent flex items-center justify-center">
                                <FaRegCalendarPlus size={20} />
                            </span>
                            <p className="text-body font-semibold text-ink-2">Your schedule is empty</p>
                            <p className="text-mini text-ink-3 max-w-[16rem]">Pick sections from the course list <span className="hidden md:inline">on the right </span>to build your week.</p>
                        </div>
                    </div>
                )}
                </div>

                {/* Outside the capture target so it never lands in exported images */}
                <a
                    href="https://nsuplanner.maharun.dev/"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="group shrink-0 mt-2 flex items-center justify-center gap-1.5 text-mini text-ink-3 hover:text-accent transition-colors duration-150 ease-spring"
                >
                    Done with this semester? Plan the rest of your NSU degree in
                    <span className="font-semibold text-accent">NSU Planner</span>
                    <FaArrowRight size={9} className="transition-transform duration-150 ease-spring group-hover:translate-x-0.5" />
                </a>
            </div>



            {/* Section swapper — portalled to <body> so no panel's overflow can clip it */}
            {swapMenu && typeof document !== 'undefined' && createPortal(
                (() => {
                    const sections = allRows
                        .filter(r => r.courseCode === swapMenu.course.courseCode)
                        .sort((a, b) => Number(a.section) - Number(b.section));
                    const MENU_W = 310;
                    const MENU_H = 300;
                    const left = Math.max(8, Math.min(swapMenu.rect.left, window.innerWidth - MENU_W - 8));
                    const below = swapMenu.rect.bottom + 6;
                    const top = below + MENU_H > window.innerHeight ? Math.max(8, swapMenu.rect.top - MENU_H - 6) : below;
                    const current = selectedCourses.find(c => c.courseCode === swapMenu.course.courseCode);
                    return (
                        <div
                            data-swap-menu
                            className="fixed z-[120] w-[310px] rounded-control border border-rule bg-raised shadow-float overflow-hidden"
                            style={{ left, top, maxHeight: MENU_H }}
                        >
                            <div className="flex items-center justify-between px-3 py-2 border-b border-rule">
                                <span className="text-body font-semibold text-ink">{swapMenu.course.courseCode} · change section</span>
                                <button
                                    onClick={() => { setSwapMenu(null); setHoveredCourse(null); }}
                                    aria-label="Close"
                                    className="text-ink-3 hover:text-ink transition-colors duration-150 ease-spring"
                                >
                                    <FaTimes size={11} />
                                </button>
                            </div>
                            <ul className="overflow-y-auto custom-scrollbar p-1.5 flex flex-col gap-1" style={{ maxHeight: MENU_H - 41 }}>
                                {sections.map(sec => {
                                    const isCurrent = current?.id === sec.id;
                                    const reason = isCurrent ? null : swapBlockReason(sec);
                                    return (
                                        <li key={sec.id}>
                                            <button
                                                disabled={!!reason}
                                                onMouseEnter={() => { if (!isCurrent && !reason) setHoveredCourse(sec); }}
                                                onMouseLeave={() => setHoveredCourse(prev => prev?.id === sec.id ? null : prev)}
                                                onClick={() => {
                                                    if (isCurrent) { setSwapMenu(null); return; }
                                                    handleCourseSelect(sec);
                                                    setSwapMenu(null);
                                                    setHoveredCourse(null);
                                                }}
                                                className={`w-full text-left px-2.5 py-2 rounded-control border transition-colors duration-150 ease-spring ${isCurrent
                                                    ? 'bg-accent/15 border-accent/40'
                                                    : reason
                                                        ? 'bg-rule-soft border-transparent opacity-45 cursor-not-allowed'
                                                        : 'bg-rule-soft border-transparent hover:bg-rule cursor-pointer'}`}
                                            >
                                                <div className="flex items-center justify-between gap-2">
                                                    <span className={`text-body font-semibold ${isCurrent ? 'text-accent' : 'text-ink'}`}>
                                                        Sec {sec.section} <span className="font-semibold text-accent">· {sec.facultyCode || 'TBA'}</span>
                                                    </span>
                                                    {isCurrent ? (
                                                        <span className="flex items-center gap-1 text-micro font-bold text-accent"><FaCheck size={9} /> Current</span>
                                                    ) : (
                                                        <span className={`flex items-center gap-1 text-mini font-medium tabular font-mono ${seatAvailabilityColor(sec.seat)}`}>
                                                            <FaChair size={10} className="opacity-70" /> {sec.seat ?? '—'}
                                                        </span>
                                                    )}
                                                </div>
                                                <div className="text-mini text-ink-3 mt-0.5">{sec.time} · {sec.room || 'TBA'}</div>
                                                {reason && <div className="text-micro text-bad mt-0.5">{reason}</div>}
                                            </button>
                                        </li>
                                    );
                                })}
                            </ul>
                        </div>
                    );
                })(),
                document.body
            )}
        </div>
    );
}

// Memoized so opening/closing the sidebar (or any unrelated parent state
// change) does not re-render the whole schedule grid.
export default memo(ScheduleView);
