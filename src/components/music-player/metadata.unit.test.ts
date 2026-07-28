import { describe, expect, it } from 'vitest';
import type { IAudioMetadata, IPicture } from 'music-metadata';

import { buildTagLists, pictureToDataUrl, prepareTags, toEssential } from './metadata';
import { formatLabels } from './meta-format';

const encoder = new TextEncoder();

const base64 = (text: string): string => btoa(text);

describe('pictureToDataUrl', () => {
  it('returns null when no picture is provided', () => {
    expect(pictureToDataUrl(undefined)).toBeNull();
  });

  it('builds a base64 data URL from a picture', () => {
    const picture = { format: 'image/png', data: encoder.encode('hello') } as IPicture;
    expect(pictureToDataUrl(picture)).toBe(`data:image/png;base64,${base64('hello')}`);
  });

  it('normalises the SVG mime type to image/svg+xml', () => {
    const picture = { format: 'image/svg', data: encoder.encode('<svg/>') } as IPicture;
    expect(pictureToDataUrl(picture)).toBe(`data:image/svg+xml;base64,${base64('<svg/>')}`);
  });
});

describe('prepareTags', () => {
  it('keeps only labels present in the tags and applies toText/valueRef', () => {
    const tags = { duration: 123.456, bitrate: 320_000 };
    const result = prepareTags({ labels: formatLabels, tags });

    expect(result.map((tag) => tag.key)).toEqual(['duration', 'bitrate']);
    expect(result[0].value).toEqual([{ text: '123.46 seconds', ref: undefined }]);
    expect(result[1].value).toEqual([{ text: '320 kbps', ref: undefined }]);
  });

  it('wraps scalar values and passes arrays through', () => {
    const tags = { tagTypes: ['ID3v2.3', 'ID3v1'] };
    const result = prepareTags({ labels: formatLabels, tags });

    expect(result).toHaveLength(1);
    expect(result[0].value.map((value) => value.text)).toEqual(['ID3v2.3', 'ID3v1']);
  });
});

describe('toEssential / buildTagLists', () => {
  const metadata = {
    common: {
      title: 'Song',
      track: { no: 2, of: null },
      album: 'Album',
      artist: 'Artist',
    },
    format: { container: 'MPEG', duration: 60 },
    native: {},
  } as unknown as IAudioMetadata;

  it('reduces parsed metadata to the essential fields', () => {
    expect(toEssential('http://example.com/track.mp3', metadata)).toEqual({
      title: 'Song',
      track: 2,
      album: 'Album',
      artist: 'Artist',
      url: 'http://example.com/track.mp3',
      image: null,
    });
  });

  it('builds the Format and Generic tags sections', () => {
    const lists = buildTagLists(metadata);

    expect(lists.map((list) => list.key)).toEqual(['format', 'common']);
    expect(lists[0].tags.map((tag) => tag.key)).toEqual(['container', 'duration']);
    expect(lists[1].tags.map((tag) => tag.key)).toContain('title');
  });
});
