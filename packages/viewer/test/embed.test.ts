import { expect, test } from 'vitest';
import { decodeConfig, embedUrl, encodeConfig } from '../src/embed.js';

test('a configuration survives the way through an address, whatever its letters', () => {
  const config = { seed: 3, stickers: [{ name: 'Größe', text: '日本盤 🎷\n¿Sí?' }] };
  const packed = encodeConfig(config);
  expect(packed).toMatch(/^[\w-]+$/);
  expect(decodeConfig(packed)).toMatchObject(config);
  expect(() => decodeConfig('***')).toThrow('damaged');
});

test('defaults are left out, and an address that would be cut is refused', () => {
  expect(decodeConfig(encodeConfig({ seed: 1, size: 12 }))).toEqual({ version: 1 });
  const url = new URL(embedUrl({ seed: 2 }, { page: 'https://site.example/embed.html', alt: 'A & B' }));
  expect(url.searchParams.get('alt')).toBe('A & B');
  const src = `data:image/png;base64,${'A'.repeat(40_000)}`;
  expect(() =>
    embedUrl({ artwork: { front: { src } } }, { page: 'https://site.example/embed.html' }),
  ).toThrow(/too long/);
});
