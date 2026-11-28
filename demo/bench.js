// Loaded by demo/index.html?bench: scrolls the page and reports average render cost per frame.
import { Glass } from '../src/index.js';
const orig = Glass.prototype._render;
let total = 0, calls = 0;
Glass.prototype._render = function () { const t = performance.now(); orig.call(this); total += performance.now() - t; calls++; };
let frames = 0;
const main = document.querySelector('main');
document.body.style.height = '3000px';
main.style.paddingBottom = '2000px';
function step() {
  scrollBy(0, 6);
  if (++frames < 120) requestAnimationFrame(step);
  else { const r = `bench ${(total / frames).toFixed(2)}ms/frame ${(calls / frames).toFixed(1)} renders/frame`; document.title = r; const d = document.createElement("div"); d.id = "bench"; d.textContent = r; Object.assign(d.style, { position: "fixed", top: "8px", left: "8px", zIndex: 9, background: "#000", color: "#fff", font: "20px monospace", padding: "6px" }); document.body.append(d); }
}
setTimeout(() => { total = calls = 0; requestAnimationFrame(step); }, 800);
