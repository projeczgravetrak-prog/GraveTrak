import { useEffect, useRef } from 'react';

// One animation frame for all counters; only their text changes, so inventory
// calculations and the dashboard component do not rerender on every tick.
const counters = new Set();
let frame = null;
function tick(now) {
  frame = null;
  for (const update of counters) if (update(now)) counters.delete(update);
  if (counters.size) frame = requestAnimationFrame(tick);
}
function animate(update) {
  counters.add(update);
  if (frame === null) frame = requestAnimationFrame(tick);
  return () => {
    counters.delete(update);
    if (!counters.size && frame !== null) { cancelAnimationFrame(frame); frame = null; }
  };
}

export default function CountUpNumber({ value, ready = true, resetKey, suffix = '', decimals = 0 }) {
  const node = useRef(null);
  const current = useRef(0);
  const group = useRef(resetKey);
  const places = Number.isInteger(decimals) ? Math.max(0, Math.min(2, decimals)) : 0;
  const factor = 10 ** places;
  const target = Number.isFinite(Number(value)) ? Math.max(0, Math.round(Number(value) * factor) / factor) : 0;
  const format = number => number.toLocaleString(undefined, { maximumFractionDigits: places }) + suffix;
  const finalText = format(target);
  useEffect(() => {
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    let stop = () => {};
    const write = number => {
      current.current = number;
      if (node.current) node.current.textContent = format(number);
    };
    const from = group.current !== resetKey || !ready ? 0 : current.current;
    group.current = resetKey;
    if (!ready) { write(0); return undefined; }
    const finish = () => { if (media.matches) { stop(); write(target); } };
    if (media.matches || from === target) write(target);
    else {
      write(from);
      const started = performance.now();
      stop = animate(now => {
        const progress = Math.min(1, Math.max(0, (now - started) / 800));
        const next = progress === 1 ? target : Math.round((from + (target - from) * (1 - (1 - progress) ** 3)) * factor) / factor;
        if (next !== current.current) write(next);
        return progress === 1;
      });
    }
    media.addEventListener('change', finish);
    return () => { stop(); media.removeEventListener('change', finish); };
  }, [target, ready, resetKey, suffix, places]);
  return <><span className="cpdo-count-accessible">{finalText}</span><span ref={node} className="cpdo-count-value" aria-hidden="true">0{suffix}</span></>;
}
