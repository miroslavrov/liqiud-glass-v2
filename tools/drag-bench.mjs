// usage: CDP_PORT=9333 node tools/drag-bench.mjs <url> <css-selector> [dx] [dy]
// Presses on the element, drags it back and forth with real mouse events and reports frame times.
const [url, sel, DX = '160', DY = '0'] = process.argv.slice(2);
const P = process.env.CDP_PORT || 9333;
const t = await (await fetch(`http://localhost:${P}/json/new?about:blank`, { method: 'PUT' })).json();
const ws = new WebSocket(t.webSocketDebuggerUrl);
let id = 0; const pend = new Map();
ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id && pend.has(d.id)) { pend.get(d.id)(d); pend.delete(d.id); } };
await new Promise((r) => (ws.onopen = r));
const send = (method, params = {}) => new Promise((r) => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async (expression) => (await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })).result?.result?.value;
await send('Page.bringToFront');
await send('Network.enable'); await send('Network.setCacheDisabled', { cacheDisabled: true });
await send('Page.navigate', { url });
await new Promise((r) => setTimeout(r, 2500));
const box = await ev(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); e.scrollIntoView({block:'center'}); const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`);
await ev(`window.__ft = []; (() => { let l = performance.now(); const f = (t) => { __ft.push(t - l); l = t; if (!window.__stop) requestAnimationFrame(f); }; requestAnimationFrame(f); })(); 1`);
const [x0, y0] = box;
await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: x0, y: y0, button: 'left', clickCount: 1 });
const t0 = Date.now();
for (let i = 0; i < 120; i++) {
  const k = Math.sin((i / 120) * Math.PI * 4);
  await send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: x0 + k * +DX, y: y0 + k * +DY, button: 'left', buttons: 1 });
  await new Promise((r) => setTimeout(r, 16));
}
await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: x0, y: y0, button: 'left', clickCount: 1 });
await new Promise((r) => setTimeout(r, 1500));
const res = await ev(`(() => { window.__stop = 1; const d = __ft.slice(2).sort((a, b) => a - b); const n = d.length; return { frames: n, avg: +(d.reduce((a, b) => a + b, 0) / n).toFixed(1), p95: +d[Math.floor(n * .95)].toFixed(1), max: +d[n - 1].toFixed(1), canvases: document.querySelectorAll('.lg-canvas').length }; })()`);
console.log(sel, JSON.stringify(res), 'wall', Date.now() - t0, 'ms');
await fetch(`http://localhost:${P}/json/close/${t.id}`);
process.exit(0);
