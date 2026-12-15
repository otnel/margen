import { describe, expect, test } from 'bun:test';
import { sha256Hex, utf8Encode } from '../../src/domain/sha256';

describe('sha256', () => {
  test('vectores conocidos', () => {
    expect(sha256Hex('')).toBe('e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
    expect(sha256Hex('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
    expect(sha256Hex('The quick brown fox jumps over the lazy dog')).toBe('d7a8fbb307d7809469ca9abcb0082e4f8d5651e46d3cdb762d02d0bf37c9e592');
  });
  test('utf8 multibyte y acentos', () => {
    expect(sha256Hex('ñandú 🪶')).toBe(sha256Hex(utf8Encode('ñandú 🪶')));
    expect(utf8Encode('ñ').length).toBe(2);
    expect(utf8Encode('🪶').length).toBe(4);
  });
});
