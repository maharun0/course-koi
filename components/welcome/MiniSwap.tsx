'use client';

/** Looping demo: a section is picked from the list and lands in the grid. The
 *  cell is 200px wide with a 28px gap, which is what the `mini-drag` keyframe
 *  offsets assume. Static under reduced motion (see globals.css). */
const LIST = ['EEE141 · 11', 'CSE115 · 3', 'MAT120 · 7'];

export default function MiniSwap() {
  return (
    <div
      aria-hidden
      className="h-[186px] rounded-chip border border-rule bg-surface shadow-rest flex items-center justify-center overflow-hidden"
    >
      <div className="flex items-center gap-[28px] scale-[0.82] sm:scale-100 origin-center">
        <div className="mini-cell relative w-[200px] h-[120px] rounded-[6px] border border-dashed border-rule">
          <span className="absolute top-1.5 left-2 text-micro font-mono text-ink-3">Sun · Tue</span>
          <div className="mini-drag absolute left-3 top-1/2 -translate-y-1/2 flex items-center gap-1.5 rounded-[6px] bg-raised border border-rule shadow-hover px-2.5 py-1.5">
            <span className="w-1.5 h-1.5 rounded-pill bg-cat-4" />
            <span className="text-mini font-mono font-semibold text-ink whitespace-nowrap">MAT120 · 7</span>
            <svg width="14" height="14" viewBox="0 0 16 16" className="absolute -right-2 -bottom-2 drop-shadow">
              <path d="M2 1l11 6-5 1.3L6.5 14z" fill="#fff" stroke="#17162b" strokeWidth="1" strokeLinejoin="round" />
            </svg>
          </div>
        </div>
        <div className="flex flex-col gap-1.5 w-[120px]">
          <span className="text-micro uppercase tracking-wide text-ink-3">Sections</span>
          {LIST.map((c, i) => (
            <span
              key={c}
              className={`text-mini font-mono text-ink-2 rounded-chip border border-rule px-2 py-1 ${i === 2 ? 'opacity-40' : 'opacity-70'}`}
            >
              {c}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}
