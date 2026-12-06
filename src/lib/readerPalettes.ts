import type { CSSProperties } from 'react';

export const readerPalettes = [
  { id: 'parchment', name: '暖米纸', background: '#f3e8d0', ink: '#3b3021', muted: '#69513a', accent: '#774321', line: '#b7a283', dark: false },
  { id: 'sage', name: '苔绿', background: '#e1ece0', ink: '#24392e', muted: '#45614e', accent: '#275d47', line: '#9db19f', dark: false },
  { id: 'mist', name: '雾蓝', background: '#e1eaf1', ink: '#24384b', muted: '#475e71', accent: '#28597a', line: '#9fabb8', dark: false },
  { id: 'rose', name: '浅玫瑰', background: '#f0e3e6', ink: '#422d37', muted: '#674954', accent: '#7e3e57', line: '#b99ca7', dark: false },
  { id: 'charcoal', name: '炭灰', background: '#242629', ink: '#e0ddd8', muted: '#b1b3b6', accent: '#f0c991', line: '#5d6268', dark: true },
  { id: 'midnight', name: '星夜蓝', background: '#142131', ink: '#dce7f1', muted: '#a6b9cf', accent: '#9ecaf2', line: '#4e6784', dark: true },
  { id: 'ink', name: '墨水黑', background: '#080a0c', ink: '#ddd8cf', muted: '#a9aeb4', accent: '#e9ba86', line: '#565b61', dark: true },
] as const;

export type ReaderPaletteId = typeof readerPalettes[number]['id'];
export const isReaderPalette = (value: unknown): value is ReaderPaletteId =>
  readerPalettes.some(palette => palette.id === value);

export function readerPaletteStyle(id?: ReaderPaletteId): CSSProperties | undefined {
  const palette = readerPalettes.find(option => option.id === id);
  if (!palette) return undefined;
  return {
    '--reading-paper': palette.background, '--reading-ink': palette.ink,
    '--reading-muted': palette.muted, '--reading-accent': palette.accent,
    '--reading-line': palette.line, colorScheme: palette.dark ? 'dark' : 'light',
  } as CSSProperties;
}
