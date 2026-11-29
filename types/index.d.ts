export interface GlassOptions {
  variant?: 'regular' | 'clear' | 'small' | 'knob' | 'tabSelection' | string;
  radius?: number | 'capsule';
  smoothing?: number;
  tint?: string;
  scheme?: 'light' | 'dark';
  depth?: number;
  frost?: number;
  dispersion?: number;
  splay?: number;
  refraction?: number;
  opacity?: number;
  overflow?: number;
  magnify?: number;
  interactive?: boolean;
  [key: string]: unknown;
}

export class Glass {
  constructor(el: Element, options?: GlassOptions);
  el: Element;
  options: GlassOptions;
  invalidate(): void;
  destroy(): void;
  setDeform(d: object): void;
  setTouch(x: number, y: number, a: number): void;
  animate(fn: (dt: number) => boolean | void): () => void;
}

export function setBackdrop(target: Element | string | null, opts?: { content?: Element | string | null }): void;
export function refreshBackdrop(target?: Element | string | null): void;
export function invalidateAll(): void;
export function autoInit(root?: ParentNode): void;

export class Jelly {
  constructor(glass: Glass, options?: object);
  press(scale?: number, opacity?: number, aspect?: number): void;
  release(): void;
  pull(dx: number, dy: number): void;
  track(x: number, y: number): void;
  touch(x: number, y: number): void;
  impulse(v: number): void;
  follow(x: number, t?: number): void;
}

export class GlassButton { constructor(node: Element, o?: object); glass: Glass; destroy?(): void; }
export class GlassSlider { constructor(node: Element, o?: object); value: number; set(v: number): void; }
export class GlassToggle { constructor(node: Element, o?: object); checked: boolean; set(v: boolean): void; }
export class GlassSegmented { constructor(node: Element, o?: object); index: number; select(i: number, emit?: boolean): void; }
export class GlassTabBar { constructor(node: Element, o?: object); index: number; select(i: number, emit?: boolean): void; }
export class GlassStepper { constructor(node: Element, o?: object); }
export class GlassProgress { constructor(node: Element, o?: object); }
export class GlassEffectContainer { constructor(node: Element, o?: object); }
