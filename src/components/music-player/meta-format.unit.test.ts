import { describe, expect, it } from 'vitest';

import { TagLabel, commonLabels, formatLabels } from './meta-format';

const findLabel = (labels: Array<TagLabel>, key: string): TagLabel => {
  const label = labels.find((l) => l.key === key);
  if (!label) {
    throw new Error(`No label found for key "${key}"`);
  }
  return label;
};

describe('meta-format', () => {
  describe('formatLabels toText helpers', () => {
    it('duration should round to two decimals and append " seconds"', () => {
      const { toText } = findLabel(formatLabels, 'duration');
      expect(toText!(123.456)).toBe('123.46 seconds');
      expect(toText!(60)).toBe('60 seconds');
      expect(toText!(0)).toBe('0 seconds');
      expect(toText!(0.005)).toBe('0.01 seconds');
    });

    it('bitrate should convert to rounded kbps', () => {
      const { toText } = findLabel(formatLabels, 'bitrate');
      expect(toText!(320_000)).toBe('320 kbps');
      expect(toText!(128_500)).toBe('129 kbps');
      expect(toText!(0)).toBe('0 kbps');
    });

    it('sampleRate should convert to hz with one decimal', () => {
      const { toText } = findLabel(formatLabels, 'sampleRate');
      expect(toText!(44_100)).toBe('44.1 hz');
      expect(toText!(48_000)).toBe('48 hz');
      expect(toText!(0)).toBe('0 hz');
    });
  });

  describe('commonLabels toText helpers', () => {
    it('track should render "no / of" when "of" is present', () => {
      const { toText } = findLabel(commonLabels, 'track');
      expect(toText!({ no: 3, of: 12 })).toBe('3 / 12');
    });

    it('track should render only "no" when "of" is falsy', () => {
      const { toText } = findLabel(commonLabels, 'track');
      expect(toText!({ no: 3, of: 0 })).toBe('3');
      expect(toText!({ no: 5 })).toBe('5');
    });

    it('disk should render "no / of" when "of" is present', () => {
      const { toText } = findLabel(commonLabels, 'disk');
      expect(toText!({ no: 1, of: 2 })).toBe('1 / 2');
    });

    it('disk should render only "no" when "of" is falsy', () => {
      const { toText } = findLabel(commonLabels, 'disk');
      expect(toText!({ no: 1 })).toBe('1');
    });
  });

  describe('commonLabels valueRef helpers', () => {
    it('barcode should build a barcodelookup URL', () => {
      const { valueRef } = findLabel(commonLabels, 'barcode');
      expect(valueRef!('123456789')).toBe('https://www.barcodelookup.com/123456789');
    });

    it('isrc should build an isrcsearch URL', () => {
      const { valueRef } = findLabel(commonLabels, 'isrc');
      expect(valueRef!('USRC17607839')).toBe(
        'https://isrcsearch.ifpi.org/#!/search?isrcCode=USRC17607839&tab=lookup&showReleases=0&start=0&number=10',
      );
    });

    it('musicbrainz_recordingid should build a musicbrainz recording URL', () => {
      const { valueRef } = findLabel(commonLabels, 'musicbrainz_recordingid');
      expect(valueRef!('abc-123')).toBe('https://musicbrainz.org/recording/abc-123');
    });

    it('musicbrainz_albumid should build a musicbrainz release URL', () => {
      const { valueRef } = findLabel(commonLabels, 'musicbrainz_albumid');
      expect(valueRef!('rel-9')).toBe('https://musicbrainz.org/release/rel-9');
    });

    it('discogs_artist_id should build a discogs artist URL', () => {
      const { valueRef } = findLabel(commonLabels, 'discogs_artist_id');
      expect(valueRef!('42')).toBe('https://www.discogs.com/artist/42');
    });

    it('acoustid_id should build an acoustid track URL', () => {
      const { valueRef } = findLabel(commonLabels, 'acoustid_id');
      expect(valueRef!('fp1')).toBe('https://acoustid.org/track/fp1');
    });
  });

  describe('label tables', () => {
    it('should expose the expected number of format labels', () => {
      expect(formatLabels).toHaveLength(12);
    });

    it('every label should have a key and a label', () => {
      [...formatLabels, ...commonLabels].forEach((entry) => {
        expect(typeof entry.key).toBe('string');
        expect(entry.key.length).toBeGreaterThan(0);
        expect(typeof entry.label).toBe('string');
      });
    });

    it('keys should be unique within each table', () => {
      const formatKeys = formatLabels.map((l) => l.key);
      const commonKeys = commonLabels.map((l) => l.key);
      expect(new Set(formatKeys).size).toBe(formatKeys.length);
      expect(new Set(commonKeys).size).toBe(commonKeys.length);
    });
  });
});
