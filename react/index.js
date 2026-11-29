'use client';

// React / Next.js bindings for the zero-dependency Liquid Glass engine.
// Written with React.createElement (no JSX) so the package needs no build step
// and no runtime dependency besides React itself (a peer).
import {
  useEffect, useRef, forwardRef, createElement as h,
} from 'react';
import {
  Glass, setBackdrop, invalidateAll,
  GlassButton as CoreButton,
  GlassSlider as CoreSlider,
  GlassToggle as CoreToggle,
  GlassSegmented as CoreSegmented,
  GlassTabBar as CoreTabBar,
  GlassMenu as CoreMenu,
  GlassCCSlider as CoreCCSlider,
  GlassSheet as CoreSheet,
  GlassInput as CoreInput,
  GlassAlert as CoreAlert,
  Jelly,
} from '../src/index.js';

function useControl(factory, deps) {
  const ref = useRef(null);
  const inst = useRef(null);
  useEffect(() => {
    if (!ref.current) return undefined;
    inst.current = factory(ref.current);
    return () => {
      inst.current?.glass?.destroy?.();
      inst.current?.destroy?.();
      inst.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return [ref, inst];
}

/** The element painted behind all glass. Registers itself as the backdrop
 *  while mounted; pass `content` a selector/element whose DOM subtree should
 *  be refracted too (text, images). */
export const GlassBackdrop = forwardRef(function GlassBackdrop(
  { children, content, style, className, ...rest }, outerRef,
) {
  const [ref] = useControl(() => null, []);
  useEffect(() => {
    if (!ref.current) return undefined;
    setBackdrop(ref.current, { content });
    return () => setBackdrop(null);
  }, [ref, content]);
  return h('div', {
    ref: (n) => {
      ref.current = n;
      if (typeof outerRef === 'function') outerRef(n);
      else if (outerRef) outerRef.current = n;
    },
    className, style: { position: 'fixed', inset: 0, zIndex: -1, ...style }, ...rest,
  }, children);
});

/** A refracting glass surface. All engine options (variant, radius, tint,
 *  depth, frost, dispersion, splay, scheme…) are accepted as props. */
export const GlassSurface = forwardRef(function GlassSurface(
  { children, options = {}, glassRef, style, ...rest }, outerRef,
) {
  const ref = useRef(null);
  useEffect(() => {
    if (!ref.current) return undefined;
    const g = new Glass(ref.current, options);
    glassRef?.(g);
    return () => g.destroy();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [JSON.stringify(options)]);
  return h('div', {
    ref: (n) => {
      ref.current = n;
      if (typeof outerRef === 'function') outerRef(n);
      else if (outerRef) outerRef.current = n;
    },
    style, ...rest,
  }, children);
});

export const GlassButton = forwardRef(function GlassButton(
  { children, onClick, tint, pressScale, jelly, style, ...rest }, outerRef,
) {
  const [ref, inst] = useControl(
    (node) => new CoreButton(node, { tint, pressScale, jelly }), [],
  );
  useEffect(() => {
    const n = ref.current;
    if (n && onClick) {
      n.addEventListener('click', onClick);
      return () => n.removeEventListener('click', onClick);
    }
    return undefined;
  }, [ref, onClick]);
  void inst;
  return h('button', {
    ref: (n) => {
      ref.current = n;
      if (typeof outerRef === 'function') outerRef(n);
      else if (outerRef) outerRef.current = n;
    },
    type: 'button', style, ...rest,
  }, children);
});

export function GlassSlider({
  value, min = 0, max = 1, step = 0, onChange, tone, glass, style, ...rest
}) {
  const [ref, inst] = useControl(
    (node) => new CoreSlider(node, {
      min, max, step, ...(value != null ? { value } : {}), tone, glass,
      onInput: (v) => onChange?.(v),
    }), [],
  );
  useEffect(() => {
    if (inst.current && value != null && Math.abs(inst.current.value - value) > 1e-4) {
      inst.current.set(value);
    }
  }, [value, inst]);
  return h('div', { ref, style, ...rest });
}

export function GlassToggle({
  checked, onChange, glass, style, ...rest
}) {
  const [ref, inst] = useControl(
    (node) => new CoreToggle(node, {
      checked, glass,
      onChange: (v) => onChange?.(v),
    }), [],
  );
  useEffect(() => {
    if (inst.current && checked != null && inst.current.checked !== checked) {
      inst.current.setChecked?.(checked);
    }
  }, [checked, inst]);
  return h('div', { ref, style, ...rest });
}

export function GlassSegmented({
  options = [], index = 0, onChange, glass, style, ...rest
}) {
  const [ref, inst] = useControl(
    (node) => new CoreSegmented(node, {
      items: options, index, glass,
      onChange: (i) => onChange?.(i),
    }), [],
  );
  useEffect(() => {
    if (inst.current && index != null && inst.current.index !== index) {
      inst.current.select(index, false);
    }
  }, [index, inst]);
  return h('div', { ref, style, ...rest });
}

export function GlassTabBar({
  items = [], index = 0, onChange, glass, barGlass, scheme, style, ...rest
}) {
  const [ref, inst] = useControl(
    (node) => new CoreTabBar(node, {
      items, index, glass, barGlass, scheme,
      onChange: (i) => onChange?.(i),
    }), [],
  );
  useEffect(() => {
    if (inst.current && index != null && inst.current.index !== index) {
      inst.current.select(index, false);
    }
  }, [index, inst]);
  return h('div', { ref, style, ...rest });
}

/** Control Center vertical slider (volume/brightness). */
export function GlassCCSlider({
  value = 0.5, icon, height = 190, onChange, glass, style, ...rest
}) {
  const [ref, inst] = useControl(
    (node) => new CoreCCSlider(node, {
      value, icon, height, glass,
      onInput: (v) => onChange?.(v),
    }), [],
  );
  useEffect(() => {
    if (inst.current && value != null && Math.abs(inst.current.value - value) > 1e-4) {
      inst.current.set(value);
    }
  }, [value, inst]);
  return h('div', { ref, style, ...rest });
}

/** Pull-down menu; pass items and it wires itself to the child button element. */
export function GlassMenuAnchor({
  items = [], onSelect, children, glass, ...rest
}) {
  const [ref, inst] = useControl(() => null, []);
  useEffect(() => {
    const node = ref.current;
    if (!node) return undefined;
    const menu = new CoreMenu(node, { items, onSelect, glass });
    inst.current = menu;
    return () => menu.destroy();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [JSON.stringify(items)]);
  return h('button', { ref, type: 'button', ...rest }, children);
}

/** Bottom sheet with detents; visible controls mounting. */
export function GlassSheet({
  open = true, detents = [0.4, 0.92], detent = 0, onDismiss, children, glass, style, ...rest
}) {
  const [ref, inst] = useControl(() => null, []);
  useEffect(() => {
    if (!open || !ref.current) return undefined;
    inst.current = new CoreSheet(ref.current, { detents, detent, onDismiss, glass });
    return () => { inst.current?.destroy(); inst.current = null; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  if (!open) return null;
  return h('div', { ref, style, ...rest }, children);
}

/** iOS search / text field. */
export function GlassInput({
  value, placeholder = 'Search', onChange, onSubmit, glass, style, ...rest
}) {
  const [ref, inst] = useControl(
    (node) => new CoreInput(node, {
      placeholder, value, glass,
      onInput: (v) => onChange?.(v),
      onSubmit: (v) => onSubmit?.(v),
    }), [],
  );
  useEffect(() => {
    if (inst.current && value != null && inst.current.value !== value) inst.current.value = value;
  }, [value, inst]);
  return h('div', { ref, style, ...rest });
}

/** Imperative iOS alert: call present() on the returned instance. */
export function presentGlassAlert(options) {
  return new CoreAlert(options).present();
}

/** Lower-level escape hatch: create and drive a Glass instance yourself. */
export function useGlass(options) {
  const ref = useRef(null);
  const glassRef = useRef(null);
  useEffect(() => {
    if (!ref.current) return undefined;
    glassRef.current = new Glass(ref.current, options);
    return () => glassRef.current?.destroy();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [JSON.stringify(options)]);
  return [ref, glassRef];
}

export { Glass, setBackdrop, invalidateAll, Jelly };
