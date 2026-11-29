// Apple-style continuous ("squircle") rounded rectangles.
// Implements Figma's corner-smoothing construction: each corner is an arc of
// radius r flanked by two cubic transitions that extend the curve up to
// (1 + smoothing) * r along each edge. smoothing = 0.6 matches iOS.

function cornerParams(r, smoothing, budget) {
  let p = (1 + smoothing) * r;
  const maxSmoothing = budget / r - 1;
  if (p > budget) {
    smoothing = Math.max(0, Math.min(smoothing, maxSmoothing));
    p = Math.min(p, budget);
  }
  const arcMeasure = 90 * (1 - smoothing);
  const arcLen = Math.sin(((arcMeasure / 2) * Math.PI) / 180) * r * Math.SQRT2;
  const angleAlpha = ((90 - arcMeasure) / 2) * (Math.PI / 180);
  const p3p4 = r * Math.tan(angleAlpha / 2);
  const angleBeta = 45 * smoothing * (Math.PI / 180);
  const c = p3p4 * Math.cos(angleBeta);
  const d = c * Math.tan(angleBeta);
  let b = (p - arcLen - c - d) / 3;
  let a = 2 * b;
  return { a, b, c, d, p, arcLen, r };
}

export function squirclePath(w, h, radius, smoothing = 0.6, x = 0, y = 0) {
  const budget = Math.min(w, h) / 2;
  const r = Math.max(0, Math.min(radius, budget));
  if (r <= 0) return `M${x},${y}H${x + w}V${y + h}H${x}Z`;
  const k = cornerParams(r, smoothing, budget);
  const { a, b, c, d, p, arcLen } = k;
  const f = (n) => +n.toFixed(3);
  return [
    `M${f(x + w - p)},${f(y)}`,
    `c${f(a)},0 ${f(a + b)},0 ${f(a + b + c)},${f(d)}`,
    `a${f(r)},${f(r)} 0 0 1 ${f(arcLen)},${f(arcLen)}`,
    `c${f(d)},${f(c)} ${f(d)},${f(b + c)} ${f(d)},${f(a + b + c)}`,
    `L${f(x + w)},${f(y + h - p)}`,
    `c0,${f(a)} 0,${f(a + b)} ${f(-d)},${f(a + b + c)}`,
    `a${f(r)},${f(r)} 0 0 1 ${f(-arcLen)},${f(arcLen)}`,
    `c${f(-c)},${f(d)} ${f(-(b + c))},${f(d)} ${f(-(a + b + c))},${f(d)}`,
    `L${f(x + p)},${f(y + h)}`,
    `c${f(-a)},0 ${f(-(a + b))},0 ${f(-(a + b + c))},${f(-d)}`,
    `a${f(r)},${f(r)} 0 0 1 ${f(-arcLen)},${f(-arcLen)}`,
    `c${f(-d)},${f(-c)} ${f(-d)},${f(-(b + c))} ${f(-d)},${f(-(a + b + c))}`,
    `L${f(x)},${f(y + p)}`,
    `c0,${f(-a)} 0,${f(-(a + b))} ${f(d)},${f(-(a + b + c))}`,
    `a${f(r)},${f(r)} 0 0 1 ${f(arcLen)},${f(-arcLen)}`,
    `c${f(c)},${f(-d)} ${f(b + c)},${f(-d)} ${f(a + b + c)},${f(-d)}`,
    'Z',
  ].join(' ');
}

// Superellipse exponent used by the shader SDF to approximate the smoothed corner.
// Corner extent grows with smoothing; exponent 2 is a circular arc.
export function sdfCorner(radius, smoothing, w, h) {
  const budget = Math.min(w, h) / 2;
  const r = Math.max(0, Math.min(radius, budget));
  const effectiveSmoothing = r > 0 ? Math.max(0, Math.min(smoothing, budget / r - 1)) : 0;
  const isCapsule = r >= budget - 0.01;
  // QuartzCore's continuous-corner SDF receives the public corner radius
  // directly and internally expands it by its own supercircle constant.
  const tuned = r * Math.max(0.2, 1 + 0.8 * (effectiveSmoothing - 0.6));
  return isCapsule ? { extent: budget, n: 2 } : { extent: Math.min(budget, tuned), n: 0 };
}

export function resolveRadius(radius, w, h) {
  if (radius == null || radius === 'capsule' || radius === 'auto') return Math.min(w, h) / 2;
  if (typeof radius === 'string' && radius.endsWith('%')) return (parseFloat(radius) / 100) * Math.min(w, h);
  return +radius;
}
