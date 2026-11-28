// Single rAF loop shared by every glass element and animation.
const tasks = new Set();
let raf = 0;
let last = 0;

function frame(now) {
  raf = 0;
  const dt = last ? Math.min((now - last) / 1000, 0.05) : 1 / 60;
  last = now;
  for (const t of [...tasks]) {
    if (t(dt, now) === false) tasks.delete(t);
  }
  if (tasks.size) raf = requestAnimationFrame(frame);
  else last = 0;
}

export function schedule(task) {
  tasks.add(task);
  if (!raf) raf = requestAnimationFrame(frame);
  return () => tasks.delete(task);
}

export function wake() {
  if (!raf && tasks.size) raf = requestAnimationFrame(frame);
}
