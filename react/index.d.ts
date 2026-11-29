import type { ReactNode, CSSProperties, Ref } from 'react';
import type { Glass, GlassOptions } from '../types/index.js';

declare function GlassBackdrop(props: {
  children?: ReactNode; content?: Element | string | null;
  className?: string; style?: CSSProperties; ref?: Ref<HTMLDivElement>;
}): ReactNode;

declare function GlassSurface(props: {
  children?: ReactNode; options?: GlassOptions; glassRef?: (g: Glass) => void;
  className?: string; style?: CSSProperties; ref?: Ref<HTMLDivElement>;
  [key: string]: unknown;
}): ReactNode;

declare function GlassButton(props: {
  children?: ReactNode; onClick?: (e: MouseEvent) => void;
  tint?: string; pressScale?: number; jelly?: object;
  className?: string; style?: CSSProperties; ref?: Ref<HTMLButtonElement>;
  [key: string]: unknown;
}): ReactNode;

declare function GlassSlider(props: {
  value?: number; min?: number; max?: number; step?: number;
  onChange?: (v: number) => void; tone?: string; glass?: object;
  className?: string; style?: CSSProperties;
}): ReactNode;

declare function GlassToggle(props: {
  checked?: boolean; onChange?: (v: boolean) => void; glass?: object;
  className?: string; style?: CSSProperties;
}): ReactNode;

declare function GlassSegmented(props: {
  options?: Array<string | { html: string }>; index?: number;
  onChange?: (i: number) => void; glass?: object;
  className?: string; style?: CSSProperties;
}): ReactNode;

declare function GlassTabBar(props: {
  items?: Array<string | { html: string }>; index?: number;
  onChange?: (i: number) => void; glass?: object; barGlass?: object; scheme?: 'light' | 'dark';
  className?: string; style?: CSSProperties;
}): ReactNode;

declare function useGlass(options: GlassOptions): [Ref<HTMLDivElement>, { current: Glass | null }];

export {
  GlassBackdrop, GlassSurface, GlassButton, GlassSlider, GlassToggle,
  GlassSegmented, GlassTabBar, useGlass,
};
