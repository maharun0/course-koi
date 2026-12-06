'use client';

import { useEffect, useRef } from 'react';

// The clip is 84x150 with a transparent background: the cat rises from the
// bottom edge over ~1s and then holds. Retreating is done here with a CSS
// slide, since the clip itself never goes back down.
const W = 84;
const H = 150;

const rand = (min: number, max: number) => min + Math.random() * (max - min);

interface Perch {
  left: number; // range the cat's left edge may take
  right: number;
  bottom: number; // y of the surface the cat sits on
}

/** A random surface to peek over: the bottom of the window, or the top edge of
 *  anything marked data-cat-perch (the schedule grid). */
function pickPerch(): Perch | null {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  // Keep clear of anything marked data-cat-avoid (the right-hand course panel):
  // on wide layouts that is a column on the right, so the window-bottom perch
  // stops short of it.
  let rightLimit = vw - W - 12;
  document.querySelectorAll<HTMLElement>('[data-cat-avoid]').forEach((el) => {
    const r = el.getBoundingClientRect();
    if (r.width < vw * 0.6 && r.left > vw / 2) rightLimit = Math.min(rightLimit, r.left - W - 12);
  });
  const options: Perch[] = [
    { left: 12, right: rightLimit, bottom: vh },
    { left: 12, right: rightLimit, bottom: vh },
  ];
  document.querySelectorAll<HTMLElement>('[data-cat-perch]').forEach((el) => {
    const r = el.getBoundingClientRect();
    if (r.width < W + 24 || r.top < 60 || r.top > vh - 30) return;
    options.push({ left: r.left + 8, right: Math.min(r.right, rightLimit + W) - W - 8, bottom: r.top });
  });
  return options[Math.floor(Math.random() * options.length)] ?? null;
}

export default function CatPeek() {
  const wrapRef = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const wrap = wrapRef.current;
    const video = videoRef.current;
    if (!wrap || !video) return;

    // Skip where it would look wrong or annoy: reduced motion, and Safari, which
    // can't play VP8 with an alpha channel (the cat would sit in a black box).
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const ua = navigator.userAgent;
    const safari = /safari/i.test(ua) && !/chrome|chromium|android|edg/i.test(ua);
    if (reduced || safari) return;

    // ?cat in the URL makes it show up quickly, for testing.
    const eager = new URLSearchParams(window.location.search).has('cat');

    let cancelled = false;
    const timers = new Set<number>();
    const sleep = (ms: number) =>
      new Promise<void>((resolve) => {
        const id = window.setTimeout(() => { timers.delete(id); resolve(); }, ms);
        timers.add(id);
      });

    const place = (x: number, bottom: number, animate: boolean) => {
      wrap.style.transition = animate ? 'transform 900ms cubic-bezier(0.45, 0, 0.25, 1)' : 'none';
      wrap.style.transform = `translate(${Math.round(x)}px, ${Math.round(bottom - H)}px)`;
    };

    const rewind = async () => {
      video.style.transition = 'none';
      video.style.transform = 'translateY(100%)'; // stay hidden while seeking
      video.pause();
      await new Promise<void>((resolve) => {
        const done = () => { video.removeEventListener('seeked', done); resolve(); };
        video.addEventListener('seeked', done);
        video.currentTime = 0;
        window.setTimeout(done, 300);
      });
      video.style.transform = 'translateY(0)';
    };

    const peek = async (perch: Perch) => {
      let x = rand(perch.left, Math.max(perch.left, perch.right));
      place(x, perch.bottom, false);
      await rewind();
      wrap.style.visibility = 'visible';
      await video.play().catch(() => undefined);
      await sleep(1100); // rise
      if (cancelled) return;

      await sleep(rand(700, 1500)); // look around

      // Sometimes creep sideways along the edge before ducking.
      if (Math.random() < 0.55 && perch.right - perch.left > 120) {
        const dir = Math.random() < 0.5 ? -1 : 1;
        let next = x + dir * rand(90, 240);
        if (next < perch.left || next > perch.right) next = x - dir * rand(90, 240);
        next = Math.min(Math.max(next, perch.left), perch.right);
        place(next, perch.bottom, true);
        x = next;
        await sleep(950);
        await sleep(rand(500, 1100));
        if (cancelled) return;
      }

      // Duck back down behind the edge.
      video.style.transition = 'transform 420ms cubic-bezier(0.5, 0, 0.75, 0)';
      video.style.transform = 'translateY(100%)';
      await sleep(460);
      wrap.style.visibility = 'hidden';
    };

    const canShow = () => !document.hidden && !document.querySelector('dialog[open]');

    const run = async () => {
      await sleep(eager ? 1200 : rand(12000, 22000));
      while (!cancelled) {
        if (!canShow()) { await sleep(5000); continue; }
        const perch = pickPerch();
        if (perch) {
          // One to three peeks per visit, each from a fresh spot on the same edge.
          const peeks = 1 + (Math.random() < 0.45 ? 1 : 0) + (Math.random() < 0.15 ? 1 : 0);
          for (let i = 0; i < peeks && !cancelled; i++) {
            await peek(perch);
            if (i < peeks - 1) await sleep(rand(500, 1400));
          }
        }
        await sleep(eager ? 4000 : rand(25000, 70000));
      }
    };
    run();

    return () => {
      cancelled = true;
      timers.forEach((id) => window.clearTimeout(id));
      video.pause();
    };
  }, []);

  return (
    <div
      ref={wrapRef}
      aria-hidden
      className="fixed left-0 top-0 z-[60] pointer-events-none overflow-hidden"
      style={{ width: W, height: H, visibility: 'hidden', willChange: 'transform' }}
    >
      <video
        ref={videoRef}
        src="/cat-peek.webm"
        muted
        playsInline
        preload="auto"
        width={W}
        height={H}
        className="block"
        style={{
          transform: 'translateY(100%)',
          filter: 'drop-shadow(0 0 1px rgb(23 22 43 / 0.35)) drop-shadow(0 2px 4px rgb(23 22 43 / 0.2))',
        }}
      />
    </div>
  );
}
