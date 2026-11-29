// Loaded by demo/index.html?bench: scrolls the page and displays real frame pacing.
import { Glass } from '../src/index.js';
const orig = Glass.prototype._render;
let total = 0, calls = 0;
Glass.prototype._render = function () { const t = performance.now(); orig.call(this); total += performance.now() - t; calls++; };
const main = document.querySelector('main');
document.body.style.minHeight = '4000px';
main.style.paddingBottom = '2500px';
const frames = [];
let framesSinceStart = 0, last = 0;
function finish() {
  const d = [...frames].sort((a, b) => a - b);
  const avg = d.reduce((a, b) => a + b, 0) / d.length;
  const p95 = d[Math.floor(d.length * 0.95)];
  const text = `avg ${avg.toFixed(1)}ms · p95 ${p95.toFixed(1)}ms · max ${d[d.length - 1].toFixed(1)}ms · js ${(total / frames.length).toFixed(2)}ms · dpr ${devicePixelRatio}`;
  document.title = text;
  const el = document.createElement('div');
  el.id = 'bench';
  el.textContent = text;
  Object.assign(el.style, { position: 'fixed', top: '48px', left: '8px', zIndex: 9999, background: 'rgba(0,0,0,.82)', color: '#fff', font: '600 16px/1.2 monospace', padding: '8px 10px', borderRadius: '8px' });
  document.body.append(el);
}
function step(t) {
  if (last) frames.push(t - last);
  last = t;
  scrollBy(0, 8);
  if (++framesSinceStart < 180) requestAnimationFrame(step);
  else finish();
}
setTimeout(() => { total = calls = 0; scrollTo(0, 0); requestAnimationFrame(step); }, 1000);
