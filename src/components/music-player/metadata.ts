import { parseBlob } from 'music-metadata';
import type { IAudioMetadata, IPicture } from 'music-metadata';

import { TagLabel, commonLabels, formatLabels } from './meta-format';

/** Subset of audio metadata used for the player's headline display. */
export interface EssentialMetadata {
  /** Track title, or `null` if not available. */
  title: string | null;
  /** Track number within its album, or `null` if not available. */
  track: number | null;
  /** Album name, or `null` if not available. */
  album: string | null;
  /** Primary artist name, or `null` if not available. */
  artist: string | null;
  /** Base64 data URL of the embedded cover art, or `null` if absent. */
  image: string | null;
  /** Source URL from which the metadata was fetched. */
  url: string | null;
}

/** A displayable text value, optionally linked to an external reference URL. */
export interface TagValue {
  /** Human-readable text content. */
  text: string;
  /** Optional URL to an external resource related to this value. */
  ref?: string;
}

/** A single parsed tag entry ready for rendering in the metadata table. */
export interface TagText {
  /** Raw tag key as used by the metadata format (e.g. `'artist'`). */
  key: string;
  /** Human-readable label for the key, optionally with a reference URL. */
  label: TagValue;
  /** One or more displayable values for this tag. */
  value: Array<TagValue>;
}

/** A named group of parsed tags belonging to a specific metadata section. */
export interface TagList {
  /** Display title for this tag section (e.g. `'Format'`). */
  title: string;
  /** Internal key identifying the metadata section (e.g. `'format'`, `'common'`). */
  key: string;
  /** Parsed tags belonging to this section. */
  tags: Array<TagText>;
}

/** Maps raw metadata tags onto the given label definitions for display. */
export function prepareTags({ labels, tags }: { labels: Array<TagLabel>; tags: any }): Array<TagText> {
  return labels
    .filter((label) => Object.prototype.hasOwnProperty.call(tags, label.key))
    .map((label) => {
      const av = Array.isArray(tags[label.key]) ? tags[label.key] : [tags[label.key]];

      return {
        key: label.key,
        label: { text: label.label, ref: label.keyRef },
        value: av.map((v: string) => {
          return {
            text: label.toText ? label.toText(v) : v,
            ref: label.valueRef ? label.valueRef(v) : undefined,
          };
        }),
      };
    });
}

/** Groups the parsed metadata into the displayable Format / Generic tags sections. */
export function buildTagLists(metadata: IAudioMetadata): Array<TagList> {
  return [
    {
      title: 'Format',
      key: 'format',
      tags: prepareTags({ labels: formatLabels, tags: metadata.format }),
    },
    {
      title: 'Generic tags',
      key: 'common',
      tags: prepareTags({ labels: commonLabels, tags: metadata.common }),
    },
  ];
}

/** Reduces the parsed metadata to the essential fields for the headline display. */
export function toEssential(url: string, metadata: IAudioMetadata): EssentialMetadata {
  return {
    title: metadata.common.title ?? null,
    track: metadata.common.track?.no ?? null,
    album: metadata.common.album ?? null,
    artist: metadata.common.artist ?? null,
    url: url || null,
    image: pictureToDataUrl(metadata.common.picture?.[0]),
  };
}

/** Converts an embedded picture into a base64 data URL, or `null` when absent. */
export function pictureToDataUrl(image: IPicture | undefined): string | null {
  if (!image) return null;
  // Browsers only render inline SVG data URLs with the full
  // `image/svg+xml` MIME type; music-metadata reports it as `image/svg`.
  const format = image.format === 'image/svg' ? 'image/svg+xml' : image.format;
  return `data:${format};base64,${uint8ToBase64(image.data)}`;
}

/** Base64-encodes binary data in chunks (avoids call-stack limits on large covers). */
function uint8ToBase64(data: Uint8Array): string {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < data.length; i += chunk) {
    binary += String.fromCharCode(...data.subarray(i, i + chunk));
  }
  return btoa(binary);
}

/**
 * Fetches a track and parses its metadata. The whole operation is bounded by
 * `timeoutMs` so a stalled request can never leave the player stuck in the
 * "parsing" state forever.
 */
export async function fetchTrackMetadata(url: string, timeoutMs: number): Promise<IAudioMetadata> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(new Error(`Timed out after ${timeoutMs}ms`)), timeoutMs);
  try {
    const response = await fetch(url, { signal: controller.signal });
    if (!response.ok) {
      throw new Error(`HTTP ${response.status} for ${url}`);
    }
    return await parseBlob(await response.blob());
  } finally {
    clearTimeout(timer);
  }
}
