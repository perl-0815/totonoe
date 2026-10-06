import type { PrintFont } from './types';

type PrintFontDefinition = {
  id: PrintFont;
  label: string;
  family: string;
  fallback: 'serif' | 'sans-serif';
  sources: { path: string; weight: string }[];
};

export const PRINT_FONTS: PrintFontDefinition[] = [
  { id: 'mincho', label: '明朝', family: 'Totonoe Mincho', fallback: 'serif', sources: [{ path: '/fonts/noto-serif-jp-variable.woff2', weight: '200 900' }] },
  { id: 'gothic', label: 'ゴシック', family: 'Totonoe Gothic', fallback: 'sans-serif', sources: [{ path: '/fonts/noto-sans-jp-variable.woff2', weight: '100 900' }] },
  { id: 'maru', label: '丸ゴシック', family: 'Totonoe Maru', fallback: 'sans-serif', sources: [{ path: '/fonts/zen-maru-gothic-regular.woff2', weight: '400' }, { path: '/fonts/zen-maru-gothic-bold.woff2', weight: '700' }] },
];

// Only fonts chosen in print preview are downloaded. A failed load is removed
// from the cache so a retry creates fresh FontFace objects instead of reusing
// a browser font face whose status is permanently "error".
const fontLoads = new Map<PrintFont, Promise<void>>();

export function loadPrintFont(font: PrintFontDefinition): Promise<void> {
  const existing = fontLoads.get(font.id);
  if (existing) return existing;
  const loading = Promise.all(font.sources.map(({ path, weight }) =>
    new FontFace(font.family, `url("${path}") format("woff2")`, { weight, style: 'normal' }).load(),
  )).then(async (faces) => {
    faces.forEach(face => document.fonts.add(face));
    await document.fonts.ready;
  }).catch((error: unknown) => {
    fontLoads.delete(font.id);
    throw error;
  });
  fontLoads.set(font.id, loading);
  return loading;
}
