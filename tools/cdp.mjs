// usage: CDP_PORT=9333 node tools/cdp.mjs <url> <js-expression-returning-promise>
const [url, expr] = process.argv.slice(2);
const list = await (await fetch(`http://localhost:${process.env.CDP_PORT || 9333}/json/list`)).json();
const t = await (await fetch(`http://localhost:${process.env.CDP_PORT || 9333}/json/new?about:blank`, { method: 'PUT' })).json();
const ws = new WebSocket(t.webSocketDebuggerUrl);
let id = 0; const pend = new Map();
ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id && pend.has(d.id)) { pend.get(d.id)(d); pend.delete(d.id); } };
await new Promise((r) => (ws.onopen = r));
const send = (method, params = {}) => new Promise((r) => { const i = ++id; pend.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
await send('Page.bringToFront');
if (process.env.EMULATE_DPR) await send('Emulation.setDeviceMetricsOverride', { width: +(process.env.EMULATE_W || 1200), height: +(process.env.EMULATE_H || 957), deviceScaleFactor: +process.env.EMULATE_DPR, mobile: false });
await send('Network.enable'); await send('Network.setCacheDisabled', { cacheDisabled: true });
await send('Page.navigate', { url });
await new Promise((r) => setTimeout(r, 2500));
const res = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
console.log(JSON.stringify(res.result?.result?.value ?? res.result, null, 1));
await fetch(`http://localhost:${process.env.CDP_PORT || 9333}/json/close/${t.id}`);
process.exit(0);
