import { useCallback, useEffect, useRef, useState } from "react";

export function advanceHistory(progress: number, delta: number, loop: boolean) {
  const next = progress + delta;
  return loop && (next > 1 || next < 0) ? ((next % 1) + 1) % 1 : Math.max(0, Math.min(1, next));
}
export function useSolarPlayback() {
  const [progress, setProgress] = useState(1), [playing, setPlaying] = useState(false), [rate, setRate] = useState(1), [reverse, setReverse] = useState(false), [loop, setLoop] = useState(true);
  const current = useRef(1);
  useEffect(() => {
    if (!playing) return;
    let raf = 0, previous = 0;
    const animate = (now: number) => {
      const dt = previous ? Math.min(.1, (now - previous) / 1000) : 0; previous = now;
      const next = advanceHistory(current.current, dt / 20 * rate * (reverse ? -1 : 1), loop);
      current.current = next; setProgress(next);
      if (!loop && (reverse ? next <= 0 : next >= 1)) setPlaying(false); else raf = requestAnimationFrame(animate);
    };
    raf = requestAnimationFrame(animate); return () => cancelAnimationFrame(raf);
  }, [playing, rate, reverse, loop]);
  const seek = useCallback((value: number) => { current.current = Math.max(0, Math.min(1, value)); setProgress(current.current); setPlaying(false); }, []);
  const toggle = () => {
    if (!playing && (reverse ? current.current <= 0 : current.current >= 1)) { current.current = reverse ? 1 : 0; setProgress(current.current); }
    setPlaying((p) => !p);
  };
  return { progress, playing, rate, setRate, reverse, setReverse, loop, setLoop, seek, toggle };
}
