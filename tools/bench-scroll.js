// Scroll benchmark expression for tools/cdp.mjs: frame times while scrolling the demo.
(async () => {
  const { Glass } = await import('/src/index.js');
  const orig = Glass.prototype._render; let js = 0, calls = 0;
  Glass.prototype._render = function () { const t = performance.now(); orig.call(this); js += performance.now() - t; calls++; };
  const long = []; new PerformanceObserver((l) => l.getEntries().forEach((e) => long.push(Math.round(e.duration)))).observe({ type: 'longtask' });
  document.body.style.minHeight = '4000px';
  const se = document.scrollingElement; se.scrollTop = 0;
  await new Promise((r) => setTimeout(r, 500));
  const d = []; let last = performance.now(), n = 0;
  await new Promise((res) => { const f = (t) => { d.push(t - last); last = t; se.scrollTop += 8; if (++n < 180) requestAnimationFrame(f); else res(); }; requestAnimationFrame(f); });
  d.sort((a, b) => a - b);
  return { frames: n, avgFrame: +(d.reduce((a, b) => a + b) / n).toFixed(2), p95: +d[Math.floor(n * 0.95)].toFixed(1), max: +d[n - 1].toFixed(1), jsPerFrame: +(js / n).toFixed(2), rendersPerFrame: +(calls / n).toFixed(1), longtasks: long, glasses: document.querySelectorAll('.lg-glass').length, scrollMax: se.scrollHeight - innerHeight };
})()
