import { describe, expect, test } from 'bun:test';
import { formatBytes, sanitizeFileName } from '../../src/infrastructure/files/filePolicy';
import { formatStatCount } from '../../src/features/editor/screen/noteTools';

function hasLoneSurrogate(value: string): boolean {
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index);
    if (code >= 0xd800 && code <= 0xdbff) {
      const next = value.charCodeAt(index + 1);
      if (!(next >= 0xdc00 && next <= 0xdfff)) return true;
      index += 1;
    } else if (code >= 0xdc00 && code <= 0xdfff) {
      return true;
    }
  }
  return false;
}

describe('sanitizeFileName: truncado seguro por grafemas', () => {
  test('no parte pares sustitutos al truncar sin extensión', () => {
    const result = sanitizeFileName('😀'.repeat(20), 'archivo', 10);
    expect(result.length).toBeLessThanOrEqual(10);
    expect(result).toBe('😀'.repeat(5));
    expect(hasLoneSurrogate(result)).toBe(false);
  });

  test('conserva la extensión sin partir emojis del tallo', () => {
    const result = sanitizeFileName(`${'😀'.repeat(10)}.txt`, 'archivo', 11);
    expect(result.length).toBeLessThanOrEqual(11);
    expect(result.endsWith('.txt')).toBe(true);
    expect(result).toBe(`${'😀'.repeat(3)}.txt`);
    expect(hasLoneSurrogate(result)).toBe(false);
  });

  test('no separa marcas combinantes del carácter base', () => {
    const result = sanitizeFileName('é'.repeat(10), 'archivo', 5);
    expect(result.length).toBeLessThanOrEqual(5);
    expect(result).toBe('é'.repeat(2));
  });

  test('respeta maxLength cuando el límite es menor o igual que la extensión', () => {
    const shortLimit = sanitizeFileName('documento.pdf', 'archivo', 3);
    expect(shortLimit).toBe('doc');
    expect(shortLimit.length).toBeLessThanOrEqual(3);

    const equalToExt = sanitizeFileName('documento.pdf', 'archivo', 4);
    expect(equalToExt.length).toBeLessThanOrEqual(4);
    expect(equalToExt).toBe('docu');

    const emojiLimit = sanitizeFileName('😀.pdf', 'archivo', 5);
    expect(emojiLimit.length).toBeLessThanOrEqual(5);
    expect(hasLoneSurrogate(emojiLimit)).toBe(false);
    expect(emojiLimit).toBe('😀.pd');
  });

  test('mantiene el límite al neutralizar nombres reservados de Windows', () => {
    const result = sanitizeFileName('con.txt', 'archivo', 3);
    expect(result.length).toBeLessThanOrEqual(3);
    expect(result).toBe('_co');
  });

  test('acota nombres enormes sin dejar sustitutos sueltos al cortar la cola', () => {
    const huge = `a${'😀'.repeat(600)}.png`;
    const result = sanitizeFileName(huge);
    expect(result.length).toBeLessThanOrEqual(120);
    expect(result.endsWith('.png')).toBe(true);
    expect(hasLoneSurrogate(result)).toBe(false);
  });
});

describe('formatBytes: umbrales de redondeo', () => {
  test('promueve a KB cuando el redondeo de bytes llega a 1024', () => {
    expect(formatBytes(1023.4)).toBe('1023 B');
    expect(formatBytes(1023.5)).toBe('1 KB');
    expect(formatBytes(1023.6)).toBe('1 KB');
  });

  test('promueve a MB cuando el redondeo de KB llega a 1024', () => {
    expect(formatBytes(1024 * 1024 - 1)).toBe('1 MB');
    expect(formatBytes(1048575)).toBe('1 MB');
    expect(formatBytes(1024 * 1024)).toBe('1.0 MB');
  });

  test('conserva los formatos existentes de KB y MB', () => {
    expect(formatBytes(0)).toBe('0 B');
    expect(formatBytes(1023)).toBe('1023 B');
    expect(formatBytes(1024)).toBe('1.0 KB');
    expect(formatBytes(1536)).toBe('1.5 KB');
    expect(formatBytes(10240)).toBe('10 KB');
    expect(formatBytes(1.5 * 1024 * 1024)).toBe('1.5 MB');
    expect(formatBytes(-1)).toBe('0 B');
    expect(formatBytes(Number.NaN)).toBe('0 B');
  });
});

describe('formatStatCount', () => {
  test('normaliza -0 a "0"', () => {
    expect(formatStatCount(-0)).toBe('0');
    expect(formatStatCount(0)).toBe('0');
  });

  test('conserva negativos reales y agrupación', () => {
    expect(formatStatCount(-42)).toBe('-42');
    expect(formatStatCount(10000)).toBe('10.000');
  });
});
