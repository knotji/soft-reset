"use client";

import { useEffect, useId, useRef } from "react";
import type { Mood } from "@/lib/moods";
import { outline, type Shape } from "@/lib/shape";

/** The soft shape. It springs like jelly to each new outline; `slow` lets it ease back during the breath. */
export default function Blob({ shape, mood, slow }: { shape: Shape; mood: Mood; slow: boolean }) {
  const id = useId();
  const path = useRef<SVGPathElement>(null);
  const now = useRef<{ at: Shape; speed: number[] }>({ at: shape, speed: shape.map(() => 0) });

  useEffect(() => {
    const { at, speed } = now.current;
    const paint = () => path.current?.setAttribute("d", outline(now.current.at));
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
      now.current = { at: shape, speed: shape.map(() => 0) };
      return paint();
    }
    const [pull, drag] = slow ? [0.9, 2.2] : [190, 13];
    const next = [...at];
    let before = performance.now();
    let frame = requestAnimationFrame(function step(time) {
      const span = Math.min(0.05, Math.max(0, time - before) / 1000);
      before = time;
      let moving = false;
      // Small steps keep the spring steady on slow phones.
      for (let part = 0; part < 4; part++)
        for (let i = 0; i < next.length; i++) {
          speed[i] += ((shape[i] - next[i]) * pull - speed[i] * drag) * (span / 4);
          next[i] += speed[i] * (span / 4);
          if (Math.abs(speed[i]) > 0.002 || Math.abs(shape[i] - next[i]) > 0.002) moving = true;
        }
      now.current = { at: next, speed };
      paint();
      if (moving) frame = requestAnimationFrame(step);
    });
    return () => cancelAnimationFrame(frame);
  }, [shape, slow]);

  return (
    <svg viewBox="-1.5 -1.4 3 3" aria-hidden="true">
      <defs>
        <radialGradient id={`${id}f`} cx="0.36" cy="0.24" r="0.86">
          <stop offset="0" stopColor={mood.light} />
          <stop offset="0.5" stopColor={mood.body} />
          <stop offset="1" stopColor={mood.deep} />
        </radialGradient>
        <radialGradient id={`${id}s`}>
          <stop offset="0" stopColor={mood.deep} stopOpacity="0.6" />
          <stop offset="1" stopColor={mood.deep} stopOpacity="0" />
        </radialGradient>
      </defs>
      <ellipse className="shadow" cx="0" cy="1.18" rx="1.15" ry="0.2" fill={`url(#${id}s)`} />
      <path ref={path} className="soft-body" d={outline(shape)} fill={`url(#${id}f)`} />
    </svg>
  );
}
