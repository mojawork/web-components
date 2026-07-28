import { describe, expect, it } from 'vitest';

import { parseTracks, trackLabel } from './playlist';

describe('parseTracks', () => {
  it('passes a string array through (trimmed, empties dropped)', () => {
    expect(parseTracks(['a.mp3', ' b.mp3 ', ''])).toEqual(['a.mp3', 'b.mp3']);
  });

  it('parses a JSON array attribute string', () => {
    expect(parseTracks('["a.mp3", "b.mp3"]')).toEqual(['a.mp3', 'b.mp3']);
  });

  it('drops non-string entries from a JSON array', () => {
    expect(parseTracks('["a.mp3", 42, null]')).toEqual(['a.mp3']);
  });

  it('parses a comma separated attribute string', () => {
    expect(parseTracks('a.mp3, b.mp3 ,c.mp3')).toEqual(['a.mp3', 'b.mp3', 'c.mp3']);
  });

  it('parses a newline separated attribute string', () => {
    expect(parseTracks('a.mp3\n b.mp3\n\n')).toEqual(['a.mp3', 'b.mp3']);
  });

  it('falls back to separator parsing for malformed JSON', () => {
    expect(parseTracks('[not-json')).toEqual(['[not-json']);
  });

  it('returns an empty list for null, undefined and blank input', () => {
    expect(parseTracks(null)).toEqual([]);
    expect(parseTracks(undefined)).toEqual([]);
    expect(parseTracks('   ')).toEqual([]);
    expect(parseTracks([])).toEqual([]);
  });
});

describe('trackLabel', () => {
  it('uses the file name without extension', () => {
    expect(trackLabel('https://moja.work/media/traks/mojawork-v1.mp3', 0)).toBe('mojawork-v1');
  });

  it('strips query strings and fragments', () => {
    expect(trackLabel('https://example.com/song.mp3?token=abc#t=10', 0)).toBe('song');
  });

  it('decodes URL-encoded names', () => {
    expect(trackLabel('/tracks/my%20song.mp3', 0)).toBe('my song');
  });

  it('falls back to a numbered label when no name is left', () => {
    expect(trackLabel('https://example.com/', 2)).toBe('Track 3');
  });
});
