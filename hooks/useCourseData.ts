import { useState, useEffect, useMemo } from 'react';
import { CourseRow } from '@/types/course';
import { useLocalStorage } from './useLocalStorage';

export default function useCourseData() {
  const [rows, setRows] = useState<CourseRow[]>([]);
  const [savedCourses, setSavedCourses] = useLocalStorage<CourseRow[]>('savedCourses', []);
  const [starredCourses, setStarredCourses] = useLocalStorage<CourseRow[]>('starredCourses', []);
  const [coursePriorities, setCoursePriorities] = useLocalStorage<Record<string, number>>('coursePriorities', {});
  const [inputCourse, setInputCourse] = useState('');
  const [showDialog, setShowDialog] = useState<string | null>(null);
  const [lastUpdated, setLastUpdated] = useState<string | null>(null);

  useEffect(() => {
    fetch('/last_updated.json')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => setLastUpdated(data?.lastUpdated ?? null))
      .catch(() => setLastUpdated(null));
  }, []);

  useEffect(() => {
    fetch('/courses.csv')
      .then((r) => r.text())
      .then((txt) => {
        const parsed: CourseRow[] = txt
          .trim()
          .split(/\r?\n/)
          .slice(1)
          .filter(Boolean)
          .map((ln) => ln.split(',').map((c) => c.trim()))
          .map((c) => ({
            id: `${c[0]}-${c[2]}`,
            courseCode: c[0],
            credit: Number(c[1]),
            section: c[2],
            facultyCode: c[3],
            days: c[4],
            time: `${c[4]} ${c[5]}`,
            room: c[6],
            seat: Number(c[7]),
          }));
        setRows(parsed);
      });
  }, []);

  const courseOptions = useMemo(() => Array.from(new Set(rows.map((r) => r.courseCode))).sort(), [rows]);

  const addCourse = (code?: string) => {
    const courseToFind = code ? code.toUpperCase().trim() : inputCourse.toUpperCase().trim();
    const courseToAdd = rows.find((r) => r.courseCode.toUpperCase() === courseToFind);
    if (courseToAdd && !savedCourses.some((saved) => saved.courseCode === courseToAdd.courseCode)) {
      setSavedCourses([...savedCourses, courseToAdd]);
      if (!code) setInputCourse('');
      setShowDialog('added');
      setTimeout(() => setShowDialog(null), 3000);
    } else {
      setShowDialog('error');
      setTimeout(() => setShowDialog(null), 3000);
    }
  };

  // Match a loosely typed code to an offered course. Case doesn't matter, and
  // combined codes like "CSE499B/EEE499B/ETE499B" can be matched by any one part
  // ("cse499b"), since that is how people write them.
  const resolveCourseCode = (token: string): string | null => {
    const t = token.trim().toUpperCase();
    if (!t) return null;
    const exact = courseOptions.find((c) => c.toUpperCase() === t);
    if (exact) return exact;
    return courseOptions.find((c) => c.toUpperCase().split('/').includes(t)) ?? null;
  };

  // Add many courses at once from messy input. One functional update, so the
  // courses don't overwrite each other the way repeated addCourse() calls would.
  const addCourses = (tokens: string[]) => {
    const added: string[] = [];
    const existing: string[] = [];
    const missing: string[] = [];
    const toAdd: CourseRow[] = [];
    const seen = new Set<string>();

    for (const token of tokens) {
      const code = resolveCourseCode(token);
      if (!code) { missing.push(token); continue; }
      if (seen.has(code)) continue;
      seen.add(code);
      if (savedCourses.some((s) => s.courseCode === code)) { existing.push(code); continue; }
      const row = rows.find((r) => r.courseCode === code);
      if (row) { toAdd.push(row); added.push(code); } else { missing.push(token); }
    }

    if (toAdd.length > 0) {
      setSavedCourses((prev) => [...prev, ...toAdd.filter((r) => !prev.some((p) => p.courseCode === r.courseCode))]);
    }
    return { added, existing, missing };
  };

  return {
    rows,
    lastUpdated,
    savedCourses,
    setSavedCourses,
    starredCourses,
    setStarredCourses,
    coursePriorities,
    setCoursePriorities,
    courseOptions,
    addCourse,
    addCourses,
    resolveCourseCode,
    inputCourse,
    setInputCourse,
    showDialog,
    setShowDialog,
  };
}