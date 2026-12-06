'use client';

/** A text-free weekly timetable drawn from shapes: five day columns, a few
 *  blocks that pop in one by one, and a dashed ghost block like the hover preview. */
const DAYS = ['S', 'M', 'T', 'W', 'R'];

// col / row are 1-based grid positions. ST and MW pairs share a row, as real sections do.
const BLOCKS: { col: number; row: number; color: string }[] = [
  { col: 1, row: 1, color: 'var(--color-cat-4)' },
  { col: 3, row: 1, color: 'var(--color-cat-4)' },
  { col: 2, row: 2, color: 'var(--color-cat-2)' },
  { col: 4, row: 2, color: 'var(--color-cat-2)' },
  { col: 1, row: 3, color: 'var(--color-cat-1)' },
  { col: 3, row: 3, color: 'var(--color-cat-1)' },
  { col: 5, row: 2, color: 'var(--color-cat-3)' },
];
const GHOST = [{ col: 2, row: 4 }, { col: 4, row: 4 }];

export default function MiniSchedule() {
  return (
    <div
      aria-hidden
      className="w-full max-w-[420px] rounded-chip border border-rule bg-surface shadow-rest p-3"
    >
      <div className="grid grid-cols-5 gap-1.5 mb-1.5">
        {DAYS.map((d) => (
          <span key={d} className="text-center text-micro font-mono text-ink-3">{d}</span>
        ))}
      </div>
      <div className="grid grid-cols-5 grid-rows-4 gap-1.5 h-[112px]">
        {BLOCKS.map((b, i) => (
          <div
            key={`${b.col}-${b.row}`}
            className="cell-enter rounded-[6px] p-1.5 flex flex-col gap-1 justify-center"
            style={{
              gridColumn: b.col,
              gridRow: b.row,
              backgroundColor: b.color,
              ['--i' as string]: String(6 + i * 3),
            }}
          >
            <span className="h-[5px] w-4/5 rounded-pill bg-white/85" />
            <span className="h-[4px] w-3/5 rounded-pill bg-white/55" />
          </div>
        ))}
        {GHOST.map((g, i) => (
          <div
            key={`g${g.col}`}
            className="cell-enter rounded-[6px] border border-dashed border-accent bg-accent/10"
            style={{ gridColumn: g.col, gridRow: g.row, ['--i' as string]: String(30 + i * 3) }}
          />
        ))}
      </div>
    </div>
  );
}
